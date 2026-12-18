import { NextResponse } from "next/server";
import {
  getMaxintelApiUrl,
  getMaxintelSessionToken,
} from "@/lib/maxintel-server";

export async function POST(request: Request) {
  let token: string | null;
  try {
    token = await getMaxintelSessionToken();
  } catch (error) {
    console.error("[api/maxintel/chat] Clerk session lookup failed", error);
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
    upstream = await fetch(getMaxintelApiUrl("/platform/chat"), {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        Accept: "text/event-stream, application/json",
      },
      body: await request.text(),
      signal: request.signal,
      cache: "no-store",
    });
  } catch (error) {
    console.error("[api/maxintel/chat] Maxintel request failed", error);
    return NextResponse.json(
      { error: "Chat service is unavailable", code: "manager_unavailable" },
      { status: 503 },
    );
  }

  const headers = new Headers();
  for (const name of ["content-type", "cache-control", "retry-after"]) {
    const value = upstream.headers.get(name);
    if (value) headers.set(name, value);
  }
  headers.set("X-Accel-Buffering", "no");
  return new Response(upstream.body, {
    status: upstream.status,
    headers,
  });
}
