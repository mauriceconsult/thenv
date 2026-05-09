// app/(dashboard)/(routes)/reading-list/page.tsx
// Shows DB bookmarks for signed-in users.
// Guests see a prompt to sign in + note that their saved articles are stored locally.

import { auth } from "@clerk/nextjs/server";
import { getUserBookmarks } from "@/actions/bookmarks";
import { BookOpen, Bookmark, ArrowRight } from "lucide-react";
import Link from "next/link";
import Image from "next/image";

export default async function ReadingListPage() {
  const { userId } = await auth();

  // ── Guest state ──────────────────────────────────────────────────────────
  if (!userId) {
    return (
      <div className="p-6 max-w-3xl">
        <div className="border-b border-border pb-5 mb-8">
          <p className="font-mono text-[9px] tracking-[0.2em] uppercase text-muted-foreground mb-1">
            Reading list
          </p>
          <h1 className="font-serif text-3xl font-bold tracking-tight">
            Your saved articles
          </h1>
        </div>
        <div className="border border-dashed border-border p-10 text-center">
          <Bookmark className="h-8 w-8 text-muted-foreground/30 mx-auto mb-4" />
          <p className="font-mono text-[10px] tracking-widest uppercase text-muted-foreground mb-2">
            Sign in to sync your reading list
          </p>
          <p className="text-sm text-muted-foreground mb-6 max-w-sm mx-auto leading-relaxed">
            Your bookmarks are saved locally on this device. Sign in to sync
            them across devices and never lose them.
          </p>
          <Link
            href="/sign-in"
            className="inline-flex items-center gap-2 bg-primary text-primary-foreground px-4 py-2 text-sm font-medium hover:bg-primary/90 transition-colors rounded-md"
          >
            Sign in <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>
    );
  }

  // ── Signed-in: fetch from DB ─────────────────────────────────────────────
  const bookmarks = await getUserBookmarks(userId);

  return (
    <div className="p-6 max-w-3xl">

      {/* ── Header ── */}
      <div className="border-b border-border pb-5 mb-8">
        <p className="font-mono text-[9px] tracking-[0.2em] uppercase text-muted-foreground mb-1">
          Reading list
        </p>
        <div className="flex items-center justify-between">
          <h1 className="font-serif text-3xl font-bold tracking-tight">
            Your saved articles
          </h1>
          {bookmarks.length > 0 && (
            <p className="font-mono text-[9px] text-muted-foreground tracking-widest uppercase">
              {bookmarks.length} saved
            </p>
          )}
        </div>
      </div>

      {/* ── Empty state ── */}
      {bookmarks.length === 0 ? (
        <div className="border border-dashed border-border p-10 text-center">
          <BookOpen className="h-8 w-8 text-muted-foreground/30 mx-auto mb-4" />
          <p className="font-mono text-[10px] tracking-widest uppercase text-muted-foreground mb-2">
            No saved articles yet
          </p>
          <p className="text-sm text-muted-foreground mb-6 max-w-sm mx-auto leading-relaxed">
            Tap the bookmark icon on any article to save it here for later.
          </p>
          <Link
            href="/news"
            className="inline-flex items-center gap-2 border border-border px-4 py-2 text-sm hover:bg-accent transition-colors rounded-md"
          >
            Browse articles <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      ) : (
        /* ── Article list ── */
        <div className="divide-y divide-border">
          {bookmarks.map(({ id, article, createdAt }) => (
            <Link
              key={id}
              href={`/writers/${article.writer.id}/articles/${article.id}`}
              className="group flex gap-4 py-5 hover:bg-accent/20 -mx-2 px-2 transition-colors"
            >
              {/* Cover image */}
              {article.imageUrl ? (
                <div className="relative w-20 h-14 flex-shrink-0 overflow-hidden">
                  <Image
                    src={article.imageUrl}
                    alt={article.title}
                    fill
                    className="object-cover"
                    sizes="80px"
                  />
                </div>
              ) : (
                <div className="w-20 h-14 flex-shrink-0 bg-muted/40 flex items-center justify-center">
                  <BookOpen className="h-5 w-5 text-muted-foreground/30" />
                </div>
              )}

              {/* Text */}
              <div className="flex-1 min-w-0">
                <p className="font-mono text-[8px] tracking-widest uppercase text-muted-foreground mb-1">
                  {article.writer.title}
                </p>
                <h2 className="font-serif text-sm font-semibold leading-snug text-foreground group-hover:underline underline-offset-2 line-clamp-2">
                  {article.title}
                </h2>
                <p className="font-mono text-[8px] text-muted-foreground/50 mt-1.5 tracking-wide">
                  Saved {new Date(createdAt).toLocaleDateString("en-GB", {
                    day: "numeric", month: "short", year: "numeric"
                  })}
                </p>
              </div>

              <ArrowRight className="h-4 w-4 text-muted-foreground/30 flex-shrink-0 self-center opacity-0 group-hover:opacity-100 transition-opacity" />
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
