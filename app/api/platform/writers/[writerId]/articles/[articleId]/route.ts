import { db } from "@/lib/db";
import { articleUpdateSchema } from "@/lib/blog-validation";
import { platformArticleSelect } from "@/lib/platform-article";
import { resolveArticleContext } from "@/lib/platform-ownership";
import { NextResponse } from "next/server";

type RouteContext = {
  params: Promise<{ writerId: string; articleId: string }>;
};

export async function PATCH(req: Request, { params }: RouteContext) {
  try {
    const { writerId, articleId } = await params;
    const context = await resolveArticleContext(req, writerId, articleId);
    if ("error" in context) return context.error;

    const parsedBody = articleUpdateSchema.safeParse(await req.json());
    if (!parsedBody.success) {
      return NextResponse.json(
        { error: "Invalid request body" },
        { status: 400 },
      );
    }

    const article = await db.article.update({
      where: { id: context.article.id, writerId: context.writer.id },
      data: parsedBody.data,
      select: platformArticleSelect,
    });
    return NextResponse.json(article);
  } catch (error) {
    console.error("[PLATFORM_ARTICLE_PATCH]", error);
    return NextResponse.json({ error: "Internal Error" }, { status: 500 });
  }
}
