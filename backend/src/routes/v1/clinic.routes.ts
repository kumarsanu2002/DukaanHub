import { Router } from 'express';
import { z } from 'zod';
import { clinicController } from '../../controllers/clinic.controller';
import { asyncHandler } from '../../lib/asyncHandler';
import { requireAuth } from '../../middleware/auth';
import { publicCache } from '../../middleware/cache';
import { requireShopOwner } from '../../middleware/rbac';
import { validate } from '../../middleware/validate';
import {
  createClinicSchema,
  publicClinicQueryDetailSchema,
  publicClinicQuerySchema,
} from '../../validators/clinic.schema';

export const clinicRoutes = Router();

// Public clinic directory and clinic page. Only approved clinics are returned.
clinicRoutes.get(
  '/',
  publicCache(30),
  validate({ query: publicClinicQuerySchema }),
  asyncHandler(clinicController.listPublic),
);
clinicRoutes.get(
  '/:slug',
  publicCache(15),
  validate({
    params: z.object({ slug: z.string().trim().min(1).max(120) }),
    query: publicClinicQueryDetailSchema,
  }),
  asyncHandler(clinicController.getPublic),
);

// Clinic registration. The owner comes from the session; the new clinic starts PENDING.
clinicRoutes.post(
  '/',
  requireAuth,
  requireShopOwner,
  validate({ body: createClinicSchema }),
  asyncHandler(clinicController.register),
);
