// app/(dashboard)/(routes)/writers/[writerId]/layout.tsx

import { db } from "@/lib/db";
import { redirect } from "next/navigation";
import WriterSidebar from "./_components/writer-sidebar";
import { WriterNavbar } from "./_components/writer-navbar";
import { Footer } from "@/components/footer";

const WriterLayout = async ({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ writerId: string }>;
}) => {
  const { writerId } = await params;

  const writer = await db.writer.findUnique({
    where: {
      id: writerId,
      isPublished: true,
    },
    include: {
      articles: {
        where: { isPublished: true },
        orderBy: { position: "asc" },
      },
    },
  });

  if (!writer) {
    redirect("/");
  }

  return (
    <div className="h-full">
      {/* Top navbar */}
      <div className="h-[80px] md:pl-80 fixed inset-x-0 top-0 z-50">
        <WriterNavbar writer={writer} />
      </div>

      {/* Article list sidebar */}
      <div className="hidden md:flex h-full w-80 flex-col fixed inset-y-0 left-0 z-40">
        <WriterSidebar writer={writer} />
      </div>

      {/* Page content + footer — both scroll together */}
      <main className="md:pl-80 pt-[80px] min-h-full flex flex-col">
        <div className="flex-1">
          {children}
        </div>
        <Footer variant="minimal" />
      </main>
    </div>
  );
};

export default WriterLayout;
