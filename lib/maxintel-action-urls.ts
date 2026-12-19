function configuredUrl(value: string | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    if (url.protocol === "https:" && !url.username && !url.password) return url.toString();
  } catch {
    // Report invalid configuration without logging its value.
  }
  console.error("[maxintel-chat] Invalid action URL configuration");
  return null;
}

export function getMaxintelActionUrls() {
  return {
    identityLink: configuredUrl(process.env.MAXINTEL_ACCOUNT_LINK_URL),
    billing: configuredUrl(process.env.MAXINTEL_BILLING_URL),
  };
}
