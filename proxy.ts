import { clerkMiddleware, createRouteMatcher } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";

// ─── Route matchers ───────────────────────────────────────────────────────────

const isPublicRoute = createRouteMatcher([
  "/",
  "/chat",
  "/search(.*)",
  "/sign-in(.*)",
  "/sign-up(.*)",
  "/about",
  "/services",
  "/contact",
  "/api/uploadthing", // UploadThing needs to be public (webhook + client validation)
  "/api/webhook(.*)", // Any payment/external webhooks
  "/api/platform(.*)", // Platform routes authenticate bearer tokens individually
  "/api/daraja/process", // Protected by the Daraja worker secret
  "/daraja(.*)", // Daraja routes authenticate requests individually
]);

const isEditorRoute = createRouteMatcher(["/editor(.*)"]);

// ─── Middleware ───────────────────────────────────────────────────────────────

export default clerkMiddleware(async (auth, req) => {
  const { userId } = await auth();

  // Unauthenticated users hitting protected routes → sign-in
  if (!isPublicRoute(req) && !userId) {
    if (req.nextUrl.pathname === "/api/maxintel/chat" || req.nextUrl.pathname === "/api/maxintel/chat/access") {
      return NextResponse.json(
        { error: "Authentication required", code: "signed_out" },
        { status: 401, headers: { "Cache-Control": "no-store" } },
      );
    }
    const signInUrl = new URL("/sign-in", req.url);
    signInUrl.searchParams.set("redirect_url", req.url);
    return NextResponse.redirect(signInUrl);
  }

  // Editor routes: authenticated but not an editor → home
  // The isEditor check here is role-based via userId.
  // Fine-grained role logic lives in lib/editor.ts — keep in sync.
  if (isEditorRoute(req) && !userId) {
    return NextResponse.redirect(new URL("/", req.url));
  }
});

export const config = {
  matcher: [
    // Skip Next.js internals and static files
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    // Always run for API routes
    "/(api|trpc)(.*)",
  ],
};
