// components/bookmark-button.tsx
// Drop-in button that works in any context.
// Reads bookmark state from the useBookmarks hook — must be used inside
// a BookmarksProvider or passed the hook's return values directly.
//
// Usage (standalone, manages its own state):
//   <BookmarkButton articleId={article.id} />
//
// Usage (shared hook, e.g. in a feed where you want one hook for all):
//   const bm = useBookmarks(serverIds);
//   <BookmarkButton articleId={id} isBookmarked={bm.isBookmarked(id)} onToggle={() => bm.toggle(id)} />

"use client";

import { useState } from "react";
import { Bookmark } from "lucide-react";
import { cn } from "@/lib/utils";
import { toggleBookmark } from "@/actions/bookmarks";
import { useAuth } from "@clerk/nextjs";

interface BookmarkButtonProps {
  articleId:    string;
  initialState?: boolean;           // pre-set from server
  variant?:     "icon" | "pill";    // icon = compact, pill = with label
  className?:   string;
  // Optional — pass these when coordinating with a shared useBookmarks hook
  isBookmarked?: boolean;
  onToggle?:     () => void;
}

export function BookmarkButton({
  articleId,
  initialState = false,
  variant = "icon",
  className,
  isBookmarked: controlledBookmarked,
  onToggle: controlledToggle,
}: BookmarkButtonProps) {
  const { userId } = useAuth();
  const [localBookmarked, setLocalBookmarked] = useState(initialState);
  const [pending, setPending] = useState(false);

  // Controlled vs uncontrolled
  const bookmarked = controlledBookmarked ?? localBookmarked;

  const handleToggle = async (e: React.MouseEvent) => {
    e.preventDefault(); // don't trigger parent links
    e.stopPropagation();
    if (pending) return;

    if (controlledToggle) {
      controlledToggle();
      return;
    }

    // Uncontrolled path
    setPending(true);
    setLocalBookmarked((prev) => !prev); // optimistic

    if (userId) {
      const result = await toggleBookmark(articleId);
      if (result.error) setLocalBookmarked((prev) => !prev); // revert on error
    } else {
      // Guest: update localStorage directly
      try {
        const stored = JSON.parse(localStorage.getItem("maxnovate:bookmarks") ?? "[]") as string[];
        const next = bookmarked
          ? stored.filter((id) => id !== articleId)
          : [...stored, articleId];
        localStorage.setItem("maxnovate:bookmarks", JSON.stringify(next));
      } catch { /* ignore */ }
    }

    setPending(false);
  };

  if (variant === "pill") {
    return (
      <button
        onClick={handleToggle}
        disabled={pending}
        aria-label={bookmarked ? "Remove from reading list" : "Save to reading list"}
        className={cn(
          "inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-mono tracking-widest uppercase border transition-colors disabled:opacity-50",
          bookmarked
            ? "border-foreground text-foreground bg-foreground/5 hover:bg-foreground/10"
            : "border-border text-muted-foreground hover:border-foreground hover:text-foreground",
          className
        )}
      >
        <Bookmark className={cn("h-3.5 w-3.5", bookmarked && "fill-current")} />
        {bookmarked ? "Saved" : "Save"}
      </button>
    );
  }

  return (
    <button
      onClick={handleToggle}
      disabled={pending}
      aria-label={bookmarked ? "Remove from reading list" : "Save to reading list"}
      className={cn(
        "p-1.5 rounded-sm transition-colors disabled:opacity-50",
        bookmarked
          ? "text-foreground hover:text-muted-foreground"
          : "text-muted-foreground hover:text-foreground",
        className
      )}
    >
      <Bookmark className={cn("h-4 w-4", bookmarked && "fill-current")} />
    </button>
  );
}
