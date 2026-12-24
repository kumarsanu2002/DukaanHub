import { Router } from 'express';
import { z } from 'zod';
import { notificationController, pushController } from '../../controllers/notification.controller';
import { asyncHandler } from '../../lib/asyncHandler';
import { requireAuth } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { notificationQuerySchema, pushSubscribeSchema } from '../../validators/delivery.schema';

export const notificationRoutes = Router();
export const pushRoutes = Router();

const notificationParams = z.object({ notificationId: z.string().min(1).max(64) });

// Notifications are always read and changed for the signed-in user only.
notificationRoutes.use(requireAuth);
notificationRoutes.get('/', validate({ query: notificationQuerySchema }), asyncHandler(notificationController.list));
notificationRoutes.get('/unread-count', asyncHandler(notificationController.unreadCount));
notificationRoutes.post('/read-all', asyncHandler(notificationController.markAllRead));
notificationRoutes.post(
  '/:notificationId/read',
  validate({ params: notificationParams }),
  asyncHandler(notificationController.markRead),
);

pushRoutes.get('/public-key', asyncHandler(pushController.publicKey));
pushRoutes.post(
  '/subscriptions',
  requireAuth,
  validate({ body: pushSubscribeSchema }),
  asyncHandler(pushController.subscribe),
);
pushRoutes.delete(
  '/subscriptions',
  requireAuth,
  validate({ body: z.object({ endpoint: z.string().url().max(1000) }) }),
  asyncHandler(pushController.unsubscribe),
);
