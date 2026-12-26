import { Router } from 'express';
import { z } from 'zod';
import { clinicController } from '../../controllers/clinic.controller';
import { asyncHandler } from '../../lib/asyncHandler';
import { requireAuth } from '../../middleware/auth';
import { publicCache } from '../../middleware/cache';
import { requireShopOwner } from '../../middleware/rbac';
import { validate } from '../../middleware/validate';
import {
  createSalonSchema,
  publicClinicQueryDetailSchema,
  publicClinicQuerySchema,
} from '../../validators/clinic.schema';

export const salonRoutes = Router();

// Public salon directory and salon page. Only approved salons are returned.
salonRoutes.get(
  '/',
  publicCache(30),
  validate({ query: publicClinicQuerySchema }),
  asyncHandler(clinicController.listPublicSalons),
);
salonRoutes.get(
  '/:slug',
  publicCache(15),
  validate({
    params: z.object({ slug: z.string().trim().min(1).max(120) }),
    query: publicClinicQueryDetailSchema,
  }),
  asyncHandler(clinicController.getPublicSalon),
);

// Salon registration. The owner comes from the session; the new salon starts PENDING.
salonRoutes.post(
  '/',
  requireAuth,
  requireShopOwner,
  validate({ body: createSalonSchema }),
  asyncHandler(clinicController.registerSalon),
);
