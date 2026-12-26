import { z } from 'zod';
import { imageUrlSchema } from './shop.schema';

// Storefront themes are validated JSON. Owners pick from ready-made options;
// they cannot send HTML, CSS or script.
export const storefrontThemeSchema = z.object({
  accent: z.enum(['teal', 'indigo', 'rose', 'amber', 'emerald', 'slate']).default('teal'),
  font: z.enum(['sans', 'serif', 'rounded']).default('sans'),
  layout: z.enum(['grid', 'showcase']).default('grid'),
  hero: z
    .object({
      heading: z.string().trim().max(80).nullable().default(null),
      subheading: z.string().trim().max(160).nullable().default(null),
      imageUrl: imageUrlSchema.nullable().default(null),
      style: z.enum(['gradient', 'image', 'plain']).default('gradient'),
    })
    .default({}),
  announcement: z.string().trim().max(120).nullable().default(null),
  showFeatured: z.boolean().default(true),
  showCategories: z.boolean().default(true),
  showAbout: z.boolean().default(true),
  productColumns: z.union([z.literal(2), z.literal(3), z.literal(4)]).default(3),
});

export const discoveryQuerySchema = z
  .object({
    q: z.string().trim().max(120).optional(),
    category: z.string().trim().max(80).optional(),
    city: z.string().trim().max(80).optional(),
    featured: z.enum(['true', 'false']).optional(),
    sort: z.enum(['recommended', 'rating', 'newest']).default('recommended'),
    lat: z.coerce.number().min(-90).max(90).optional(),
    lng: z.coerce.number().min(-180).max(180).optional(),
    radiusKm: z.coerce.number().min(0.5).max(50).default(5),
    page: z.coerce.number().int().min(1).default(1),
    perPage: z.coerce.number().int().min(1).max(48).default(12),
  })
  .refine((value) => (value.lat === undefined) === (value.lng === undefined), {
    message: 'Send both lat and lng for a nearby search',
    path: ['lat'],
  });

export const storefrontQuerySchema = z.object({
  q: z.string().trim().max(120).optional(),
  category: z.string().trim().max(80).optional(),
  page: z.coerce.number().int().min(1).default(1),
  perPage: z.coerce.number().int().min(1).max(48).default(12),
});

export type StorefrontThemeInput = z.infer<typeof storefrontThemeSchema>;
export type DiscoveryQuery = z.infer<typeof discoveryQuerySchema>;
export type StorefrontQuery = z.infer<typeof storefrontQuerySchema>;
