import { timingSafeEqual } from "node:crypto";
import { Prisma } from "@prisma/client";
import { queryStkPush } from "@/lib/daraja/client";
import {
  getProductWebhookConfig,
  getCronSecret,
} from "@/lib/daraja/config";
import { signProductWebhook } from "@/lib/daraja/auth";
import {
  callbackMetadata,
  normalizePhoneNumber,
  parseStkCallback,
} from "@/lib/daraja/transactions";
import { db } from "@/lib/db";

const LEASE_MS = 60_000;
const MAX_VERIFICATION_ATTEMPTS = 8;
const MAX_BACKOFF_MS = 60 * 60 * 1000;

function retryDelay(attempt: number): number {
  return Math.min(30_000 * 2 ** Math.max(0, attempt - 1), MAX_BACKOFF_MS);
}

function callbackFromPayload(payload: Prisma.JsonValue) {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return null;
  }
  const body = (payload as Record<string, Prisma.JsonValue>).Body;
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  const callback = (body as Record<string, Prisma.JsonValue>).stkCallback;
  return parseStkCallback(callback);
}

async function claimCallbackEvent(
  id: string,
  now: Date,
): Promise<boolean> {
  const leaseUntil = new Date(now.getTime() + LEASE_MS);
  const result = await db.darajaCallbackEvent.updateMany({
    where: {
      id,
      OR: [
        { status: "PENDING", nextAttemptAt: { lte: now } },
        { status: "PROCESSING", leaseUntil: { lte: now } },
      ],
    },
    data: {
      status: "PROCESSING",
      attempts: { increment: 1 },
      leaseUntil,
    },
  });
  return result.count === 1;
}

async function deferCallbackEvent(
  id: string,
  attempts: number,
  error: string,
  transactionId?: string,
) {
  if (attempts >= MAX_VERIFICATION_ATTEMPTS) {
    await db.$transaction(async (prisma) => {
      await prisma.darajaCallbackEvent.update({
        where: { id },
        data: {
          status: "REVIEW",
          leaseUntil: null,
          lastError: error,
        },
      });
      if (transactionId) {
        await prisma.darajaTransaction.updateMany({
          where: { id: transactionId, status: { notIn: ["SUCCEEDED", "FAILED"] } },
          data: { status: "REVIEW" },
        });
      }
    });
    return;
  }

  await db.darajaCallbackEvent.update({
    where: { id },
    data: {
      status: "PENDING",
      nextAttemptAt: new Date(Date.now() + retryDelay(attempts)),
      leaseUntil: null,
      lastError: error,
    },
  });
}

