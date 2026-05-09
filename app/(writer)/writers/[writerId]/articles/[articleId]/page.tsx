// app/(dashboard)/(routes)/writers/[writerId]/articles/[articleId]/page.tsx

import { getArticle } from "@/actions/get-article";
import { incrementArticleView } from "@/actions/increment-article-view";
import { redirect } from "next/navigation";
import Image from "next/image";
import { auth } from "@clerk/nextjs/server";
import { db } from "@/lib/db";
import { BookmarkButton } from "@/components/bookmark-button";

// ─── HTML sanitisation ────────────────────────────────────────────────────────

function stripHtml(html: string): string {
  return html.replace(/<[^>]*>/g, "").replace(/&nbsp;/g, " ").trim();
}

// ─── Page ─────────────────────────────────────────────────────────────────────

const ArticleIdPage = async ({
  params,
}: {
  params: Promise<{ writerId: string; articleId: string }>;
}) => {
  const { writerId, articleId } = await params;

  const { userId } = await auth();

  const { article, writer } = await getArticle({
    userId,
    articleId,
    writerId,
  });

  if (!article || !writer) {
    return redirect("/");
  }

  await incrementArticleView(articleId);

  // ── Check if signed-in user has bookmarked this article ───────────────────
  // Guests get initialState=false — BookmarkButton handles localStorage itself.
  const isBookmarked = userId
    ? !!(await db.bookmark.findUnique({
        where: { userId_articleId: { userId, articleId } },
      }))
    : false;

  const standfirst = article.description ? stripHtml(article.description) : null;

  return (
    <article className="flex flex-col max-w-3xl mx-auto pb-24 px-4 md:px-8">

      {/* ── Beat breadcrumb ── */}
      <div className="pt-8 pb-3">
        <p className="font-mono text-[9px] tracking-widest uppercase text-muted-foreground">
          {writer.title}
        </p>
      </div>

      {/* ── Headline + bookmark ── */}
      <div className="flex items-start justify-between gap-4 mb-4">
        <h1 className="font-serif text-3xl md:text-4xl font-black text-foreground leading-tight">
          {article.title}
        </h1>
        <div className="flex-shrink-0 pt-1">
          <BookmarkButton
            articleId={articleId}
            initialState={isBookmarked}
            variant="pill"
          />
        </div>
      </div>

      {/* ── Standfirst ── */}
      {standfirst && (
        <p className="font-serif text-lg italic text-muted-foreground leading-relaxed mb-6 border-l-2 border-foreground pl-4">
          {standfirst}
        </p>
      )}

      {/* ── Separator ── */}
      <div className="border-t-2 border-foreground mb-8" />

      {/* ── Cover image ── */}
      {article.imageUrl && (
        <div className="relative aspect-video w-full mb-8 overflow-hidden">
          <Image
            src={article.imageUrl}
            alt={article.title ?? "Article cover image"}
            fill
            className="object-cover"
            sizes="(max-width: 768px) 100vw, 768px"
            priority
          />
        </div>
      )}

      {/* ── Body copy ── */}
      {article.description && (
        <div
          className="prose prose-lg prose-serif max-w-none
            prose-headings:font-serif prose-headings:font-bold
            prose-p:leading-relaxed prose-p:text-foreground
            prose-a:text-foreground prose-a:underline
            prose-blockquote:border-l-2 prose-blockquote:border-foreground
            prose-blockquote:font-serif prose-blockquote:italic"
          dangerouslySetInnerHTML={{ __html: article.description }}
        />
      )}

    </article>
  );
};

export default ArticleIdPage;
