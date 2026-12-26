import { Router } from 'express';
import { z } from 'zod';
import { adminController } from '../../controllers/admin.controller';
import { subscriptionController } from '../../controllers/subscription.controller';
import { analyticsController } from '../../controllers/analytics.controller';
import { analyticsQuerySchema } from '../../validators/analytics.schema';
import { marketplaceCategoryController } from '../../controllers/category.controller';
import { asyncHandler } from '../../lib/asyncHandler';
import { requireAuth } from '../../middleware/auth';
import { requireAdmin } from '../../middleware/rbac';
import { validate } from '../../middleware/validate';
import {
  createMarketplaceCategorySchema,
  updateMarketplaceCategorySchema,
} from '../../validators/category.schema';
import { updateShopStatusSchema } from '../../validators/shop.schema';
import {
  adminShopFlagsSchema,
  rejectSubscriptionSchema,
  subscriptionListQuerySchema,
} from '../../validators/subscription.schema';

export const adminRoutes = Router();

adminRoutes.use(requireAuth, requireAdmin);

adminRoutes.get('/dashboard', asyncHandler(adminController.dashboard));
adminRoutes.get('/analytics/overview', validate({ query: analyticsQuerySchema }), asyncHandler(analyticsController.adminOverview));

adminRoutes.get(
  '/users',
  validate({
    query: z.object({
      page: z.string().optional(),
      perPage: z.string().optional(),
      search: z.string().trim().max(120).optional(),
    }),
  }),
  asyncHandler(adminController.users),
);
adminRoutes.patch(
  '/users/:userId/status',
  validate({
    params: z.object({ userId: z.string().min(1).max(64) }),
    body: z.object({ isActive: z.boolean() }),
  }),
  asyncHandler(adminController.setUserActive),
);

adminRoutes.get(
  '/shops',
  validate({
    query: z.object({
      page: z.string().optional(),
      perPage: z.string().optional(),
      search: z.string().trim().max(120).optional(),
      status: z.enum(['PENDING', 'APPROVED', 'REJECTED', 'SUSPENDED']).optional(),
    }),
  }),
  asyncHandler(adminController.shops),
);
adminRoutes.patch(
  '/shops/:shopId/status',
  validate({
    params: z.object({ shopId: z.string().min(1).max(64) }),
    body: updateShopStatusSchema,
  }),
  asyncHandler(adminController.setShopStatus),
);

const shopIdParam = z.object({ shopId: z.string().min(1).max(64) });
adminRoutes.get('/shops/:shopId', validate({ params: shopIdParam }), asyncHandler(subscriptionController.adminShopDetail));
adminRoutes.patch(
  '/shops/:shopId',
  validate({ params: shopIdParam, body: adminShopFlagsSchema }),
  asyncHandler(subscriptionController.adminShopFlags),
);

// Manual subscription payments: list, approve and reject.
const paymentIdParam = z.object({ paymentId: z.string().min(1).max(64) });
adminRoutes.get(
  '/subscriptions',
  validate({ query: subscriptionListQuerySchema }),
  asyncHandler(subscriptionController.adminList),
);
adminRoutes.post(
  '/subscriptions/:paymentId/approve',
  validate({ params: paymentIdParam }),
  asyncHandler(subscriptionController.adminApprove),
);
adminRoutes.post(
  '/subscriptions/:paymentId/reject',
  validate({ params: paymentIdParam, body: rejectSubscriptionSchema }),
  asyncHandler(subscriptionController.adminReject),
);

adminRoutes.get('/categories', asyncHandler(marketplaceCategoryController.listAdmin));
adminRoutes.post(
  '/categories',
  validate({ body: createMarketplaceCategorySchema }),
  asyncHandler(marketplaceCategoryController.create),
);
adminRoutes.patch(
  '/categories/:categoryId',
  validate({
    params: z.object({ categoryId: z.string().min(1).max(64) }),
    body: updateMarketplaceCategorySchema,
  }),
  asyncHandler(marketplaceCategoryController.update),
);
