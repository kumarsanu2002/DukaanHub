import { Router } from 'express';
import { z } from 'zod';
import { staffController } from '../../controllers/staff.controller';
import { asyncHandler } from '../../lib/asyncHandler';
import { requireAuth } from '../../middleware/auth';
import { requireRole } from '../../middleware/rbac';
import { validate } from '../../middleware/validate';

export const staffRoutes = Router();

const staffParams = z.object({ staffId: z.string().min(1).max(64) });

// The invite is resolved by the signed-in user, never by a shop or user ID.
staffRoutes.use(requireAuth, requireRole('STAFF', 'SHOP_OWNER', 'SUPER_ADMIN'));

staffRoutes.get('/invites', asyncHandler(staffController.invites));
staffRoutes.post(
  '/invites/:staffId/accept',
  validate({ params: staffParams }),
  asyncHandler(staffController.accept),
);
staffRoutes.post(
  '/invites/:staffId/decline',
  validate({ params: staffParams }),
  asyncHandler(staffController.decline),
);
