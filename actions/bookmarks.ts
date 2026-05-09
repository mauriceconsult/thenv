// actions/bookmarks.ts
// Handles DB bookmarks for signed-in users.
// Guest bookmarks are managed client-side via the useBookmarks hook (localStorage).

"use server";

import { db } from "@/lib/db";
import { auth } from "@clerk/nextjs/server";
import { revalidatePath } from "next/cache";

// ─── Toggle bookmark ──────────────────────────────────────────────────────────

export async function toggleBookmark(articleId: string): Promise<{
  bookmarked: boolean;
  error?: string;
}> {
  const { userId } = await auth();

  if (!userId) {
    return { bookmarked: false, error: "Not signed in" };
  }

  try {
    const existing = await db.bookmark.findUnique({
      where: { userId_articleId: { userId, articleId } },
    });

    if (existing) {
      await db.bookmark.delete({
        where: { userId_articleId: { userId, articleId } },
      });
      revalidatePath("/reading-list");
      return { bookmarked: false };
    } else {
      await db.bookmark.create({
        data: { userId, articleId },
      });
      revalidatePath("/reading-list");
      return { bookmarked: true };
    }
  } catch (error) {
    console.error("[toggleBookmark]", error);
    return { bookmarked: false, error: "Something went wrong" };
  }
}

// ─── Get all bookmarks for a user ─────────────────────────────────────────────

export async function getUserBookmarks(userId: string) {
  return db.bookmark.findMany({
    where: { userId },
    include: {
      article: {
        include: {
          writer: {
            select: { id: true, title: true },
          },
        },
      },
    },
    orderBy: { createdAt: "desc" },
  });
}

// ─── Migrate guest bookmarks after sign-in ────────────────────────────────────
// Call this once after a user signs in, passing their localStorage articleIds.

export async function migrateGuestBookmarks(articleIds: string[]): Promise<void> {
  const { userId } = await auth();
  if (!userId || !articleIds.length) return;

  try {
    // Validate that all articleIds actually exist
    const validArticles = await db.article.findMany({
      where: { id: { in: articleIds }, isPublished: true },
      select: { id: true },
    });

    const validIds = validArticles.map((a) => a.id);

    // Upsert each — skip duplicates silently
    await Promise.all(
      validIds.map((articleId) =>
        db.bookmark.upsert({
          where: { userId_articleId: { userId, articleId } },
          create: { userId, articleId },
          update: {},
        })
      )
    );

    revalidatePath("/reading-list");
  } catch (error) {
    console.error("[migrateGuestBookmarks]", error);
  }
}
