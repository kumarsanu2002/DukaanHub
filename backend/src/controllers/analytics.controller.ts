import type { Request, Response } from 'express';
import { AppError } from '../lib/errors';
import { sendOk } from '../lib/http';
import { analyticsService } from '../services/analytics.service';
import type { AnalyticsQuery, CustomersQuery, TopProductsQuery } from '../validators/analytics.schema';

export const analyticsController = {
  async ownerOverview(req: Request, res: Response) {
    if (!req.auth) throw AppError.unauthorized();
    const { days } = req.query as unknown as AnalyticsQuery;
    sendOk(res, await analyticsService.ownerOverview(req.auth.userId, days));
  },

  async ownerSales(req: Request, res: Response) {
    if (!req.auth) throw AppError.unauthorized();
    const { days } = req.query as unknown as AnalyticsQuery;
    sendOk(res, await analyticsService.ownerSales(req.auth.userId, days));
  },

  async ownerProducts(req: Request, res: Response) {
    if (!req.auth) throw AppError.unauthorized();
    const { days, limit } = req.query as unknown as TopProductsQuery;
    sendOk(res, await analyticsService.ownerTopProducts(req.auth.userId, days, limit));
  },

  async ownerCustomers(req: Request, res: Response) {
    if (!req.auth) throw AppError.unauthorized();
    const { days, limit } = req.query as unknown as CustomersQuery;
    sendOk(res, await analyticsService.ownerCustomers(req.auth.userId, days, limit));
  },

  async adminOverview(req: Request, res: Response) {
    const { days } = req.query as unknown as AnalyticsQuery;
    sendOk(res, await analyticsService.adminOverview(days));
  },
};
