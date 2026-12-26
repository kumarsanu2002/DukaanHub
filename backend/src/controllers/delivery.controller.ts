import type { Request, Response } from 'express';
import { AppError } from '../lib/errors';
import { sendOk } from '../lib/http';
import { deliveryService } from '../services/delivery.service';
import type { AssignDeliveryInput, UpdateDeliveryInput } from '../validators/delivery.schema';
import type { DeliveryStatus } from '@prisma/client';

function context(req: Request) {
  return { ip: req.ip, userAgent: req.header('user-agent') };
}

export const deliveryController = {
  async list(req: Request, res: Response) {
    if (!req.auth) throw AppError.unauthorized();
    const query = req.query as unknown as { page: number; perPage: number; status?: DeliveryStatus };
    sendOk(res, await deliveryService.list(req.auth.userId, query));
  },

  async get(req: Request, res: Response) {
    if (!req.auth) throw AppError.unauthorized();
    sendOk(res, await deliveryService.get(req.auth.userId, req.params.deliveryId as string));
  },

  async assign(req: Request, res: Response) {
    if (!req.auth) throw AppError.unauthorized();
    sendOk(
      res,
      await deliveryService.assign(
        req.auth.userId,
        req.params.deliveryId as string,
        req.body as AssignDeliveryInput,
        context(req),
      ),
    );
  },

  async update(req: Request, res: Response) {
    if (!req.auth) throw AppError.unauthorized();
    sendOk(
      res,
      await deliveryService.updateStatus(
        req.auth.userId,
        req.params.deliveryId as string,
        req.body as UpdateDeliveryInput,
        context(req),
      ),
    );
  },
};
