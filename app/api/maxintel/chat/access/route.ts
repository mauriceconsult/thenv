import { NextRequest, NextResponse } from "next/server";
import {
  getMaxintelApiUrl,
  getMaxintelSessionToken,
} from "@/lib/maxintel-server";
import { safeReturnPath } from "@/lib/maxintel-return-path";

function getConfiguredAction(
  configuredUrl: string | undefined,
  origin: string,
  returnPath: string,
): string | null {
  if (!configuredUrl?.trim()) return null;

  try {
    const target = new URL(configuredUrl, origin);
    if (target.protocol !== "https:" && target.origin !== origin) {
      return null;
    }
    target.searchParams.set("returnUrl", returnPath);
    return target.toString();
  } catch (error) {
    console.error("[api/maxintel/chat/access] Invalid configured action URL", error);
    return null;
  }
}

export async function GET(request: NextRequest) {
  const returnPath = safeReturnPath(
    request.nextUrl.searchParams.get("returnUrl"),
  );
  let token: string | null;
  try {
    token = await getMaxintelSessionToken();
  } catch (error) {
    console.error("[api/maxintel/chat/access] Clerk session lookup failed", error);
    return NextResponse.json(
      { error: "Authentication unavailable", code: "manager_unavailable" },
      { status: 503 },
    );
  }
  if (!token) {
    return NextResponse.json(
      { error: "Authentication required", code: "signed_out" },
      { status: 401 },
    );
  }

  let upstream: Response;
  try {
    upstream = await fetch(getMaxintelApiUrl("/platform/chat/access"), {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
    });
  } catch (error) {
    console.error("[api/maxintel/chat/access] Maxintel request failed", error);
    return NextResponse.json(
      { error: "Billing service is unavailable", code: "manager_unavailable" },
      { status: 503 },
    );
  }

  let body: unknown;
  try {
    body = await upstream.json();
  } catch (error) {
    console.error("[api/maxintel/chat/access] Invalid Maxintel response", error);
    return NextResponse.json(
      { error: "Billing service is unavailable", code: "manager_unavailable" },
      { status: 503 },
    );
  }
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    console.error("[api/maxintel/chat/access] Unexpected Maxintel response shape");
    return NextResponse.json(
      { error: "Billing service is unavailable", code: "manager_unavailable" },
      { status: 503 },
    );
  }

  return NextResponse.json(
    {
      ...body,
      actions: {
        identityLink: getConfiguredAction(
          process.env.MAXINTEL_ACCOUNT_LINK_URL,
          request.nextUrl.origin,
          returnPath,
        ),
        billing: getConfiguredAction(
          process.env.MAXINTEL_BILLING_URL,
          request.nextUrl.origin,
          returnPath,
        ),
      },
    },
    { status: upstream.status },
  );
}
