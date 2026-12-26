import { Router } from 'express';
import { shopController } from '../../controllers/shop.controller';
import { asyncHandler } from '../../lib/asyncHandler';
import { requireAuth } from '../../middleware/auth';
import { requireShopOwner } from '../../middleware/rbac';
import { validate } from '../../middleware/validate';
import { createShopSchema } from '../../validators/shop.schema';

export const shopRoutes = Router();

// Shop registration. The new shop always starts in PENDING state and the owner
// comes from the session, never from the body.
shopRoutes.post(
  '/',
  requireAuth,
  requireShopOwner,
  validate({ body: createShopSchema }),
  asyncHandler(shopController.create),
);
