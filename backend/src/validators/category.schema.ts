import { z } from 'zod';

export const createProductCategorySchema = z.object({
  name: z.string().trim().min(2, 'Enter a category name').max(60),
  sortOrder: z.number().int().min(0).max(999).default(0),
});

export const updateProductCategorySchema = z
  .object({
    name: z.string().trim().min(2).max(60).optional(),
    sortOrder: z.number().int().min(0).max(999).optional(),
    isActive: z.boolean().optional(),
  })
  .refine((value) => Object.keys(value).length > 0, { message: 'Send at least one field to update' });

export const createMarketplaceCategorySchema = z.object({
  name: z.string().trim().min(2).max(80),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Use lowercase letters, numbers and hyphens')
    .optional(),
  icon: z.string().trim().max(60).optional().nullable(),
  description: z.string().trim().max(300).optional().nullable(),
  sortOrder: z.number().int().min(0).max(999).default(0),
  isActive: z.boolean().default(true),
});

export const updateMarketplaceCategorySchema = createMarketplaceCategorySchema
  .partial()
  .refine((value) => Object.keys(value).length > 0, { message: 'Send at least one field to update' });

export type CreateProductCategoryInput = z.infer<typeof createProductCategorySchema>;
export type UpdateProductCategoryInput = z.infer<typeof updateProductCategorySchema>;
export type CreateMarketplaceCategoryInput = z.infer<typeof createMarketplaceCategorySchema>;
export type UpdateMarketplaceCategoryInput = z.infer<typeof updateMarketplaceCategorySchema>;
