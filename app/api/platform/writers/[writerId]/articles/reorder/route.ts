import { db } from "@/lib/db";
import { reorderSchema } from "@/lib/blog-validation";
import { resolveWriterContext } from "@/lib/platform-ownership";
import { NextResponse } from "next/server";

export async function POST(
  req: Request,
  { params }: { params: Promise<{ writerId: string }> },
) {
  try {
    const { writerId } = await params;
    const context = await resolveWriterContext(req, writerId);
    if ("error" in context) return context.error;

    const parsedBody = reorderSchema.safeParse(await req.json());
    if (!parsedBody.success) {
      return NextResponse.json(
        { error: "Invalid request body" },
        { status: 400 },
      );
    }

    const { list } = parsedBody.data;
    if (list.length > 0) {
      const articles = await db.article.findMany({
        where: {
          writerId: context.writer.id,
          id: { in: list.map(({ id }) => id) },
        },
        select: { id: true },
      });
      if (articles.length !== list.length) {
        return NextResponse.json(
          { error: "Article not found" },
          { status: 404 },
        );
      }

      await db.$transaction(
        list.map(({ id, position }) =>
          db.article.update({
            where: { id, writerId: context.writer.id },
            data: { position },
          }),
        ),
      );
    }
    return new NextResponse("Success", { status: 200 });
  } catch (error) {
    console.error("[PLATFORM_ARTICLES_REORDER]", error);
    return new NextResponse("Internal Error", { status: 500 });
  }
}
