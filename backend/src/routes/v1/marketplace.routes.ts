import { Router } from 'express';
import { marketplaceCategoryController } from '../../controllers/category.controller';
import { discoveryController } from '../../controllers/discovery.controller';
import { asyncHandler } from '../../lib/asyncHandler';
import { publicCache } from '../../middleware/cache';
import { validate } from '../../middleware/validate';
import { discoveryQuerySchema, storefrontQuerySchema } from '../../validators/storefront.schema';
import { z } from 'zod';

export const marketplaceRoutes = Router();

// Public taxonomy and discovery. Only approved shops are returned.
marketplaceRoutes.get('/categories', publicCache(60), asyncHandler(marketplaceCategoryController.listPublic));
marketplaceRoutes.get('/cities', publicCache(60), asyncHandler(discoveryController.listCities));
marketplaceRoutes.get(
  '/shops',
  publicCache(30),
  validate({ query: discoveryQuerySchema }),
  asyncHandler(discoveryController.listShops),
);
marketplaceRoutes.get(
  '/shops/:slug',
  publicCache(30),
  validate({
    params: z.object({ slug: z.string().trim().min(1).max(120) }),
    query: storefrontQuerySchema,
  }),
  asyncHandler(discoveryController.storefront),
);
marketplaceRoutes.get(
  '/shops/:slug/products/:productSlug',
  publicCache(30),
  validate({
    params: z.object({
      slug: z.string().trim().min(1).max(120),
      productSlug: z.string().trim().min(1).max(160),
    }),
  }),
  asyncHandler(discoveryController.product),
);
