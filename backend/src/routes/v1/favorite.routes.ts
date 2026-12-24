import { Router, type Request } from 'express';
import { z } from 'zod';
import { sendOk } from '../../lib/http';
import { asyncHandler } from '../../lib/asyncHandler';
import { requireAuth } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { favoriteService } from '../../services/favorite.service';
import { AppError } from '../../lib/errors';

export const favoriteRoutes = Router();
favoriteRoutes.use(requireAuth);

function uid(req: Request) {
  if (!req.auth) throw AppError.unauthorized();
  return req.auth.userId;
}

const shopParams = z.object({ shopId: z.string().min(1).max(64) });

favoriteRoutes.get('/', asyncHandler(async (req, res) => sendOk(res, await favoriteService.list(uid(req)))));
favoriteRoutes.post(
  '/:shopId',
  validate({ params: shopParams }),
  asyncHandler(async (req, res) => sendOk(res, await favoriteService.add(uid(req), req.params.shopId as string))),
);
favoriteRoutes.delete(
  '/:shopId',
  validate({ params: shopParams }),
  asyncHandler(async (req, res) => sendOk(res, await favoriteService.remove(uid(req), req.params.shopId as string))),
);
