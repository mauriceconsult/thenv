import { db } from "@/lib/db";
import type { Prisma } from "@prisma/client";

export function publishWriter(writerId: string) {
  return db.writer.update({
    where: { id: writerId },
    data: { isPublished: true },
  });
}

export function unpublishWriter(writerId: string) {
  return db.writer.update({
    where: { id: writerId },
    data: { isPublished: false },
  });
}

export function publishArticle(
  writerId: string,
  articleId: string,
  options: { select?: Prisma.ArticleSelect } = {},
) {
  return db.article.update({
    where: { id: articleId, writerId },
    data: { isPublished: true },
    ...options,
  });
}

async function unpublishWriterIfNoPublishedArticles(
  transaction: Prisma.TransactionClient,
  writerId: string,
) {
  const publishedCount = await transaction.article.count({
    where: { writerId, isPublished: true },
  });
  if (publishedCount === 0) {
    await transaction.writer.update({
      where: { id: writerId },
      data: { isPublished: false },
    });
  }
}

export function unpublishArticle(
  writerId: string,
  articleId: string,
  options: { select?: Prisma.ArticleSelect } = {},
) {
  return db.$transaction(async (transaction) => {
    const article = await transaction.article.update({
      where: { id: articleId, writerId },
      data: { isPublished: false },
      ...options,
    });
    await unpublishWriterIfNoPublishedArticles(transaction, writerId);
    return article;
  });
}

export function deleteArticle(writerId: string, articleId: string) {
  return db.$transaction(async (transaction) => {
    const article = await transaction.article.delete({
      where: { id: articleId, writerId },
    });
    await unpublishWriterIfNoPublishedArticles(transaction, writerId);
    return article;
  });
}
