import { NextResponse } from "next/server";
import { verifyPlatformRequest } from "@/lib/daraja/auth";
import { db } from "@/lib/db";

export const runtime = "nodejs";

export async function GET(
  request: Request,
  context: { params: Promise<{ reference: string }> },
) {
  try {
    if (!verifyPlatformRequest(request, "")) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
  } catch (error) {
    console.error("[daraja/status] Authentication is not configured", error);
    return NextResponse.json(
      { error: "Daraja platform authentication is not configured" },
      { status: 503 },
    );
  }

  const { reference } = await context.params;
  try {
    const transaction = await db.darajaTransaction.findUnique({
      where: { reference },
      select: {
        reference: true,
        productCode: true,
        productReference: true,
        amount: true,
        status: true,
        checkoutRequestId: true,
        mpesaReceiptNumber: true,
        resultCode: true,
        resultDescription: true,
        createdAt: true,
        verifiedAt: true,
      },
    });
    if (!transaction) {
      return NextResponse.json({ error: "Payment not found" }, { status: 404 });
    }

    return NextResponse.json({
      ...transaction,
      amount: Number(transaction.amount),
    });
  } catch (error) {
    console.error("[daraja/status] Status lookup failed", error);
    return NextResponse.json({ error: "Unable to retrieve payment status" }, { status: 500 });
  }
}
