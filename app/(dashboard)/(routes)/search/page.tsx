import { db } from "@/lib/db";
import { Categories } from "./_components/categories";
import { SearchInput } from "@/components/search-input";
import { getTopics } from "@/actions/get-topics";
import { auth } from "@clerk/nextjs/server";
import { redirect } from "next/navigation";
import { TopicsList } from "@/components/topics-list";
import { Compass } from "lucide-react";

interface SearchPageProps {
  searchParams: Promise<{ title: string; categoryId: string }>;
}

const SearchPage = async ({ searchParams }: SearchPageProps) => {
  const { userId } = await auth();
  if (!userId) return redirect("/");

  const { title, categoryId } = await searchParams;
  const isFiltered = !!(title || categoryId);

  const categories = await db.category.findMany({ orderBy: { name: "asc" } });
  const topics = await getTopics({ userId, title, categoryId });

  return (
    <>
      <div className="px-6 pt-6 md:hidden block">
        <SearchInput />
      </div>

      {/* Page header — gives /search its own identity */}
      <div className="px-6 pt-6 pb-4 border-b border-border">
        <div className="flex items-center gap-2 mb-1">
          <Compass className="h-4 w-4 text-muted-foreground" />
          <p className="font-mono text-[10px] tracking-[0.2em] uppercase text-muted-foreground">
            Discover
          </p>
        </div>
        <h1 className="text-2xl font-bold tracking-tight">
          {isFiltered ? "Search results" : "Explore topics"}
        </h1>
        <p className="text-sm text-muted-foreground mt-1">
          {isFiltered
            ? `Showing results${title ? ` for "${title}"` : ""}${categoryId ? " in selected category" : ""}.`
            : "Browse all beats and topics across the platform."}
        </p>
      </div>

      <div className="p-6 space-y-4">
        <Categories items={categories} />
        <TopicsList items={topics} />
      </div>
    </>
  );
};

export default SearchPage;
