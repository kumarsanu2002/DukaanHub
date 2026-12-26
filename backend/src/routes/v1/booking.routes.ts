import { Router } from 'express';
import { z } from 'zod';
import { clinicController } from '../../controllers/clinic.controller';
import { asyncHandler } from '../../lib/asyncHandler';
import { requireAuth } from '../../middleware/auth';
import { requireCustomer } from '../../middleware/rbac';
import { imageUpload } from '../../middleware/upload';
import { validate } from '../../middleware/validate';
import {
  bookingListQuerySchema,
  bookingPaymentProofSchema,
  cancelBookingSchema,
  createBookingSchema,
} from '../../validators/clinic.schema';

export const bookingRoutes = Router();

const bookingParams = z.object({ bookingId: z.string().min(1).max(64) });

// Customers create and read their own bookings. The customer ID always comes
// from the session, so one customer can never read another customer's booking.
bookingRoutes.use(requireAuth, requireCustomer);

bookingRoutes.get('/', validate({ query: bookingListQuerySchema }), asyncHandler(clinicController.listMine));
bookingRoutes.post('/', validate({ body: createBookingSchema }), asyncHandler(clinicController.createBooking));
bookingRoutes.get(
  '/:bookingId',
  validate({ params: bookingParams }),
  asyncHandler(clinicController.getMineBooking),
);
bookingRoutes.post(
  '/:bookingId/cancel',
  validate({ params: bookingParams, body: cancelBookingSchema }),
  asyncHandler(clinicController.cancelMine),
);
// Salon booking UPI proof: payment screenshot plus an optional UPI reference.
bookingRoutes.post(
  '/:bookingId/payment-proof',
  validate({ params: bookingParams }),
  imageUpload.single('proof'),
  validate({ body: bookingPaymentProofSchema }),
  asyncHandler(clinicController.submitBookingPaymentProof),
);
