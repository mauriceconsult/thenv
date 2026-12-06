import type { Prisma } from "@prisma/client";

export const platformArticleSelect = {
  id: true,
  title: true,
  description: true,
  imageUrl: true,
  position: true,
  isPublished: true,
  writerId: true,
  mediaFormat: true,
  mediaUrl: true,
  mediaCaption: true,
  galleryUrls: true,
  audioUrl: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.ArticleSelect;
