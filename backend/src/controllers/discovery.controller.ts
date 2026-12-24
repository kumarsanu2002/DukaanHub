import type { Request, Response } from 'express';
import { sendOk } from '../lib/http';
import { discoveryService } from '../services/discovery.service';
import { storefrontService } from '../services/storefront.service';
import type { DiscoveryQuery, StorefrontQuery } from '../validators/storefront.schema';

export const discoveryController = {
  async listShops(req: Request, res: Response) {
    const result = await discoveryService.listShops(req.query as unknown as DiscoveryQuery);
    sendOk(res, result.items, result.meta);
  },

  async listCities(_req: Request, res: Response) {
    sendOk(res, await discoveryService.listCities());
  },

  async storefront(req: Request, res: Response) {
    const result = await storefrontService.getPublicStorefront(
      req.params.slug as string,
      req.query as unknown as StorefrontQuery,
    );
    sendOk(res, result);
  },

  async product(req: Request, res: Response) {
    const result = await storefrontService.getPublicProduct(
      String(req.params.slug ?? ''),
      String(req.params.productSlug ?? ''),
    );
    sendOk(res, result);
  },
};
