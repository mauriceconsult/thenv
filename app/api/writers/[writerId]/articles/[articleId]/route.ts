import { db } from "@/lib/db";
import { auth } from "@clerk/nextjs/server";
import { articleUpdateSchema } from "@/lib/blog-validation";
import { deleteArticle } from "@/lib/writer-publication";
import { NextResponse } from "next/server";

export async function DELETE(
  req: Request,
  { params }: { params: Promise<{ writerId: string; articleId: string }> },
) {
  try {
    const { userId } = await auth();
    if (!userId) {
      return new NextResponse("Unauthorized", { status: 401 });
    }
    const writerOwner = await db.writer.findUnique({
      where: {
        id: (await params).writerId,
        userId,
      },
    });
    if (!writerOwner) {
      return new NextResponse("Unauthorized", { status: 401 });
    }
    const article = await db.article.findUnique({
      where: {
        id: (await params).articleId,
        writerId: (await params).writerId,
      },
    });
    if (!article) {
      return new NextResponse("Not found", { status: 404 });
    }
    const deletedArticle = await deleteArticle(
      (await params).writerId,
      (await params).articleId,
    );
    return NextResponse.json(deletedArticle);
  } catch (error) {
    console.log("[ARTICLE_ID_DELETE]", error);
    return new NextResponse("Internal Error", { status: 500 });
  }
}

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ writerId: string; articleId: string }> },
) {
  try {
    const { userId } = await auth();
    if (!userId) {
      return new NextResponse("Unauthorized", { status: 401 });
    }
    const body = await req.json();
    const parsedBody = articleUpdateSchema.safeParse(body);
    if (!parsedBody.success) {
      return new NextResponse("Invalid request body", { status: 400 });
    }

    const writerOwner = await db.writer.findUnique({
      where: {
        id: (await params).writerId,
        userId,
      },
    });
    if (!writerOwner) {
      return new NextResponse("Unauthorized", { status: 401 });
    }
    const article = await db.article.update({
      where: {
        id: (await params).articleId,
        writerId: (await params).writerId,
      },
      data: parsedBody.data,
    });

    return NextResponse.json(article);
  } catch (error) {
    console.log("[TOPIC_ARTICLE_ID]", error);
    return new NextResponse("Internal Error", { status: 500 });
  }
}
