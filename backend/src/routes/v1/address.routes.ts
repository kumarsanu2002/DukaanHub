import { Router, type Request } from 'express';
import { z } from 'zod';
import { sendCreated, sendNoContent, sendOk } from '../../lib/http';
import { asyncHandler } from '../../lib/asyncHandler';
import { requireAuth } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { addressService } from '../../services/address.service';
import { createAddressSchema, updateAddressSchema } from '../../validators/address.schema';
import { AppError } from '../../lib/errors';

export const addressRoutes = Router();
addressRoutes.use(requireAuth);

function uid(req: Request) {
  if (!req.auth) throw AppError.unauthorized();
  return req.auth.userId;
}

const addressParams = z.object({ addressId: z.string().min(1).max(64) });

addressRoutes.get('/', asyncHandler(async (req, res) => sendOk(res, await addressService.list(uid(req)))));
addressRoutes.post(
  '/',
  validate({ body: createAddressSchema }),
  asyncHandler(async (req, res) => sendCreated(res, await addressService.create(uid(req), req.body))),
);
addressRoutes.patch(
  '/:addressId',
  validate({ params: addressParams, body: updateAddressSchema }),
  asyncHandler(async (req, res) => sendOk(res, await addressService.update(uid(req), req.params.addressId as string, req.body))),
);
addressRoutes.delete(
  '/:addressId',
  validate({ params: addressParams }),
  asyncHandler(async (req, res) => {
    await addressService.remove(uid(req), req.params.addressId as string);
    sendNoContent(res);
  }),
);
