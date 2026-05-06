// actions/increment-article-view.ts
// Called once per article page load (server-side).
// Increments the running viewCount and inserts a granular ArticleView row.
// Silently swallows errors — a failed view ping must never break article rendering.

"use server";

import { db } from "@/lib/db";

export async function incrementArticleView(articleId: string): Promise<void> {
  try {
    await db.$transaction([
      // Running total — used for quick display in analytics
      db.article.update({
        where: { id: articleId },
        data:  { viewCount: { increment: 1 } },
      }),
      // Granular log — used for "views in last N days" queries
      db.articleView.create({
        data: { articleId },
      }),
    ]);
  } catch (error) {
    // Non-fatal — log but do not throw
    console.error("[incrementArticleView] failed:", error);
  }
}