async function verifyCallbackEvents() {
  const now = new Date();
  const events = await db.darajaCallbackEvent.findMany({
    where: {
      OR: [
        { status: "PENDING", nextAttemptAt: { lte: now } },
        { status: "PROCESSING", leaseUntil: { lte: now } },
      ],
    },
    orderBy: { receivedAt: "asc" },
    take: 2,
  });
  let processed = 0;

  for (const event of events) {
    if (!(await claimCallbackEvent(event.id, now))) continue;
    const attempts = event.attempts + 1;
    let transactionId = event.transactionId ?? undefined;
    try {
      const callback = callbackFromPayload(event.payload);
      if (!callback || callback.CheckoutRequestID !== event.checkoutRequestId) {
        await deferCallbackEvent(event.id, MAX_VERIFICATION_ATTEMPTS, "Stored callback is invalid", event.transactionId ?? undefined);
        continue;
      }

      const transaction = await db.darajaTransaction.findUnique({
        where: { checkoutRequestId: event.checkoutRequestId },
      });
      if (!transaction) {
        await deferCallbackEvent(
          event.id,
          attempts,
          "Waiting for the STK initiation response to be persisted",
        );
        continue;
      }
      transactionId = transaction.id;
      if (["SUCCEEDED", "FAILED", "REVIEW"].includes(transaction.status)) {
        await db.darajaCallbackEvent.update({
          where: { id: event.id },
          data: {
            transactionId: transaction.id,
            status: transaction.status === "REVIEW" ? "REVIEW" : "VERIFIED",
            leaseUntil: null,
            verifiedAt: transaction.verifiedAt,
          },
        });
        continue;
      }

      await db.darajaCallbackEvent.update({
        where: { id: event.id },
        data: { transactionId: transaction.id },
      });

      const providerResult = await queryStkPush(callback.CheckoutRequestID);
      if (String(providerResult.ResultCode) !== String(callback.ResultCode)) {
        await deferCallbackEvent(
          event.id,
          attempts,
          "Callback result does not match the Daraja transaction status",
          transaction.id,
        );
        continue;
      }
      if (
        transaction.merchantRequestId &&
        callback.MerchantRequestID !== transaction.merchantRequestId
      ) {
        await deferCallbackEvent(
          event.id,
          MAX_VERIFICATION_ATTEMPTS,
          "Callback merchant request ID does not match",
          transaction.id,
        );
        continue;
      }

      const succeeded = callback.ResultCode === 0;
      let receiptNumber: string | null = null;
      if (succeeded) {
        const metadata = callbackMetadata(callback);
        const amount = Number(metadata.get("Amount"));
        const phoneNumber = normalizePhoneNumber(
          String(metadata.get("PhoneNumber") ?? ""),
        );
        const receipt = metadata.get("MpesaReceiptNumber");
        if (
          amount !== Number(transaction.amount) ||
          phoneNumber !== transaction.phoneNumber ||
          typeof receipt !== "string" ||
          !/^[A-Za-z0-9]{6,20}$/.test(receipt)
        ) {
          await deferCallbackEvent(
            event.id,
            MAX_VERIFICATION_ATTEMPTS,
            "Callback amount, phone number, or M-Pesa receipt did not match the payment",
            transaction.id,
          );
          continue;
        }
        receiptNumber = receipt;
      }

      const verifiedAt = new Date();
      await db.$transaction(async (prisma) => {
        const updateResult = await prisma.darajaTransaction.updateMany({
          where: {
            id: transaction.id,
            status: { notIn: ["SUCCEEDED", "FAILED", "REVIEW"] },
          },
          data: {
            status: succeeded ? "SUCCEEDED" : "FAILED",
            resultCode: callback.ResultCode,
            resultDescription: callback.ResultDesc,
            mpesaReceiptNumber: receiptNumber,
            verifiedAt,
          },
        });
        const currentTransaction = await prisma.darajaTransaction.findUnique({
          where: { id: transaction.id },
          select: { status: true },
        });
        const callbackMatchesFinalState =
          updateResult.count === 1 ||
          currentTransaction?.status === (succeeded ? "SUCCEEDED" : "FAILED");
        if (updateResult.count === 1) {
          await prisma.darajaWebhookDelivery.upsert({
            where: { transactionId: transaction.id },
            create: { transactionId: transaction.id },
            update: {},
          });
        }
        await prisma.darajaCallbackEvent.update({
          where: { id: event.id },
          data: {
            status: callbackMatchesFinalState ? "VERIFIED" : "REVIEW",
            leaseUntil: null,
            lastError: callbackMatchesFinalState
              ? null
              : "A conflicting callback was received for a completed transaction",
            verifiedAt: callbackMatchesFinalState ? verifiedAt : null,
          },
        });
      });
      processed += 1;
    } catch (error) {
      console.error(`[daraja/process] Callback verification failed (${event.id})`, error);
      await deferCallbackEvent(
        event.id,
        attempts,
        error instanceof Error ? error.message : "Unexpected verification error",
        transactionId,
      );
    }
  }
  return processed;
}

