import type { Request, Response } from 'express';
import { AppError } from '../lib/errors';
import { sendCreated, sendOk } from '../lib/http';
import { shopService } from '../services/shop.service';
import type { CreateShopInput, UpdateShopInput } from '../validators/shop.schema';

function context(req: Request) {
  return { ip: req.ip, userAgent: req.header('user-agent') };
}

export const shopController = {
  async listMine(req: Request, res: Response) {
    if (!req.auth) throw AppError.unauthorized();
    sendOk(res, await shopService.listOwnedShops(req.auth.userId));
  },

  async dashboardShop(req: Request, res: Response) {
    if (!req.auth) throw AppError.unauthorized();
    sendOk(res, { shop: await shopService.getDashboardShop(req.auth.userId) });
  },

  async qr(req: Request, res: Response) {
    if (!req.auth) throw AppError.unauthorized();
    sendOk(res, await shopService.getShopQr(req.auth.userId));
  },

  async profile(req: Request, res: Response) {
    if (!req.auth) throw AppError.unauthorized();
    const shop = await shopService.getOwnedShop(req.auth.userId);
    sendOk(res, shopService.detailShop(shop));
  },

  async create(req: Request, res: Response) {
    if (!req.auth) throw AppError.unauthorized();
    const shop = await shopService.createShop(req.auth.userId, req.body as CreateShopInput, context(req));
    sendCreated(res, shop);
  },

  async update(req: Request, res: Response) {
    if (!req.auth) throw AppError.unauthorized();
    const shop = await shopService.updateShopProfile(req.auth.userId, req.body as UpdateShopInput, context(req));
    sendOk(res, shop);
  },

  async getOne(req: Request, res: Response) {
    if (!req.auth) throw AppError.unauthorized();
    const shop = await shopService.requireShopAccess(req.auth.userId, req.auth.roles, req.params.shopId as string);
    sendOk(res, shopService.publicShop(shop));
  },
};
