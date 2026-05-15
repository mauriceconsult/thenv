import { db } from "@/lib/db";
import { Categories } from "@/app/(dashboard)/(routes)/search/_components/categories";
import { SearchInput } from "@/components/search-input";
import { getTopics } from "@/actions/get-topics";
import { auth } from "@clerk/nextjs/server";
import { redirect } from "next/navigation";
import { TopicsList } from "@/components/topics-list";
import { Newspaper, PenLine } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";

const NewsPage = async () => {
  const { userId } = await auth();
  if (!userId) return redirect("/sign-in?redirect_url=/news");

  const categories = await db.category.findMany({ orderBy: { name: "asc" } });
  const topics = await getTopics({ userId });

  return (
    <>
      <div className="px-6 pt-6 md:hidden block">
        <SearchInput />
      </div>

      {/* Page header */}
      <div className="px-6 pt-6 pb-4 border-b border-border">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 mb-1">
            <Newspaper className="h-4 w-4 text-muted-foreground" />
            <p className="font-mono text-[10px] tracking-[0.2em] uppercase text-muted-foreground">
              News & articles
            </p>
          </div>
          {/* Writer CTA — the key differentiator */}
          <Link href="/editor/writers/create">
            <Button size="sm" variant="outline" className="gap-2 font-mono text-xs">
              <PenLine className="h-3.5 w-3.5" />
              Start blogging
            </Button>
          </Link>
        </div>
        <h1 className="text-2xl font-bold tracking-tight">The Editorial</h1>
        <p className="text-sm text-muted-foreground mt-1">
          Business news, analysis, and insights from your favorite freelance creators.
        </p>
      </div>

      <div className="p-6 space-y-4">
        <Categories items={categories} />
        <TopicsList items={topics} />
      </div>
    </>
  );
};

export default NewsPage;