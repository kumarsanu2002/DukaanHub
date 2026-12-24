import { Prisma } from '@prisma/client';
import { env } from '../config/env';
import { buildPaginationMeta } from '../lib/http';
import { logger } from '../lib/logger';
import { prisma } from '../lib/prisma';
import { emitToUser } from '../lib/realtime';

const pushConfigured = Boolean(env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY);

type PushPayload = { title: string; body: string; url?: string };

/** Browser push is optional. Without VAPID keys the app still has sockets and the in-app list. */
export const pushService = {
  publicKey() {
    return { enabled: pushConfigured, publicKey: pushConfigured ? env.VAPID_PUBLIC_KEY : null };
  },

  async saveSubscription(
    userId: string,
    input: { endpoint: string; keys: { p256dh: string; auth: string } },
    userAgent?: string,
  ) {
    return prisma.pushSubscription.upsert({
      where: { endpoint: input.endpoint },
      update: { userId, p256dh: input.keys.p256dh, auth: input.keys.auth, userAgent: userAgent?.slice(0, 300) },
      create: {
        userId,
        endpoint: input.endpoint,
        p256dh: input.keys.p256dh,
        auth: input.keys.auth,
        userAgent: userAgent?.slice(0, 300),
      },
      select: { id: true, endpoint: true, createdAt: true },
    });
  },

  /** Deletes only the caller's own subscription row. */
  async removeSubscription(userId: string, endpoint: string) {
    await prisma.pushSubscription.deleteMany({ where: { userId, endpoint } });
  },

  async sendToUser(userId: string, payload: PushPayload) {
    if (!pushConfigured) return;
    const subscriptions = await prisma.pushSubscription.findMany({
      where: { userId },
      select: { id: true, endpoint: true, p256dh: true, auth: true },
    });
    if (subscriptions.length === 0) return;

    const { default: webpush } = await import('web-push');
    webpush.setVapidDetails(env.VAPID_SUBJECT, env.VAPID_PUBLIC_KEY!, env.VAPID_PRIVATE_KEY!);

    await Promise.all(
      subscriptions.map(async (subscription) => {
        try {
          await webpush.sendNotification(
            {
              endpoint: subscription.endpoint,
              keys: { p256dh: subscription.p256dh, auth: subscription.auth },
            },
            JSON.stringify({ ...payload, icon: '/icons/icon-192.png' }),
            { TTL: 60 * 60 },
          );
        } catch (error) {
          const status = (error as { statusCode?: number }).statusCode;
          if (status === 404 || status === 410) {
            await prisma.pushSubscription.delete({ where: { id: subscription.id } }).catch(() => undefined);
          } else {
            logger.warn('Push send failed', {
              status,
              message: error instanceof Error ? error.message : String(error),
            });
          }
        }
      }),
    );
  },
};

type NotifyInput = {
  userIds: string[];
  type: string;
  title: string;
  body: string;
  data?: Prisma.InputJsonValue;
  push?: PushPayload;
};

export function serializeNotification(notification: {
  id: string;
  type: string;
  title: string;
  body: string;
  data: Prisma.JsonValue;
  isRead: boolean;
  readAt: Date | null;
  createdAt: Date;
}) {
  return {
    id: notification.id,
    type: notification.type,
    title: notification.title,
    body: notification.body,
    data: notification.data,
    isRead: notification.isRead,
    readAt: notification.readAt,
    createdAt: notification.createdAt,
  };
}

export const notificationService = {
  /** Writes one row per recipient, then sends it over sockets and browser push. */
  async notify(input: NotifyInput) {
    const userIds = [...new Set(input.userIds.filter(Boolean))];
    if (userIds.length === 0) return [];

    const rows = await Promise.all(
      userIds.map((userId) =>
        prisma.notification.create({
          data: {
            userId,
            type: input.type,
            title: input.title,
            body: input.body,
            data: input.data ?? Prisma.JsonNull,
          },
        }),
      ),
    );

    for (const row of rows) {
      const payload = serializeNotification(row);
      emitToUser(row.userId, 'notification', payload);
      void pushService
        .sendToUser(row.userId, input.push ?? { title: input.title, body: input.body })
        .catch(() => undefined);
    }

    return rows;
  },

  /** The owner plus every accepted, active staff member of the shop. */
  async shopRecipients(shopId: string) {
    const shop = await prisma.shop.findUnique({
      where: { id: shopId },
      select: {
        ownerId: true,
        staff: {
          where: { isActive: true, acceptedAt: { not: null } },
          select: { userId: true },
        },
      },
    });
    if (!shop) return [];
    return [shop.ownerId, ...shop.staff.map((entry) => entry.userId)];
  },

  async list(userId: string, query: { page: number; perPage: number; unreadOnly: boolean }) {
    const where: Prisma.NotificationWhereInput = { userId, ...(query.unreadOnly ? { isRead: false } : {}) };
    const [total, unread, rows] = await Promise.all([
      prisma.notification.count({ where: { userId } }),
      prisma.notification.count({ where: { userId, isRead: false } }),
      prisma.notification.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (query.page - 1) * query.perPage,
        take: query.perPage,
      }),
    ]);

    return {
      items: rows.map(serializeNotification),
      unread,
      pagination: buildPaginationMeta(query.page, query.perPage, total),
    };
  },

  async unreadCount(userId: string) {
    const unread = await prisma.notification.count({ where: { userId, isRead: false } });
    return { unread };
  },

  /** Marking a row read is scoped to the owner of the row. */
  async markRead(userId: string, notificationId: string) {
    const result = await prisma.notification.updateMany({
      where: { id: notificationId, userId, isRead: false },
      data: { isRead: true, readAt: new Date() },
    });
    if (result.count === 0) {
      const exists = await prisma.notification.findFirst({ where: { id: notificationId, userId }, select: { id: true } });
      if (!exists) return { found: false };
    }
    return { found: true };
  },

  async markAllRead(userId: string) {
    const result = await prisma.notification.updateMany({
      where: { userId, isRead: false },
      data: { isRead: true, readAt: new Date() },
    });
    return { updated: result.count };
  },
};
