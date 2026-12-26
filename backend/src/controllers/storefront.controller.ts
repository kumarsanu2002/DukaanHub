import type { Request, Response } from 'express';
import { AppError } from '../lib/errors';
import { sendOk } from '../lib/http';
import { storefrontService } from '../services/storefront.service';

function context(req: Request) {
  return { ip: req.ip, userAgent: req.header('user-agent') };
}

export const storefrontController = {
  async get(req: Request, res: Response) {
    if (!req.auth) throw AppError.unauthorized();
    sendOk(res, await storefrontService.getOwnerStorefront(req.auth.userId));
  },

  async save(req: Request, res: Response) {
    if (!req.auth) throw AppError.unauthorized();
    sendOk(res, await storefrontService.saveDraft(req.auth.userId, req.body, context(req)));
  },

  async publish(req: Request, res: Response) {
    if (!req.auth) throw AppError.unauthorized();
    sendOk(res, await storefrontService.publish(req.auth.userId, context(req)));
  },
};
