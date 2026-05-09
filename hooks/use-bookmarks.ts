// hooks/use-bookmarks.ts
// Unified bookmark hook:
// - Guests: localStorage only
// - Signed-in users: DB via server action, with localStorage as optimistic cache
// - On sign-in: automatically migrates guest bookmarks to DB

"use client";

import { useState, useEffect, useCallback } from "react";
import { useAuth } from "@clerk/nextjs";
import { toggleBookmark, migrateGuestBookmarks } from "@/actions/bookmarks";

const LS_KEY = "maxnovate:bookmarks";

function getLocalBookmarks(): string[] {
  if (typeof window === "undefined") return [];
  try {
    return JSON.parse(localStorage.getItem(LS_KEY) ?? "[]");
  } catch {
    return [];
  }
}

function setLocalBookmarks(ids: string[]) {
  localStorage.setItem(LS_KEY, JSON.stringify(ids));
}

// ─── Hook ─────────────────────────────────────────────────────────────────────

export function useBookmarks(serverBookmarkIds: string[] = []) {
  const { userId } = useAuth();
  const [bookmarks, setBookmarks] = useState<string[]>([]);
  const [pending, setPending] = useState<string | null>(null);

  // ── Initialise ──────────────────────────────────────────────────────────────
  useEffect(() => {
    if (userId) {
      // Signed-in: use server-provided IDs as source of truth
      setBookmarks(serverBookmarkIds);

      // Migrate any guest bookmarks accumulated before sign-in
      const guestIds = getLocalBookmarks();
      if (guestIds.length) {
        migrateGuestBookmarks(guestIds).then(() => {
          // Clear local storage after migration
          setLocalBookmarks([]);
        });
      }
    } else {
      // Guest: use localStorage
      setBookmarks(getLocalBookmarks());
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);

  // ── Toggle ──────────────────────────────────────────────────────────────────
  const toggle = useCallback(async (articleId: string) => {
    if (pending) return; // debounce rapid clicks
    setPending(articleId);

    const isCurrentlyBookmarked = bookmarks.includes(articleId);

    // Optimistic update
    const next = isCurrentlyBookmarked
      ? bookmarks.filter((id) => id !== articleId)
      : [...bookmarks, articleId];
    setBookmarks(next);

    if (userId) {
      // Persist to DB
      const result = await toggleBookmark(articleId);
      // If server disagrees, revert
      if (result.error) {
        setBookmarks(bookmarks);
      }
    } else {
      // Persist to localStorage
      setLocalBookmarks(next);
    }

    setPending(null);
  }, [bookmarks, pending, userId]);

  const isBookmarked = useCallback(
    (articleId: string) => bookmarks.includes(articleId),
    [bookmarks]
  );

  return { bookmarks, toggle, isBookmarked, pending };
}
