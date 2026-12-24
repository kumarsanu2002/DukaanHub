import type { Request, Response } from 'express';
import { AppError } from '../lib/errors';
import { sendCreated, sendOk } from '../lib/http';
import { notificationService, pushService } from '../services/notification.service';

export const notificationController = {
  async list(req: Request, res: Response) {
    if (!req.auth) throw AppError.unauthorized();
    const query = req.query as unknown as { page: number; perPage: number; unreadOnly: 'true' | 'false' };
    sendOk(
      res,
      await notificationService.list(req.auth.userId, {
        page: query.page,
        perPage: query.perPage,
        unreadOnly: query.unreadOnly === 'true',
      }),
    );
  },

  async unreadCount(req: Request, res: Response) {
    if (!req.auth) throw AppError.unauthorized();
    sendOk(res, await notificationService.unreadCount(req.auth.userId));
  },

  async markRead(req: Request, res: Response) {
    if (!req.auth) throw AppError.unauthorized();
    const result = await notificationService.markRead(req.auth.userId, req.params.notificationId as string);
    if (!result.found) throw AppError.notFound('Notification not found');
    sendOk(res, { isRead: true });
  },

  async markAllRead(req: Request, res: Response) {
    if (!req.auth) throw AppError.unauthorized();
    sendOk(res, await notificationService.markAllRead(req.auth.userId));
  },
};

export const pushController = {
  async publicKey(_req: Request, res: Response) {
    sendOk(res, pushService.publicKey());
  },

  async subscribe(req: Request, res: Response) {
    if (!req.auth) throw AppError.unauthorized();
    const body = req.body as { endpoint: string; keys: { p256dh: string; auth: string } };
    const saved = await pushService.saveSubscription(req.auth.userId, body, req.header('user-agent'));
    sendCreated(res, saved);
  },

  async unsubscribe(req: Request, res: Response) {
    if (!req.auth) throw AppError.unauthorized();
    const body = req.body as { endpoint: string };
    await pushService.removeSubscription(req.auth.userId, body.endpoint);
    sendOk(res, { removed: true });
  },
};
