import type { Request, Response } from 'express';
import { AppError } from '../lib/errors';
import { sendCreated, sendNoContent, sendOk } from '../lib/http';
import { cartService } from '../services/cart.service';
import type { AddCartItemInput, UpdateCartItemInput } from '../validators/order.schema';

export const cartController = {
  async get(req: Request, res: Response) {
    if (!req.auth) throw AppError.unauthorized();
    sendOk(res, await cartService.get(req.auth.userId));
  },

  async addItem(req: Request, res: Response) {
    if (!req.auth) throw AppError.unauthorized();
    sendCreated(res, await cartService.addItem(req.auth.userId, req.body as AddCartItemInput));
  },

  async updateItem(req: Request, res: Response) {
    if (!req.auth) throw AppError.unauthorized();
    const body = req.body as UpdateCartItemInput;
    sendOk(res, await cartService.updateItem(req.auth.userId, req.params.itemId as string, body.quantity));
  },

  async removeItem(req: Request, res: Response) {
    if (!req.auth) throw AppError.unauthorized();
    sendOk(res, await cartService.removeItem(req.auth.userId, req.params.itemId as string));
  },

  async clear(req: Request, res: Response) {
    if (!req.auth) throw AppError.unauthorized();
    await cartService.clear(req.auth.userId);
    sendNoContent(res);
  },
};