async function claimDelivery(id: string, now: Date): Promise<boolean> {
  const result = await db.darajaWebhookDelivery.updateMany({
    where: {
      id,
      OR: [
        { status: "PENDING", nextAttemptAt: { lte: now } },
        { status: "PROCESSING", leaseUntil: { lte: now } },
      ],
    },
    data: {
      status: "PROCESSING",
      attempts: { increment: 1 },
      leaseUntil: new Date(now.getTime() + LEASE_MS),
    },
  });
  return result.count === 1;
}

async function retryDelivery(
  id: string,
  attempts: number,
  error: string,
) {
  await db.darajaWebhookDelivery.update({
    where: { id },
    data: {
      status: "PENDING",
      nextAttemptAt: new Date(Date.now() + retryDelay(attempts)),
      leaseUntil: null,
      lastError: error.slice(0, 2000),
    },
  });
}

async function dispatchWebhooks() {
  const now = new Date();
  const deliveries = await db.darajaWebhookDelivery.findMany({
    where: {
      OR: [
        { status: "PENDING", nextAttemptAt: { lte: now } },
        { status: "PROCESSING", leaseUntil: { lte: now } },
      ],
    },
    include: { transaction: true },
    orderBy: { nextAttemptAt: "asc" },
    take: 2,
  });
  let delivered = 0;

  for (const delivery of deliveries) {
    if (!(await claimDelivery(delivery.id, now))) continue;
    const attempts = delivery.attempts + 1;
    try {
      const destination = getProductWebhookConfig(
        delivery.transaction.productCode,
      );
      if (!destination) {
        await retryDelivery(
          delivery.id,
          attempts,
          `No DARAJA_PRODUCT_WEBHOOKS entry for ${delivery.transaction.productCode}`,
        );
        continue;
      }

      const timestamp = String(Math.floor(Date.now() / 1000));
      const body = JSON.stringify({
        eventId: delivery.transaction.reference,
        eventType:
          delivery.transaction.status === "SUCCEEDED"
            ? "daraja.payment.succeeded"
            : "daraja.payment.failed",
        reference: delivery.transaction.reference,
        productCode: delivery.transaction.productCode,
        productReference: delivery.transaction.productReference,
        amount: Number(delivery.transaction.amount),
        currency: "KES",
        phoneNumber: delivery.transaction.phoneNumber,
        status: delivery.transaction.status,
        mpesaReceiptNumber: delivery.transaction.mpesaReceiptNumber,
        resultCode: delivery.transaction.resultCode,
        resultDescription: delivery.transaction.resultDescription,
        occurredAt: delivery.transaction.verifiedAt?.toISOString() ?? null,
      });
      const signature = signProductWebhook(
        destination.secret,
        timestamp,
        body,
      );
      const response = await fetch(destination.url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-maxnovate-timestamp": timestamp,
          "x-maxnovate-signature": signature,
          "idempotency-key": delivery.transaction.reference,
        },
        body,
        signal: AbortSignal.timeout(10_000),
        cache: "no-store",
      });
      if (!response.ok) {
        throw new Error(`Product webhook returned HTTP ${response.status}`);
      }

      await db.darajaWebhookDelivery.update({
        where: { id: delivery.id },
        data: {
          status: "DELIVERED",
          deliveredAt: new Date(),
          leaseUntil: null,
          lastError: null,
        },
      });
      delivered += 1;
    } catch (error) {
      console.error(`[daraja/process] Product dispatch failed (${delivery.id})`, error);
      await retryDelivery(
        delivery.id,
        attempts,
        error instanceof Error ? error.message : "Unexpected dispatch error",
      );
    }
  }
  return delivered;
}

export async function processDarajaWork() {
  const verified = await verifyCallbackEvents();
  const delivered = await dispatchWebhooks();
  return { verified, delivered };
}

export function cronRequestIsAuthorized(request: Request): boolean {
  const expected = getCronSecret();
  const supplied = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  const left = Buffer.from(supplied);
  const right = Buffer.from(expected);
  return left.length === right.length && timingSafeEqual(left, right);
}
