import { randomBytes } from "node:crypto";
import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { verifyPlatformRequest } from "@/lib/daraja/auth";
import {
  DarajaRequestError,
  initiateStkPush,
} from "@/lib/daraja/client";
import type { DarajaStkPushResponse } from "@/lib/daraja/types";
import {
  normalizePhoneNumber,
  normalizeProductCode,
} from "@/lib/daraja/transactions";
import { db } from "@/lib/db";

export const runtime = "nodejs";
const MAX_REQUEST_BYTES = 16 * 1024;

interface StkPushRequest {
  productCode: string;
  productReference: string;
  phoneNumber: string;
  amount: number;
}

function isStkPushRequest(value: unknown): value is StkPushRequest {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const request = value as Record<string, unknown>;
  return (
    typeof request.productCode === "string" &&
    typeof request.productReference === "string" &&
    request.productReference.length >= 1 &&
    request.productReference.length <= 100 &&
    /^[A-Za-z0-9._:-]+$/.test(request.productReference) &&
    typeof request.phoneNumber === "string" &&
    typeof request.amount === "number" &&
    Number.isInteger(request.amount) &&
    request.amount >= 1 &&
    request.amount <= 150_000
  );
}

function publicTransaction(transaction: {
  reference: string;
  status: string;
  checkoutRequestId: string | null;
  productReference: string;
}) {
  return {
    reference: transaction.reference,
    productReference: transaction.productReference,
    status: transaction.status,
    checkoutRequestId: transaction.checkoutRequestId,
  };
}

export async function POST(request: Request) {
  const rawBody = await request.text();
  if (Buffer.byteLength(rawBody, "utf8") > MAX_REQUEST_BYTES) {
    return NextResponse.json({ error: "Request body is too large" }, { status: 413 });
  }
  try {
    if (!verifyPlatformRequest(request, rawBody)) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
  } catch (error) {
    console.error("[daraja/stk-push] Authentication is not configured", error);
    return NextResponse.json(
      { error: "Daraja platform authentication is not configured" },
      { status: 503 },
    );
  }

  let payload: unknown;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ error: "Invalid JSON request body" }, { status: 400 });
  }
  if (!isStkPushRequest(payload)) {
    return NextResponse.json(
      { error: "Invalid STK Push request" },
      { status: 400 },
    );
  }

  const productCode = normalizeProductCode(payload.productCode);
  const phoneNumber = normalizePhoneNumber(payload.phoneNumber);
  if (!productCode || !phoneNumber) {
    return NextResponse.json(
      { error: "Invalid product code or Kenyan phone number" },
      { status: 400 },
    );
  }

  try {
    const existing = await db.darajaTransaction.findUnique({
      where: {
        productCode_productReference: {
          productCode,
          productReference: payload.productReference,
        },
      },
    });
    if (existing) {
      if (
        existing.phoneNumber !== phoneNumber ||
        Number(existing.amount) !== payload.amount
      ) {
        return NextResponse.json(
          { error: "This product reference was already used for a different payment" },
          { status: 409 },
        );
      }
      return NextResponse.json(publicTransaction(existing), { status: 200 });
    }

    const reference = `MNV-${randomBytes(16).toString("hex")}`;
    const accountReference = `MN${randomBytes(5).toString("hex").toUpperCase()}`;
    const transaction = await db.darajaTransaction.create({
      data: {
        reference,
        productCode,
        productReference: payload.productReference,
        phoneNumber,
        amount: payload.amount,
        status: "INITIATING",
      },
    });

    let response: DarajaStkPushResponse;
    try {
      response = await initiateStkPush({
        amount: payload.amount,
        phoneNumber,
        accountReference,
        transactionDescription: "Maxnovate pay",
      });
    } catch (error) {
      console.error("[daraja/stk-push] Provider initiation failed", error);
      const rejected =
        error instanceof DarajaRequestError && error.outcome === "REJECTED";
      await db.darajaTransaction.update({
        where: { id: transaction.id },
        data: {
          status: rejected ? "FAILED" : "INITIATION_UNKNOWN",
          resultCode:
            error instanceof DarajaRequestError ? error.resultCode : null,
          resultDescription:
            error instanceof Error
              ? error.message.slice(0, 1000)
              : "Daraja initiation outcome is unknown",
        },
      });
      return NextResponse.json(
        {
          ...publicTransaction(transaction),
          status: rejected ? "FAILED" : "INITIATION_UNKNOWN",
          error: rejected
            ? "Daraja rejected the payment request"
            : "The provider response was inconclusive. Do not retry with a new product reference; reconcile this payment first.",
        },
        { status: rejected ? 422 : 502 },
      );
    }

    let updated:
      | Awaited<ReturnType<typeof db.darajaTransaction.update>>
      | undefined;
    let persistenceError: unknown;
    for (let attempt = 1; attempt <= 3; attempt += 1) {
      try {
        updated = await db.darajaTransaction.update({
          where: { id: transaction.id },
          data: {
            status: "PENDING",
            merchantRequestId: response.MerchantRequestID,
            checkoutRequestId: response.CheckoutRequestID,
          },
        });
        break;
      } catch (error) {
        persistenceError = error;
        if (attempt < 3) {
          await new Promise((resolve) => setTimeout(resolve, attempt * 250));
        }
      }
    }

    if (!updated) {
      console.error(
        `[daraja/stk-push] Could not persist accepted provider response for ${transaction.reference}`,
        persistenceError,
      );
      return NextResponse.json(
        {
          ...publicTransaction(transaction),
          status: "INITIATION_UNKNOWN",
          checkoutRequestId: response.CheckoutRequestID,
          error:
            "Daraja accepted the request but payment tracking could not be saved. Do not retry; contact support with the reference and checkout request ID.",
        },
        { status: 503 },
      );
    }
    return NextResponse.json(publicTransaction(updated), { status: 202 });
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      return NextResponse.json(
        { error: "A payment with this product reference already exists" },
        { status: 409 },
      );
    }
    console.error("[daraja/stk-push] Request failed", error);
    return NextResponse.json({ error: "Unable to initiate payment" }, { status: 500 });
  }
}
