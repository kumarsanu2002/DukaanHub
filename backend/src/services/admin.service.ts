import { prisma } from '../lib/prisma';
import { buildPaginationMeta } from '../lib/http';
import { AppError } from '../lib/errors';
import { recordAudit } from './audit.service';
import type { ShopStatus } from '@prisma/client';

export const adminService = {
  async dashboard() {
    const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);

    const [users, shops, pendingShops, activeSubscriptions, orderStats, recentShops, revenue] = await Promise.all([
      prisma.user.count({ where: { deletedAt: null } }),
      prisma.shop.count({ where: { deletedAt: null } }),
      prisma.shop.count({ where: { status: 'PENDING', deletedAt: null } }),
      prisma.shopSubscription.count({ where: { status: 'ACTIVE' } }),
      prisma.order.groupBy({
        by: ['status'],
        _count: { _all: true },
        where: { placedAt: { gte: since } },
      }),
      prisma.shop.findMany({
        where: { deletedAt: null },
        select: {
          id: true,
          name: true,
          slug: true,
          city: true,
          status: true,
          createdAt: true,
          owner: { select: { fullName: true, email: true } },
        },
        orderBy: { createdAt: 'desc' },
        take: 5,
      }),
      prisma.shopSubscription.aggregate({
        where: { status: 'ACTIVE', verifiedAt: { gte: since } },
        _sum: { amount: true },
      }),
    ]);

    return {
      users,
      shops,
      pendingShops,
      activeSubscriptions,
      subscriptionRevenue30d: Number(revenue._sum.amount ?? 0),
      ordersByStatus: orderStats.map((row) => ({ status: row.status, count: row._count._all })),
      recentShops,
    };
  },

  async listUsers(input: { page: number; perPage: number; skip: number; take: number; search?: string }) {
    const where = {
      deletedAt: null,
      ...(input.search
        ? {
            OR: [
              { fullName: { contains: input.search, mode: 'insensitive' as const } },
              { email: { contains: input.search, mode: 'insensitive' as const } },
            ],
          }
        : {}),
    };

    const [total, users] = await Promise.all([
      prisma.user.count({ where }),
      prisma.user.findMany({
        where,
        select: {
          id: true,
          fullName: true,
          email: true,
          phone: true,
          isActive: true,
          createdAt: true,
          lastLoginAt: true,
          roles: { select: { role: true } },
        },
        orderBy: { createdAt: 'desc' },
        skip: input.skip,
        take: input.take,
      }),
    ]);

    return {
      items: users.map((user) => ({
        ...user,
        roles: user.roles.map((entry) => entry.role),
      })),
      meta: buildPaginationMeta(input.page, input.perPage, total),
    };
  },

  async listShops(input: {
    page: number;
    perPage: number;
    skip: number;
    take: number;
    status?: ShopStatus;
    search?: string;
  }) {
    const where = {
      deletedAt: null,
      ...(input.status ? { status: input.status } : {}),
      ...(input.search
        ? {
            OR: [
              { name: { contains: input.search, mode: 'insensitive' as const } },
              { slug: { contains: input.search, mode: 'insensitive' as const } },
              { city: { contains: input.search, mode: 'insensitive' as const } },
              { owner: { email: { contains: input.search, mode: 'insensitive' as const } } },
            ],
          }
        : {}),
    };

    const [total, shops] = await Promise.all([
      prisma.shop.count({ where }),
      prisma.shop.findMany({
        where,
        include: {
          owner: { select: { id: true, fullName: true, email: true, phone: true } },
          categories: { include: { category: { select: { id: true, name: true, slug: true } } } },
          _count: { select: { products: { where: { deletedAt: null } } } },
        },
        orderBy: [{ status: 'asc' }, { createdAt: 'desc' }],
        skip: input.skip,
        take: input.take,
      }),
    ]);

    return {
      items: shops.map((shop) => ({
        id: shop.id,
        name: shop.name,
        slug: shop.slug,
        status: shop.status,
        city: shop.city,
        addressLine1: shop.addressLine1,
        phone: shop.phone,
        logoUrl: shop.logoUrl,
        rejectionReason: shop.rejectionReason,
        upiId: shop.upiId,
        createdAt: shop.createdAt,
        productCount: shop._count.products,
        categories: shop.categories.map((entry) => entry.category),
        owner: shop.owner,
      })),
      meta: buildPaginationMeta(input.page, input.perPage, total),
    };
  },

  async setShopStatus(
    actorId: string,
    shopId: string,
    status: ShopStatus,
    rejectionReason: string | null | undefined,
    context: { ip?: string; userAgent?: string },
  ) {
    const shop = await prisma.shop.findFirst({
      where: { id: shopId, deletedAt: null },
      select: { id: true, name: true, ownerId: true, status: true },
    });
    if (!shop) throw AppError.notFound('Shop not found');

    if (status === 'REJECTED' && !rejectionReason?.trim()) {
      throw AppError.badRequest('Add a reason so the owner knows what to fix');
    }

    const updated = await prisma.$transaction(async (tx) => {
      const result = await tx.shop.update({
        where: { id: shop.id },
        data: {
          status,
          rejectionReason: status === 'REJECTED' ? (rejectionReason?.trim() ?? null) : null,
        },
        select: { id: true, name: true, slug: true, status: true, rejectionReason: true },
      });

      const messages: Record<string, { type: string; title: string; body: string }> = {
        APPROVED: {
          type: 'shop.approved',
          title: 'Your shop is approved',
          body: `${shop.name} can now receive orders on DukaanHub.`,
        },
        REJECTED: {
          type: 'shop.rejected',
          title: 'Your shop needs changes',
          body: rejectionReason?.trim() ?? 'Please review your shop details.',
        },
        SUSPENDED: {
          type: 'shop.suspended',
          title: 'Your shop is suspended',
          body: `${shop.name} is hidden from customers until the platform team reactivates it.`,
        },
      };
      const message = messages[status];
      if (message) {
        await tx.notification.create({
          data: { userId: shop.ownerId, type: message.type, title: message.title, body: message.body, data: { shopId: shop.id } },
        });
      }

      return result;
    });

    await recordAudit({
      actorId,
      shopId: shop.id,
      action: `admin.shop.${status.toLowerCase()}`,
      entityType: 'Shop',
      entityId: shop.id,
      metadata: { previousStatus: shop.status, status, ...(rejectionReason ? { rejectionReason } : {}) },
      ip: context.ip,
      userAgent: context.userAgent,
    });

    return updated;
  },
};
