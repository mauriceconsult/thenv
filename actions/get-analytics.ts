// actions/get-analytics.ts

import { db } from "@/lib/db";

export interface AnalyticsData {
  totalWriters:          number;
  publishedWriters:      number;
  totalArticles:         number;
  publishedArticles:     number;

  // Readership
  totalViews:            number;
  viewsLast30Days:       number;
  viewsLast7Days:        number;
  topArticles:           { title: string; viewCount: number }[];

  formatBreakdown: {
    Text:    number;
    Video:   number;
    Audio:   number;
    Gallery: number;
    Other:   number;
  };

  aiImageCount: number;
  aiTextCount:  number;

  publishedByMonth:  { name: string; total: number }[];
  viewsByMonth:      { name: string; total: number }[];
  articlesByWriter:  { name: string; total: number; published: number }[];
  categoryBreakdown: { name: string; total: number }[];
}

export async function getAnalytics(userId: string): Promise<AnalyticsData> {
  // ── 1. Writers + articles owned by this user ───────────────────────────────
  const writers = await db.writer.findMany({
    where: { userId },
    include: {
      articles: {
        include: { views: true },
      },
      category: true,
    },
  });

  const allArticles = writers.flatMap((w) => w.articles);
  const allViews    = allArticles.flatMap((a) => a.views);

  // ── 2. Summary counts ──────────────────────────────────────────────────────
  const totalWriters      = writers.length;
  const publishedWriters  = writers.filter((w) => w.isPublished).length;
  const totalArticles     = allArticles.length;
  const publishedArticles = allArticles.filter((a) => a.isPublished).length;

  // ── 3. Readership ──────────────────────────────────────────────────────────
  const totalViews   = allViews.length;

  const now           = new Date();
  const ago7          = new Date(now.getTime() - 7  * 24 * 60 * 60 * 1000);
  const ago30         = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);

  const viewsLast7Days  = allViews.filter((v) => v.viewedAt >= ago7).length;
  const viewsLast30Days = allViews.filter((v) => v.viewedAt >= ago30).length;

  // Top 5 most-read published articles
  const topArticles = allArticles
    .filter((a) => a.isPublished)
    .map((a) => ({ title: a.title, viewCount: a.viewCount }))
    .sort((a, b) => b.viewCount - a.viewCount)
    .slice(0, 5);

  // ── 4. Media format breakdown ──────────────────────────────────────────────
  const formatBreakdown = { Text: 0, Video: 0, Audio: 0, Gallery: 0, Other: 0 };
  for (const article of allArticles) {
    const fmt = article.mediaFormat ?? "Text";
    if (fmt in formatBreakdown) {
      formatBreakdown[fmt as keyof typeof formatBreakdown]++;
    } else {
      formatBreakdown.Other++;
    }
  }

  // ── 5. AI usage ────────────────────────────────────────────────────────────
  const aiImageCount = allArticles.filter((a) => !!a.aiImageGenId).length;
  const aiTextCount  = allArticles.filter((a) => !!a.aiTextGenId).length;

  // ── 6. Published articles + views by month (last 12) ──────────────────────
  const months = Array.from({ length: 12 }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth() - (11 - i), 1);
    return {
      key:   `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`,
      name:  d.toLocaleDateString("en-GB", { month: "short", year: "2-digit" }),
      total: 0,
      views: 0,
    };
  });

  const twelveMonthsAgo = new Date(now.getFullYear(), now.getMonth() - 11, 1);

  for (const article of allArticles) {
    if (!article.isPublished || article.updatedAt < twelveMonthsAgo) continue;
    const key = `${article.updatedAt.getFullYear()}-${String(article.updatedAt.getMonth() + 1).padStart(2, "0")}`;
    const bucket = months.find((m) => m.key === key);
    if (bucket) bucket.total++;
  }

  for (const view of allViews) {
    if (view.viewedAt < twelveMonthsAgo) continue;
    const key = `${view.viewedAt.getFullYear()}-${String(view.viewedAt.getMonth() + 1).padStart(2, "0")}`;
    const bucket = months.find((m) => m.key === key);
    if (bucket) bucket.views++;
  }

  const publishedByMonth = months.map(({ name, total }) => ({ name, total }));
  const viewsByMonth     = months.map(({ name, views }) => ({ name, total: views }));

  // ── 7. Articles per writer ─────────────────────────────────────────────────
  const articlesByWriter = writers
    .map((w) => ({
      name:      w.title.length > 28 ? w.title.slice(0, 26) + "…" : w.title,
      total:     w.articles.length,
      published: w.articles.filter((a) => a.isPublished).length,
    }))
    .sort((a, b) => b.total - a.total)
    .slice(0, 8);

  // ── 8. Category distribution ───────────────────────────────────────────────
  const categoryMap = new Map<string, number>();
  for (const writer of writers) {
    const catName = writer.category?.name ?? "Uncategorised";
    categoryMap.set(catName, (categoryMap.get(catName) ?? 0) + 1);
  }
  const categoryBreakdown = Array.from(categoryMap.entries())
    .map(([name, total]) => ({ name, total }))
    .sort((a, b) => b.total - a.total);

  return {
    totalWriters,
    publishedWriters,
    totalArticles,
    publishedArticles,
    totalViews,
    viewsLast7Days,
    viewsLast30Days,
    topArticles,
    formatBreakdown,
    aiImageCount,
    aiTextCount,
    publishedByMonth,
    viewsByMonth,
    articlesByWriter,
    categoryBreakdown,
  };
}