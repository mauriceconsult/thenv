import { db } from "@/lib/db";

export async function getAnalytics(userId: string) {
  const now = new Date();
  const twelveMonthsAgo = new Date(now.getFullYear(), now.getMonth() - 11, 1);

  // ── 1. Parallel queries ────────────────────────────────────────────────────
  const [
    writers,
    totalArticles,
    publishedArticles,
    aiImageCount,
    aiTextCount,
    formatCounts,
    articles,
    totalViewsAgg,
  ] = await Promise.all([
    db.writer.findMany({
      where: { userId },
      select: {
        id: true,
        title: true,
        isPublished: true,
        category: { select: { name: true } },
      },
    }),

    db.article.count({
      where: { writer: { userId } },
    }),

    db.article.count({
      where: {
        writer: { userId },
        isPublished: true,
      },
    }),

    db.article.count({
      where: {
        writer: { userId },
        aiImageGenId: { not: null },
      },
    }),

    db.article.count({
      where: {
        writer: { userId },
        aiTextGenId: { not: null },
      },
    }),

    db.article.groupBy({
      by: ["mediaFormat"],
      where: { writer: { userId } },
      _count: { _all: true },
    }),

    // 🔥 ONLY last 12 months needed for charts
    db.article.findMany({
      where: {
        writer: { userId },
        OR: [
          { updatedAt: { gte: twelveMonthsAgo } },
          { isPublished: true }, // still needed for writer stats
        ],
      },
      select: {
        writerId: true,
        isPublished: true,
        updatedAt: true,
        viewCount: true,
      },
    }),

    db.article.aggregate({
      where: { writer: { userId } },
      _sum: { viewCount: true },
    }),
  ]);

  // ── 2. Basic summaries ─────────────────────────────────────────────────────
  const totalWriters = writers.length;
  const publishedWriters = writers.filter((w) => w.isPublished).length;
  const totalViews = totalViewsAgg._sum.viewCount ?? 0;

  // ── 3. Format breakdown ────────────────────────────────────────────────────
  const formatBreakdown = {
    Text: 0,
    Video: 0,
    Audio: 0,
    Gallery: 0,
    Other: 0,
  };

  for (const row of formatCounts) {
    const fmt = row.mediaFormat ?? "Text";
    const count = row._count._all;

    if (fmt in formatBreakdown) {
      formatBreakdown[fmt as keyof typeof formatBreakdown] = count;
    } else {
      formatBreakdown.Other += count;
    }
  }

  // ── 4. Month buckets (O(1) map) ────────────────────────────────────────────
  const monthMap = new Map<string, number>();

  const months = Array.from({ length: 12 }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth() - (11 - i), 1);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    monthMap.set(key, 0);

    return {
      key,
      name: d.toLocaleDateString("en-GB", {
        month: "short",
        year: "2-digit",
      }),
    };
  });

  // ── 5. Writer aggregation (single pass) ────────────────────────────────────
  const writerMap = new Map<
    string,
    { name: string; total: number; published: number; views: number }
  >();

  for (const w of writers) {
    writerMap.set(w.id, {
      name: w.title.length > 28 ? w.title.slice(0, 26) + "…" : w.title,
      total: 0,
      published: 0,
      views: 0,
    });
  }

  for (const a of articles) {
    // Writer stats
    const entry = writerMap.get(a.writerId);
    if (entry) {
      entry.total++;
      if (a.isPublished) entry.published++;
      entry.views += a.viewCount ?? 0;
    }

    // Monthly stats
    if (a.isPublished && a.updatedAt >= twelveMonthsAgo) {
      const key = `${a.updatedAt.getFullYear()}-${String(
        a.updatedAt.getMonth() + 1,
      ).padStart(2, "0")}`;

      if (monthMap.has(key)) {
        monthMap.set(key, monthMap.get(key)! + 1);
      }
    }
  }

  const publishedByMonth = months.map((m) => ({
    name: m.name,
    total: monthMap.get(m.key) ?? 0,
  }));

  const articlesByWriter = Array.from(writerMap.values())
    .sort((a, b) => b.total - a.total)
    .slice(0, 8);

  // ── 6. Category breakdown ──────────────────────────────────────────────────
  const categoryMap = new Map<string, number>();

  for (const w of writers) {
    const name = w.category?.name ?? "Uncategorised";
    categoryMap.set(name, (categoryMap.get(name) ?? 0) + 1);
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
    formatBreakdown,
    aiImageCount,
    aiTextCount,
    publishedByMonth,
    articlesByWriter,
    categoryBreakdown,
  };
}
