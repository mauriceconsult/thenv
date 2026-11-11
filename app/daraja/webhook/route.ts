import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { parseStkCallback } from "@/lib/daraja/transactions";
import { db } from "@/lib/db";

export const runtime = "nodejs";
const MAX_CALLBACK_BYTES = 64 * 1024;

export async function POST(request: Request) {
  const rawBody = await request.text();
  if (Buffer.byteLength(rawBody, "utf8") > MAX_CALLBACK_BYTES) {
    return NextResponse.json({ error: "Callback payload is too large" }, { status: 413 });
  }

  let payload: unknown;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ error: "Invalid callback JSON" }, { status: 400 });
  }

  if (
    !payload ||
    typeof payload !== "object" ||
    Array.isArray(payload) ||
    !("Body" in payload) ||
    !payload.Body ||
    typeof payload.Body !== "object" ||
    Array.isArray(payload.Body)
  ) {
    return NextResponse.json({ error: "Invalid callback payload" }, { status: 400 });
  }

  const stkCallback = (payload.Body as Record<string, unknown>).stkCallback;
  const callback = parseStkCallback(stkCallback);
  if (!callback) {
    return NextResponse.json({ error: "Invalid STK callback" }, { status: 400 });
  }

  try {
    const transaction = await db.darajaTransaction.findUnique({
      where: { checkoutRequestId: callback.CheckoutRequestID },
    });
    await db.$transaction(async (prisma) => {
      const event = await prisma.darajaCallbackEvent.create({
        data: {
          transactionId: transaction?.id,
          checkoutRequestId: callback.CheckoutRequestID,
          resultCode: callback.ResultCode,
          payload: payload as Prisma.InputJsonValue,
        },
      });

      if (
        transaction &&
        !["SUCCEEDED", "FAILED", "REVIEW"].includes(transaction.status)
      ) {
        await prisma.darajaTransaction.update({
          where: { id: transaction.id },
          data: {
            status: "CALLBACK_RECEIVED",
            resultCode: callback.ResultCode,
            resultDescription: callback.ResultDesc,
          },
        });
      }

      return event;
    });

    return NextResponse.json({ ResultCode: 0, ResultDesc: "Accepted" });
  } catch (error) {
    console.error("[daraja/webhook] Could not persist callback", error);
    return NextResponse.json(
      { error: "Could not persist payment callback" },
      { status: 500 },
    );
  }
}
