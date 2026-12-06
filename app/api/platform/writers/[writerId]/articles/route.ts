import { db } from "@/lib/db";
import { articleCreateSchema } from "@/lib/blog-validation";
import { platformArticleSelect } from "@/lib/platform-article";
import { resolveWriterContext } from "@/lib/platform-ownership";
import { NextResponse } from "next/server";

type RouteContext = { params: Promise<{ writerId: string }> };

export async function GET(req: Request, { params }: RouteContext) {
  try {
    const { writerId } = await params;
    const context = await resolveWriterContext(req, writerId);
    if ("error" in context) return context.error;

    const articles = await db.article.findMany({
      where: { writerId: context.writer.id },
      orderBy: { position: "asc" },
      select: platformArticleSelect,
    });
    return NextResponse.json(articles);
  } catch (error) {
    console.error("[PLATFORM_ARTICLES_GET]", error);
    return NextResponse.json({ error: "Internal Error" }, { status: 500 });
  }
}

export async function POST(req: Request, { params }: RouteContext) {
  try {
    const { writerId } = await params;
    const context = await resolveWriterContext(req, writerId);
    if ("error" in context) return context.error;

    const parsedBody = articleCreateSchema.safeParse(await req.json());
    if (!parsedBody.success) {
      return NextResponse.json(
        { error: "Invalid request body" },
        { status: 400 },
      );
    }

    const lastArticle = await db.article.findFirst({
      where: { writerId: context.writer.id },
      orderBy: { position: "desc" },
    });
    const article = await db.article.create({
      data: {
        title: parsedBody.data.title,
        writerId: context.writer.id,
        position: lastArticle ? lastArticle.position + 1 : 1,
        description: parsedBody.data.description,
        imageUrl:
          parsedBody.data.imageUrl === undefined
            ? ""
            : parsedBody.data.imageUrl,
        mediaFormat: parsedBody.data.mediaFormat,
        mediaUrl: parsedBody.data.mediaUrl,
        mediaCaption: parsedBody.data.mediaCaption,
        galleryUrls: parsedBody.data.galleryUrls ?? [],
        audioUrl: parsedBody.data.audioUrl,
        isPublished: false,
      },
      select: platformArticleSelect,
    });
    return NextResponse.json(article);
  } catch (error) {
    console.error("[PLATFORM_ARTICLES_POST]", error);
    return NextResponse.json({ error: "Internal Error" }, { status: 500 });
  }
}
