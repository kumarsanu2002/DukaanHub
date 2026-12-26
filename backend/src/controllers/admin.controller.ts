import type { Request, Response } from 'express';
import type { ShopStatus } from '@prisma/client';
import { AppError } from '../lib/errors';
import { parsePagination, sendOk } from '../lib/http';
import { prisma } from '../lib/prisma';
import { adminService } from '../services/admin.service';
import { recordAudit } from '../services/audit.service';

export const adminController = {
  async dashboard(_req: Request, res: Response) {
    sendOk(res, await adminService.dashboard());
  },

  async users(req: Request, res: Response) {
    const { page, perPage, skip, take } = parsePagination(req.query as Record<string, unknown>);
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : undefined;
    const { items, meta } = await adminService.listUsers({ page, perPage, skip, take, search });
    sendOk(res, items, meta as unknown as Record<string, unknown>);
  },

  async shops(req: Request, res: Response) {
    const { page, perPage, skip, take } = parsePagination(req.query as Record<string, unknown>);
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : undefined;
    const status = typeof req.query.status === 'string' ? (req.query.status as ShopStatus) : undefined;

    const { items, meta } = await adminService.listShops({ page, perPage, skip, take, status, search });
    sendOk(res, items, meta as unknown as Record<string, unknown>);
  },

  async setShopStatus(req: Request, res: Response) {
    if (!req.auth) throw AppError.unauthorized();
    const body = req.body as { status: ShopStatus; rejectionReason?: string | null };

    const shop = await adminService.setShopStatus(
      req.auth.userId,
      req.params.shopId as string,
      body.status,
      body.rejectionReason,
      { ip: req.ip, userAgent: req.header('user-agent') },
    );
    sendOk(res, shop);
  },

  async setUserActive(req: Request, res: Response) {
    if (!req.auth) throw AppError.unauthorized();
    const userId = req.params.userId as string;
    const { isActive } = req.body as { isActive: boolean };

    const user = await prisma.user.findFirst({ where: { id: userId, deletedAt: null }, select: { id: true } });
    if (!user) throw AppError.notFound('User not found');
    if (user.id === req.auth.userId) throw AppError.badRequest('You cannot disable your own account');

    await prisma.user.update({ where: { id: userId }, data: { isActive } });
    if (!isActive) {
      await prisma.refreshToken.updateMany({
        where: { userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }

    await recordAudit({
      actorId: req.auth.userId,
      action: isActive ? 'admin.user.activate' : 'admin.user.suspend',
      entityType: 'User',
      entityId: userId,
      ip: req.ip,
      userAgent: req.header('user-agent'),
    });

    sendOk(res, { id: userId, isActive });
  },
};
