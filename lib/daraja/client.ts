import { getDarajaConfig } from "@/lib/daraja/config";
import type {
  DarajaStkPushResponse,
  DarajaStkQueryResponse,
} from "@/lib/daraja/types";

const REQUEST_TIMEOUT_MS = 10_000;

let cachedToken: { value: string; expiresAt: number } | undefined;

export class DarajaRequestError extends Error {
  constructor(
    message: string,
    readonly outcome: "REJECTED" | "UNKNOWN",
    readonly resultCode?: number,
  ) {
    super(message);
    this.name = "DarajaRequestError";
  }
}

function apiBaseUrl(environment: "sandbox" | "production"): string {
  return environment === "production"
    ? "https://api.safaricom.co.ke"
    : "https://sandbox.safaricom.co.ke";
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
): Promise<Response> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timeout);
  }
}

async function readJson(response: Response): Promise<Record<string, unknown>> {
  let data: unknown;
  try {
    data = await response.json();
  } catch {
    throw new Error("Daraja returned a non-JSON response");
  }
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    throw new Error("Daraja returned an invalid response");
  }
  return data as Record<string, unknown>;
}

async function accessToken(): Promise<string> {
  if (cachedToken && cachedToken.expiresAt > Date.now() + 30_000) {
    return cachedToken.value;
  }

  const config = getDarajaConfig();
  const credentials = Buffer.from(
    `${config.consumerKey}:${config.consumerSecret}`,
  ).toString("base64");
  const url = new URL(
    "/oauth/v1/generate",
    apiBaseUrl(config.environment),
  );
  url.searchParams.set("grant_type", "client_credentials");

  const response = await fetchWithTimeout(url.toString(), {
    headers: { Authorization: `Basic ${credentials}` },
    cache: "no-store",
  });
  const data = await readJson(response);
  if (!response.ok || typeof data.access_token !== "string") {
    throw new Error(`Daraja OAuth failed with HTTP ${response.status}`);
  }

  const expiresIn = Number(data.expires_in);
  if (!Number.isFinite(expiresIn) || expiresIn <= 0) {
    throw new Error("Daraja OAuth returned an invalid token expiry");
  }
  cachedToken = {
    value: data.access_token,
    expiresAt: Date.now() + expiresIn * 1000,
  };
  return cachedToken.value;
}

function darajaTimestamp(date = new Date()): string {
  return new Date(date.getTime() + 3 * 60 * 60 * 1000)
    .toISOString()
    .replace(/\D/g, "")
    .slice(0, 14);
}

function stkPassword(shortcode: string, passkey: string, timestamp: string) {
  return Buffer.from(`${shortcode}${passkey}${timestamp}`).toString("base64");
}

export async function initiateStkPush(input: {
  amount: number;
  phoneNumber: string;
  accountReference: string;
  transactionDescription: string;
}): Promise<DarajaStkPushResponse> {
  let config: ReturnType<typeof getDarajaConfig>;
  let token: string;
  try {
    config = getDarajaConfig();
    token = await accessToken();
  } catch (error) {
    throw new DarajaRequestError(
      error instanceof Error ? error.message : "Daraja authentication failed",
      "REJECTED",
    );
  }
  const timestamp = darajaTimestamp();
  const response = await fetchWithTimeout(
    `${apiBaseUrl(config.environment)}/mpesa/stkpush/v1/processrequest`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        BusinessShortCode: config.shortcode,
        Password: stkPassword(config.shortcode, config.passkey, timestamp),
        Timestamp: timestamp,
        TransactionType: config.transactionType,
        Amount: input.amount,
        PartyA: input.phoneNumber,
        PartyB: config.shortcode,
        PhoneNumber: input.phoneNumber,
        CallBackURL: config.callbackUrl,
        AccountReference: input.accountReference,
        TransactionDesc: input.transactionDescription,
      }),
      cache: "no-store",
    },
  ).catch((error: unknown) => {
    throw new DarajaRequestError(
      error instanceof Error ? error.message : "Daraja STK Push request failed",
      "UNKNOWN",
    );
  });
  let data: Record<string, unknown>;
  try {
    data = await readJson(response);
  } catch (error) {
    throw new DarajaRequestError(
      error instanceof Error ? error.message : "Invalid Daraja STK Push response",
      "UNKNOWN",
    );
  }
  if (!response.ok) {
    const description =
      typeof data.errorMessage === "string"
        ? data.errorMessage
        : typeof data.ResponseDescription === "string"
          ? data.ResponseDescription
          : `HTTP ${response.status}`;
    throw new DarajaRequestError(
      `Daraja STK Push request failed: ${description}`,
      response.status >= 400 && response.status < 500 ? "REJECTED" : "UNKNOWN",
    );
  }
  if (typeof data.ResponseCode !== "string") {
    throw new DarajaRequestError(
      "Daraja returned an invalid STK Push response code",
      "UNKNOWN",
    );
  }
  if (data.ResponseCode !== "0") {
    const description =
      typeof data.errorMessage === "string"
        ? data.errorMessage
        : typeof data.ResponseDescription === "string"
          ? data.ResponseDescription
          : "Daraja rejected the STK Push request";
    const resultCode =
      typeof data.ResponseCode === "string" && /^\d+$/.test(data.ResponseCode)
        ? Number(data.ResponseCode)
        : undefined;
    throw new DarajaRequestError(
      `Daraja STK Push was rejected: ${description}`,
      "REJECTED",
      resultCode,
    );
  }
  if (
    typeof data.MerchantRequestID !== "string" ||
    typeof data.CheckoutRequestID !== "string"
  ) {
    throw new DarajaRequestError(
      "Daraja accepted the STK Push request but returned no correlation IDs",
      "UNKNOWN",
    );
  }

  return data as unknown as DarajaStkPushResponse;
}

export async function queryStkPush(
  checkoutRequestId: string,
): Promise<DarajaStkQueryResponse> {
  const config = getDarajaConfig();
  const timestamp = darajaTimestamp();
  const token = await accessToken();
  const response = await fetchWithTimeout(
    `${apiBaseUrl(config.environment)}/mpesa/stkpushquery/v1/query`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        BusinessShortCode: config.shortcode,
        Password: stkPassword(config.shortcode, config.passkey, timestamp),
        Timestamp: timestamp,
        CheckoutRequestID: checkoutRequestId,
      }),
      cache: "no-store",
    },
  );
  const data = await readJson(response);
  if (!response.ok || data.ResultCode === undefined) {
    throw new Error(`Daraja STK status query failed with HTTP ${response.status}`);
  }
  return data as unknown as DarajaStkQueryResponse;
}
