import * as z from "zod";

export const writerCreateSchema = z
  .object({
    title: z.string(),
  })
  .strict();

export const writerUpdateSchema = z
  .object({
    title: z.string().optional(),
    description: z.string().nullable().optional(),
    imageUrl: z.string().nullable().optional(),
    categoryId: z.string().nullable().optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0);

export const articleCreateSchema = z
  .object({
    title: z.string(),
    description: z.string().nullable().optional(),
    imageUrl: z.string().nullable().optional(),
    mediaFormat: z.string().nullable().optional(),
    mediaUrl: z.string().nullable().optional(),
    mediaCaption: z.string().nullable().optional(),
    galleryUrls: z.array(z.string()).optional(),
    audioUrl: z.string().nullable().optional(),
  })
  .strict();

export const articleUpdateSchema = z
  .object({
    title: z.string(),
    description: z.string().nullable(),
    imageUrl: z.string().nullable(),
    mediaFormat: z.string().nullable(),
    mediaUrl: z.string().nullable(),
    mediaCaption: z.string().nullable(),
    galleryUrls: z.array(z.string()),
    audioUrl: z.string().nullable(),
  })
  .partial()
  .strict()
  .refine((value) => Object.keys(value).length > 0);

export const reorderSchema = z
  .object({
    list: z.array(
      z
        .object({
          id: z.string(),
          position: z.number().int(),
        })
        .strict(),
    ),
  })
  .strict()
  .refine(({ list }) => new Set(list.map(({ id }) => id)).size === list.length);
