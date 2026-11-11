import { NextResponse } from "next/server";
import { cronRequestIsAuthorized, processDarajaWork } from "@/lib/daraja/processing";

export const runtime = "nodejs";
export const maxDuration = 60;

async function handle(request: Request) {
  try {
    if (!cronRequestIsAuthorized(request)) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
  } catch (error) {
    console.error("[api/daraja/process] Worker authentication is not configured", error);
    return NextResponse.json(
      { error: "Daraja worker authentication is not configured" },
      { status: 503 },
    );
  }

  try {
    return NextResponse.json(await processDarajaWork());
  } catch (error) {
    console.error("[api/daraja/process] Worker run failed", error);
    return NextResponse.json({ error: "Payment processing failed" }, { status: 500 });
  }
}

export async function GET(request: Request) {
  return handle(request);
}

export async function POST(request: Request) {
  return handle(request);
}
