import type { DarajaStkCallback } from "@/lib/daraja/types";

export function normalizeProductCode(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const productCode = value.trim().toUpperCase();
  return /^[A-Z][A-Z0-9_-]{1,30}$/.test(productCode)
    ? productCode
    : null;
}

export function normalizePhoneNumber(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const digits = value.replace(/\D/g, "");
  const localNumber = digits.startsWith("254")
    ? digits.slice(3)
    : digits.startsWith("0")
      ? digits.slice(1)
      : digits;
  return /^[17]\d{8}$/.test(localNumber) ? `254${localNumber}` : null;
}

export function parseStkCallback(value: unknown): DarajaStkCallback | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const callback = value as Record<string, unknown>;
  if (
    typeof callback.MerchantRequestID !== "string" ||
    typeof callback.CheckoutRequestID !== "string" ||
    !Number.isInteger(callback.ResultCode) ||
    typeof callback.ResultDesc !== "string"
  ) {
    return null;
  }

  const metadata = callback.CallbackMetadata;
  if (metadata !== undefined) {
    if (!metadata || typeof metadata !== "object" || Array.isArray(metadata)) {
      return null;
    }
    const items = (metadata as Record<string, unknown>).Item;
    if (
      items !== undefined &&
      (!Array.isArray(items) ||
        !items.every(
          (item) =>
            !!item &&
            typeof item === "object" &&
            !Array.isArray(item) &&
            typeof (item as Record<string, unknown>).Name === "string",
        ))
    ) {
      return null;
    }
  }

  return callback as unknown as DarajaStkCallback;
}

export function callbackMetadata(
  callback: DarajaStkCallback,
): Map<string, string | number> {
  const items = callback.CallbackMetadata?.Item ?? [];
  return new Map(
    items.flatMap((item) =>
      item.Value === undefined ? [] : [[item.Name, item.Value] as const],
    ),
  );
}
