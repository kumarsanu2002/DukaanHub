import { Router, type Request } from 'express';
import { z } from 'zod';
import { sendCreated, sendOk } from '../../lib/http';
import { asyncHandler } from '../../lib/asyncHandler';
import { AppError } from '../../lib/errors';
import { requireAuth } from '../../middleware/auth';
import { publicCache } from '../../middleware/cache';
import { requireCustomer } from '../../middleware/rbac';
import { validate } from '../../middleware/validate';
import { reviewService } from '../../services/review.service';

export const reviewRoutes = Router();

const slugParams = z.object({ slug: z.string().trim().min(1).max(120) });

// Public reviews for a visible shop.
reviewRoutes.get(
  '/shop/:slug',
  publicCache(30),
  validate({ params: slugParams }),
  asyncHandler(async (req, res) => sendOk(res, await reviewService.listForShop(req.params.slug as string))),
);

const createReviewSchema = z.object({
  orderId: z.string().min(1).max(64),
  rating: z.number().int().min(1, 'Choose a rating from 1 to 5 stars').max(5, 'Choose a rating from 1 to 5 stars'),
  comment: z.string().trim().max(1000).optional().nullable(),
});

reviewRoutes.post(
  '/',
  requireAuth,
  requireCustomer,
  validate({ body: createReviewSchema }),
  asyncHandler(async (req, res) => {
    if (!req.auth) throw AppError.unauthorized();
    sendCreated(res, await reviewService.create(req.auth.userId, req.body));
  }),
);
