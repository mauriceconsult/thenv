import { db } from "@/lib/db";
import { writerUpdateSchema } from "@/lib/blog-validation";
import { resolveWriterContext } from "@/lib/platform-ownership";
import { NextResponse } from "next/server";

type RouteContext = { params: Promise<{ writerId: string }> };

export async function PATCH(req: Request, { params }: RouteContext) {
  try {
    const { writerId } = await params;
    const context = await resolveWriterContext(req, writerId);
    if ("error" in context) return context.error;

    const parsedBody = writerUpdateSchema.safeParse(await req.json());
    if (!parsedBody.success) {
      return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
    }

    const writer = await db.writer.update({
      where: { id: writerId, userId: context.userId },
      data: parsedBody.data,
    });
    return NextResponse.json(writer);
  } catch (error) {
    console.error("[PLATFORM_WRITER_PATCH]", error);
    return NextResponse.json({ error: "Internal Error" }, { status: 500 });
  }
}
