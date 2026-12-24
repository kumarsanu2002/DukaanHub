import type { Server as HttpServer } from 'node:http';
import { Server } from 'socket.io';
import { env } from '../config/env';
import { logger } from './logger';
import { prisma } from './prisma';
import { verifyAccessToken } from './tokens';

let io: Server | null = null;

/**
 * Socket.IO server. The handshake needs a valid access token, and each socket
 * joins only its own user room plus the shops the user owns or works for.
 */
export function initRealtime(server: HttpServer) {
  io = new Server(server, {
    path: '/socket.io',
    cors: {
      origin: env.isProd ? env.corsOrigins : true,
      credentials: true,
    },
  });

  io.use(async (socket, next) => {
    try {
      const token = (socket.handshake.auth as { token?: string } | undefined)?.token ?? '';
      if (!token) return next(new Error('UNAUTHORIZED'));
      const { sub } = verifyAccessToken(token);
      const user = await prisma.user.findFirst({
        where: { id: sub, isActive: true, deletedAt: null },
        select: { id: true },
      });
      if (!user) return next(new Error('UNAUTHORIZED'));
      socket.data.userId = user.id;
      next();
    } catch {
      next(new Error('UNAUTHORIZED'));
    }
  });

  io.on('connection', (socket) => {
    const userId = socket.data.userId as string;
    void socket.join(`user:${userId}`);

    void (async () => {
      const [owned, staffOf] = await Promise.all([
        prisma.shop.findMany({ where: { ownerId: userId, deletedAt: null }, select: { id: true } }),
        prisma.staff.findMany({
          where: { userId, isActive: true, acceptedAt: { not: null }, shop: { deletedAt: null } },
          select: { shopId: true },
        }),
      ]);
      const shopIds = new Set([...owned.map((shop) => shop.id), ...staffOf.map((entry) => entry.shopId)]);
      for (const shopId of shopIds) void socket.join(`shop:${shopId}`);
      socket.emit('ready', { userId, shopIds: [...shopIds] });
    })().catch((error) => {
      logger.error('Socket room join failed', {
        message: error instanceof Error ? error.message : String(error),
      });
    });
  });

  logger.info('Socket.IO ready', { path: '/socket.io' });
  return io;
}

export function isRealtimeReady() {
  return io !== null;
}

export function emitToUser(userId: string, event: string, payload: unknown) {
  io?.to(`user:${userId}`).emit(event, payload);
}

export function emitToShop(shopId: string, event: string, payload: unknown) {
  io?.to(`shop:${shopId}`).emit(event, payload);
}
