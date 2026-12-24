import { Router } from 'express';
import { seoController } from '../controllers/seo.controller';
import { asyncHandler } from '../lib/asyncHandler';

// Root-level crawlable pages served next to the SPA. Nginx and the Vite proxy
// send /store/*, /sitemap.xml and /robots.txt here.
export const seoRoutes = Router();

seoRoutes.get('/store/:slug/product/:productSlug', asyncHandler(seoController.product));
seoRoutes.get('/store/:slug', asyncHandler(seoController.storefront));
seoRoutes.get('/sitemap.xml', asyncHandler(seoController.sitemap));
seoRoutes.get('/robots.txt', asyncHandler(seoController.robots));
