import { createHmac, timingSafeEqual } from "node:crypto";
import { getPlatformApiKey } from "@/lib/daraja/config";

const MAX_REQUEST_AGE_SECONDS = 300;

function safeEqual(left: string, right: string): boolean {
  const leftBuffer = Buffer.from(left);
  const rightBuffer = Buffer.from(right);
  return (
    leftBuffer.length === rightBuffer.length &&
    timingSafeEqual(leftBuffer, rightBuffer)
  );
}

export function verifyPlatformRequest(
  request: Request,
  rawBody: string,
): boolean {
  const apiKey = getPlatformApiKey();
  const suppliedKey = request.headers.get("x-api-key") || "";
  const timestamp = request.headers.get("x-daraja-timestamp") || "";
  const signature = request.headers.get("x-daraja-signature") || "";
  const timestampSeconds = Number(timestamp);

  if (
    !safeEqual(suppliedKey, apiKey) ||
    !/^\d{10}$/.test(timestamp) ||
    !Number.isSafeInteger(timestampSeconds) ||
    Math.abs(Math.floor(Date.now() / 1000) - timestampSeconds) >
      MAX_REQUEST_AGE_SECONDS ||
    !/^[a-f0-9]{64}$/i.test(signature)
  ) {
    return false;
  }

  const expected = createHmac("sha256", apiKey)
    .update(`${timestamp}.${rawBody}`)
    .digest("hex");
  return safeEqual(signature.toLowerCase(), expected);
}

export function signProductWebhook(
  secret: string,
  timestamp: string,
  rawBody: string,
): string {
  return createHmac("sha256", secret)
    .update(`${timestamp}.${rawBody}`)
    .digest("hex");
}
