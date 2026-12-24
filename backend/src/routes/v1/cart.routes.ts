import { Router } from 'express';
import { z } from 'zod';
import { cartController } from '../../controllers/cart.controller';
import { asyncHandler } from '../../lib/asyncHandler';
import { requireAuth } from '../../middleware/auth';
import { requireCustomer } from '../../middleware/rbac';
import { validate } from '../../middleware/validate';
import { addCartItemSchema, updateCartItemSchema } from '../../validators/order.schema';

export const cartRoutes = Router();

// A cart belongs to the signed-in user. No cart or shop ID is accepted.
cartRoutes.use(requireAuth, requireCustomer);

cartRoutes.get('/', asyncHandler(cartController.get));
cartRoutes.post('/items', validate({ body: addCartItemSchema }), asyncHandler(cartController.addItem));
cartRoutes.patch(
  '/items/:itemId',
  validate({
    params: z.object({ itemId: z.string().min(1).max(64) }),
    body: updateCartItemSchema,
  }),
  asyncHandler(cartController.updateItem),
);
cartRoutes.delete(
  '/items/:itemId',
  validate({ params: z.object({ itemId: z.string().min(1).max(64) }) }),
  asyncHandler(cartController.removeItem),
);
cartRoutes.delete('/', asyncHandler(cartController.clear));
