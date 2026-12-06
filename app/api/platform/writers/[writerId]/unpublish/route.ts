import { resolveWriterContext } from "@/lib/platform-ownership";
import { unpublishWriter } from "@/lib/writer-publication";
import { NextResponse } from "next/server";

export async function POST(
  req: Request,
  { params }: { params: Promise<{ writerId: string }> },
) {
  try {
    const { writerId } = await params;
    const context = await resolveWriterContext(req, writerId);
    if ("error" in context) return context.error;

    const writer = await unpublishWriter(writerId);
    return NextResponse.json(writer);
  } catch (error) {
    console.error("[PLATFORM_WRITER_UNPUBLISH]", error);
    return new NextResponse("Internal Error", { status: 500 });
  }
}
