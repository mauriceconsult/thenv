// lib/platform-ownership.ts (blog)
import { db } from "@/lib/db";
import { NextResponse } from "next/server";
import { requirePlatformUser } from "./platform-auth";

const fail = (error: string, status: number) => ({
  error: NextResponse.json({ error }, { status }),
});

export async function resolveWriterContext(req: Request, writerId: string) {
  const userId = await requirePlatformUser(req);
  if (!userId) return fail("Invalid token", 401);
  const writer = await db.writer.findFirst({ where: { id: writerId, userId } });
  if (!writer) return fail("Writer not found", 404);
  return { userId, writer };
}

export async function resolveArticleContext(
  req: Request,
  writerId: string,
  articleId: string,
) {
  const ctx = await resolveWriterContext(req, writerId);
  if ("error" in ctx) return ctx;
  const article = await db.article.findFirst({
    where: { id: articleId, writerId: ctx.writer.id },
  });
  if (!article) return fail("Article not found", 404);
  return { ...ctx, article };
}
