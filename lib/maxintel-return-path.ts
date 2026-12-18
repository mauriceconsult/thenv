const FALLBACK_RETURN_PATH = "/chat";

export function safeReturnPath(value: string | null | undefined): string {
  if (
    !value ||
    !value.startsWith("/") ||
    value.startsWith("//") ||
    value.includes("\\") ||
    /[\u0000-\u001f]/.test(value)
  ) {
    return FALLBACK_RETURN_PATH;
  }

  try {
    const destination = new URL(value, "https://maxintel.invalid");
    if (destination.origin !== "https://maxintel.invalid") {
      return FALLBACK_RETURN_PATH;
    }
    return `${destination.pathname}${destination.search}${destination.hash}`;
  } catch {
    return FALLBACK_RETURN_PATH;
  }
}
