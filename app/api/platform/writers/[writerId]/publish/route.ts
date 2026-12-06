import { db } from "@/lib/db";
import { resolveWriterContext } from "@/lib/platform-ownership";
import { publishWriter } from "@/lib/writer-publication";
import { NextResponse } from "next/server";

export async function POST(
  req: Request,
  { params }: { params: Promise<{ writerId: string }> },
) {
  try {
    const { writerId } = await params;
    const context = await resolveWriterContext(req, writerId);
    if ("error" in context) return context.error;

    const writer = await db.writer.findUnique({
      where: { id: writerId, userId: context.userId },
      include: { articles: true },
    });
    if (
      !writer?.title ||
      !writer.description ||
      !writer.imageUrl ||
      !writer.categoryId ||
      !writer.articles.some((article) => article.isPublished)
    ) {
      return new NextResponse("Missing required fields", { status: 401 });
    }

    const publishedWriter = await publishWriter(writerId);
    return NextResponse.json(publishedWriter);
  } catch (error) {
    console.error("[PLATFORM_WRITER_PUBLISH]", error);
    return new NextResponse("Internal Error", { status: 500 });
  }
}
