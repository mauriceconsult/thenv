import { isIP } from "node:net";

export type DarajaEnvironment = "sandbox" | "production";

export interface DarajaConfig {
  environment: DarajaEnvironment;
  consumerKey: string;
  consumerSecret: string;
  shortcode: string;
  passkey: string;
  transactionType: "CustomerPayBillOnline" | "CustomerBuyGoodsOnline";
  callbackUrl: string;
}

export interface ProductWebhookConfig {
  url: string;
  secret: string;
}

function requiredEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

export function getDarajaConfig(): DarajaConfig {
  const environment = process.env.DARAJA_ENV?.trim() || "sandbox";
  if (environment !== "sandbox" && environment !== "production") {
    throw new Error("DARAJA_ENV must be 'sandbox' or 'production'");
  }

  const shortcode = requiredEnv("DARAJA_SHORTCODE");
  if (!/^\d{5,7}$/.test(shortcode)) {
    throw new Error("DARAJA_SHORTCODE must contain 5 to 7 digits");
  }

  const transactionType =
    process.env.DARAJA_TRANSACTION_TYPE?.trim() || "CustomerPayBillOnline";
  if (
    transactionType !== "CustomerPayBillOnline" &&
    transactionType !== "CustomerBuyGoodsOnline"
  ) {
    throw new Error("DARAJA_TRANSACTION_TYPE is not supported");
  }

  const callbackUrl = new URL(
    process.env.DARAJA_CALLBACK_URL?.trim() ||
      "https://maxnovate.com/daraja/webhook",
  );
  if (
    callbackUrl.protocol !== "https:" ||
    callbackUrl.username ||
    callbackUrl.password
  ) {
    throw new Error("DARAJA_CALLBACK_URL must be an HTTPS URL");
  }

  return {
    environment,
    consumerKey: requiredEnv("DARAJA_CONSUMER_KEY"),
    consumerSecret: requiredEnv("DARAJA_CONSUMER_SECRET"),
    shortcode,
    passkey: requiredEnv("DARAJA_PASSKEY"),
    transactionType,
    callbackUrl: callbackUrl.toString(),
  };
}

export function getPlatformApiKey(): string {
  const key = requiredEnv("DARAJA_PLATFORM_API_KEY");
  if (key.length < 32) {
    throw new Error("DARAJA_PLATFORM_API_KEY must be at least 32 characters");
  }
  return key;
}

export function getCronSecret(): string {
  const secret = requiredEnv("DARAJA_CRON_SECRET");
  if (secret.length < 32) {
    throw new Error("DARAJA_CRON_SECRET must be at least 32 characters");
  }
  return secret;
}

export function getProductWebhookConfig(
  productCode: string,
): ProductWebhookConfig | null {
  const rawConfig = process.env.DARAJA_PRODUCT_WEBHOOKS;
  if (!rawConfig) return null;

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawConfig);
  } catch {
    throw new Error("DARAJA_PRODUCT_WEBHOOKS must be valid JSON");
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("DARAJA_PRODUCT_WEBHOOKS must be a JSON object");
  }

  const entry = (parsed as Record<string, unknown>)[productCode];
  if (entry === undefined) return null;
  if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
    throw new Error(`Webhook configuration for ${productCode} is invalid`);
  }

  const { url, secret } = entry as Record<string, unknown>;
  if (typeof url !== "string" || typeof secret !== "string" || secret.length < 32) {
    throw new Error(`Webhook configuration for ${productCode} is invalid`);
  }

  const destination = new URL(url);
  const hostname = destination.hostname.toLowerCase();
  if (
    destination.protocol !== "https:" ||
    destination.username ||
    destination.password ||
    hostname === "localhost" ||
    hostname.endsWith(".localhost") ||
    hostname.endsWith(".local") ||
    isIP(hostname) !== 0
  ) {
    throw new Error(`Webhook URL for ${productCode} must use a public HTTPS hostname`);
  }

  return { url: destination.toString(), secret };
}
