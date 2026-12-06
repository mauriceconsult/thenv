import { db } from "@/lib/db";
import { requirePlatformUser } from "@/lib/platform-auth";
import { writerCreateSchema } from "@/lib/blog-validation";
import { NextResponse } from "next/server";

export async function GET(req: Request) {
  try {
    const userId = await requirePlatformUser(req);
    if (!userId) return NextResponse.json({ error: "Invalid token" }, { status: 401 });

    const writers = await db.writer.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
    });
    return NextResponse.json(writers);
  } catch (error) {
    console.error("[PLATFORM_WRITERS_GET]", error);
    return NextResponse.json({ error: "Internal Error" }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const userId = await requirePlatformUser(req);
    if (!userId) return NextResponse.json({ error: "Invalid token" }, { status: 401 });

    const parsedBody = writerCreateSchema.safeParse(await req.json());
    if (!parsedBody.success) {
      return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
    }

    const writer = await db.writer.create({
      data: { userId, title: parsedBody.data.title, isPublished: false },
    });
    return NextResponse.json(writer);
  } catch (error) {
    console.error("[PLATFORM_WRITERS_POST]", error);
    return NextResponse.json({ error: "Internal Error" }, { status: 500 });
  }
}
