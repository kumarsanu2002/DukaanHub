import { Router } from 'express';
import { z } from 'zod';
import { orderController } from '../../controllers/order.controller';
import { asyncHandler } from '../../lib/asyncHandler';
import { requireAuth } from '../../middleware/auth';
import { requireCustomer } from '../../middleware/rbac';
import { imageUpload } from '../../middleware/upload';
import { validate } from '../../middleware/validate';
import {
  cancelOrderSchema,
  checkoutSchema,
  checkoutSummaryQuerySchema,
  orderListQuerySchema,
  paymentProofSchema,
} from '../../validators/order.schema';

export const orderRoutes = Router();

const orderParams = z.object({ orderId: z.string().min(1).max(64) });

// Customers create and read their own orders. The customer ID always comes
// from the session, so one customer can never read another customer's order.
orderRoutes.use(requireAuth, requireCustomer);

orderRoutes.get('/checkout-summary', validate({ query: checkoutSummaryQuerySchema }), asyncHandler(orderController.checkoutSummary));
orderRoutes.post('/', validate({ body: checkoutSchema }), asyncHandler(orderController.create));
orderRoutes.get('/', validate({ query: orderListQuerySchema }), asyncHandler(orderController.listMine));
orderRoutes.get('/:orderId', validate({ params: orderParams }), asyncHandler(orderController.getMine));
orderRoutes.post(
  '/:orderId/cancel',
  validate({ params: orderParams, body: cancelOrderSchema }),
  asyncHandler(orderController.cancelMine),
);
orderRoutes.post(
  '/:orderId/payment-proof',
  validate({ params: orderParams }),
  imageUpload.single('proof'),
  validate({ body: paymentProofSchema }),
  asyncHandler(orderController.submitPaymentProof),
);
