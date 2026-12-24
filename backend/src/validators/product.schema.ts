import { z } from 'zod';
import { imageUrlSchema } from './shop.schema';

const variantSchema = z.object({
  name: z.string().trim().min(1, 'Variant name is required').max(40),
  value: z.string().trim().min(1, 'Variant value is required').max(40),
  price: z.number().min(0).max(10_000_000).optional().nullable(),
  stockQuantity: z.number().int().min(0).max(1_000_000).default(0),
  sku: z.string().trim().max(64).optional().nullable(),
});

const productFields = {
  name: z.string().trim().min(2, 'Enter a product name').max(140),
  description: z.string().trim().max(4000).optional().nullable(),
  price: z.number().min(0.01, 'Price must be more than zero').max(10_000_000),
  compareAtPrice: z.number().min(0).max(10_000_000).optional().nullable(),
  sku: z.string().trim().max(64).optional().nullable(),
  stockQuantity: z.number().int().min(0).max(1_000_000).default(0),
  trackInventory: z.boolean().default(true),
  taxPercent: z.number().min(0).max(28).default(0),
  categoryId: z.string().min(1).max(64).optional().nullable(),
  isActive: z.boolean().default(true),
  isFeatured: z.boolean().default(false),
  imageUrls: z.array(imageUrlSchema).max(6).default([]),
  variants: z.array(variantSchema).max(20).default([]),
};

export const createProductSchema = z
  .object(productFields)
  .refine((value) => !value.compareAtPrice || value.compareAtPrice > value.price, {
    message: 'Compare-at price must be higher than the selling price',
    path: ['compareAtPrice'],
  });

export const updateProductSchema = z
  .object(productFields)
  .partial()
  .refine((value) => Object.keys(value).length > 0, { message: 'Send at least one field to update' })
  .refine((value) => !value.compareAtPrice || value.price === undefined || value.compareAtPrice > value.price, {
    message: 'Compare-at price must be higher than the selling price',
    path: ['compareAtPrice'],
  });

export const productQuerySchema = z.object({
  page: z.string().optional(),
  perPage: z.string().optional(),
  search: z.string().trim().max(120).optional(),
  status: z.enum(['all', 'active', 'inactive']).optional(),
  categoryId: z.string().max(64).optional(),
});

export type CreateProductInput = z.infer<typeof createProductSchema>;
export type UpdateProductInput = z.infer<typeof updateProductSchema>;
