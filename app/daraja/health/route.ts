import { NextResponse } from "next/server";
import {
  getCronSecret,
  getDarajaConfig,
  getPlatformApiKey,
} from "@/lib/daraja/config";

export const runtime = "nodejs";

export async function GET() {
  const checks = {
    provider: false,
    platformAuthentication: false,
    workerAuthentication: false,
  };
  const errors: string[] = [];

  try {
    getDarajaConfig();
    checks.provider = true;
  } catch (error) {
    errors.push(error instanceof Error ? error.message : "Daraja configuration is invalid");
  }
  try {
    getPlatformApiKey();
    checks.platformAuthentication = true;
  } catch (error) {
    errors.push(error instanceof Error ? error.message : "Platform authentication is invalid");
  }
  try {
    getCronSecret();
    checks.workerAuthentication = true;
  } catch (error) {
    errors.push(error instanceof Error ? error.message : "Worker authentication is invalid");
  }

  const ready = Object.values(checks).every(Boolean);
  return NextResponse.json(
    { status: ready ? "ready" : "not_configured", checks, errors },
    { status: ready ? 200 : 503 },
  );
}
