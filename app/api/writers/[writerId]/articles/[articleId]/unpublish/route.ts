import { db } from "@/lib/db";
import { auth } from "@clerk/nextjs/server";
import { unpublishArticle } from "@/lib/writer-publication";
import { NextResponse } from "next/server";

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ writerId: string; articleId: string }> },
) {
  try {
    const { userId } = await auth();
    if (!userId) {
      return new NextResponse("Unauthorized", { status: 401 });
    }
    const ownTopic = await db.writer.findUnique({
      where: {
        id: (await params).writerId,
        userId,
      },
    });
    if (!ownTopic) {
      return new NextResponse("Unauthorized", { status: 401 });
    }

    const unpublishedArticle = await unpublishArticle(
      (await params).writerId,
      (await params).articleId,
    );
    return NextResponse.json(unpublishedArticle);
  } catch (error) {
    console.log("[ARTICLE_UNPUBLISH]", error);
    return new NextResponse("Internal Error", { status: 500 });
  }
}
