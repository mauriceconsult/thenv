import { platformArticleSelect } from "@/lib/platform-article";
import { resolveArticleContext } from "@/lib/platform-ownership";
import { publishArticle } from "@/lib/writer-publication";
import { NextResponse } from "next/server";

export async function POST(
  req: Request,
  { params }: { params: Promise<{ writerId: string; articleId: string }> },
) {
  try {
    const { writerId, articleId } = await params;
    const context = await resolveArticleContext(req, writerId, articleId);
    if ("error" in context) return context.error;
    if (!context.article.title || !context.article.description) {
      return new NextResponse("Missing required fields", { status: 400 });
    }

    const article = await publishArticle(
      context.writer.id,
      context.article.id,
      {
        select: platformArticleSelect,
      },
    );
    return NextResponse.json(article);
  } catch (error) {
    console.error("[PLATFORM_ARTICLE_PUBLISH]", error);
    return new NextResponse("Internal Error", { status: 500 });
  }
}
