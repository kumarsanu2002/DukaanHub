import { Prisma, type Role, type Shop, type StaffRole } from '@prisma/client';
import QRCode from 'qrcode';
import { env } from '../config/env';
import { AppError } from '../lib/errors';
import { prisma } from '../lib/prisma';
import { uniqueShopSlug } from '../lib/slug';
import { recordAudit } from './audit.service';
import { renderShopQrPoster } from './qr-poster.service';
import { effectiveStatus } from './subscription.service';
import type { CreateShopInput, UpdateShopInput } from '../validators/shop.schema';

const shopSummarySelect = {
  id: true,
  kind: true,
  name: true,
  slug: true,
  logoUrl: true,
  status: true,
  city: true,
  isFeatured: true,
  ratingAvg: true,
  ratingCount: true,
  createdAt: true,
} as const;

const shopDetailInclude = {
  categories: {
    include: {
      category: { select: { id: true, name: true, slug: true, icon: true } },
    },
  },
  subscription: { include: { plan: true } },
} satisfies Prisma.ShopInclude;

type ShopDetail = Prisma.ShopGetPayload<{ include: typeof shopDetailInclude }>;

function publicShop(shop: Shop) {
  return {
    id: shop.id,
    kind: shop.kind,
    name: shop.name,
    slug: shop.slug,
    description: shop.description,
    logoUrl: shop.logoUrl,
    bannerUrl: shop.bannerUrl,
    phone: shop.phone,
    email: shop.email,
    addressLine1: shop.addressLine1,
    addressLine2: shop.addressLine2,
    city: shop.city,
    state: shop.state,
    postalCode: shop.postalCode,
    latitude: shop.latitude ? Number(shop.latitude) : null,
    longitude: shop.longitude ? Number(shop.longitude) : null,
    openingHours: shop.openingHours,
    status: shop.status,
    rejectionReason: shop.rejectionReason,
    isFeatured: shop.isFeatured,
    isVerified: shop.isVerified,
    pickupEnabled: shop.pickupEnabled,
    deliveryEnabled: shop.deliveryEnabled,
    deliveryFee: Number(shop.deliveryFee),
    minOrderAmount: Number(shop.minOrderAmount),
    upiId: shop.upiId,
    upiName: shop.upiName,
    upiQrUrl: shop.upiQrUrl,
    ratingAvg: Number(shop.ratingAvg),
    ratingCount: shop.ratingCount,
    createdAt: shop.createdAt,
    updatedAt: shop.updatedAt,
  };
}

function detailShop(shop: ShopDetail) {
  const { categories, subscription, ...rest } = shop;
  return {
    ...publicShop(rest as Shop),
    categories: categories.map((entry) => entry.category),
    subscription: subscription
      ? {
          id: subscription.id,
          status: effectiveStatus(subscription),
          billingCycle: subscription.billingCycle,
          startsAt: subscription.startsAt,
          endsAt: subscription.endsAt,
          plan: {
            id: subscription.plan.id,
            name: subscription.plan.name,
            slug: subscription.plan.slug,
            priceMonthly: Number(subscription.plan.priceMonthly),
            priceYearly: Number(subscription.plan.priceYearly),
            billingCycle: subscription.plan.billingCycle,
            productLimit: subscription.plan.productLimit,
          },
        }
      : null,
  };
}

async function assertCategories(categoryIds: string[]) {
  const count = await prisma.shopCategory.count({ where: { id: { in: categoryIds }, isActive: true } });
  if (count !== categoryIds.length) throw AppError.badRequest('One or more selected categories are not available');
}

export const shopService = {
  async listOwnedShops(userId: string) {
    const shops = await prisma.shop.findMany({
      where: { ownerId: userId, deletedAt: null },
      select: shopSummarySelect,
      orderBy: { createdAt: 'asc' },
    });

    // A pending invite opens nothing until the person accepts it.
    const staffOf = await prisma.staff.findMany({
      where: { userId, isActive: true, acceptedAt: { not: null }, shop: { deletedAt: null } },
      select: { role: true, shop: { select: shopSummarySelect } },
    });

    return {
      owned: shops,
      staff: staffOf.map((entry) => ({ ...entry.shop, staffRole: entry.role })),
    };
  },

  /** The signed-in owner's shop. The shop is resolved from the session, never from input. */
  async getOwnedShop(userId: string) {
    const shop = await prisma.shop.findFirst({
      where: { ownerId: userId, deletedAt: null },
      include: shopDetailInclude,
      orderBy: { createdAt: 'asc' },
    });
    if (!shop) throw AppError.notFound('You do not have a shop yet');
    return shop;
  },

  async createShop(userId: string, input: CreateShopInput, context: { ip?: string; userAgent?: string }) {
    const existing = await prisma.shop.findFirst({ where: { ownerId: userId, deletedAt: null }, select: { id: true } });
    if (existing) throw AppError.conflict('You already have a shop on DukaanHub');

    await assertCategories(input.categoryIds);
    const slug = await uniqueShopSlug(input.name);

    const shop = await prisma.shop.create({
      data: {
        owner: { connect: { id: userId } },
        name: input.name,
        slug,
        description: input.description ?? null,
        phone: input.phone,
        email: input.email ?? null,
        addressLine1: input.addressLine1,
        addressLine2: input.addressLine2 ?? null,
        city: input.city,
        state: input.state ?? null,
        postalCode: input.postalCode ?? null,
        latitude: input.latitude ?? null,
        longitude: input.longitude ?? null,
        upiId: input.upiId ?? null,
        upiName: input.upiName ?? null,
        upiQrUrl: input.upiQrUrl ?? null,
        logoUrl: input.logoUrl ?? null,
        bannerUrl: input.bannerUrl ?? null,
        pickupEnabled: input.pickupEnabled,
        deliveryEnabled: input.deliveryEnabled,
        deliveryFee: input.deliveryFee,
        minOrderAmount: input.minOrderAmount,
        openingHours: input.openingHours ?? Prisma.DbNull,
        status: 'PENDING',
        categories: { create: input.categoryIds.map((categoryId) => ({ categoryId })) },
      },
      include: shopDetailInclude,
    });

    await recordAudit({
      actorId: userId,
      shopId: shop.id,
      action: 'shop.register',
      entityType: 'Shop',
      entityId: shop.id,
      metadata: { slug: shop.slug },
      ip: context.ip,
      userAgent: context.userAgent,
    });

    return detailShop(shop);
  },

  async updateShopProfile(
    userId: string,
    input: UpdateShopInput,
    context: { ip?: string; userAgent?: string },
  ) {
    const shop = await this.getOwnedShop(userId);

    if (input.categoryIds) {
      await assertCategories(input.categoryIds);
    }

    const data: Prisma.ShopUpdateInput = {};
    const scalarKeys = [
      'name',
      'description',
      'phone',
      'email',
      'addressLine1',
      'addressLine2',
      'city',
      'state',
      'postalCode',
      'upiId',
      'upiName',
      'upiQrUrl',
      'pickupEnabled',
      'deliveryEnabled',
      'deliveryFee',
      'minOrderAmount',
      'logoUrl',
      'bannerUrl',
    ] as const;

    for (const key of scalarKeys) {
      if (input[key] !== undefined) {
        (data as Record<string, unknown>)[key] = input[key];
      }
    }
    if (input.latitude !== undefined) data.latitude = input.latitude;
    if (input.longitude !== undefined) data.longitude = input.longitude;
    if (input.openingHours !== undefined) {
      data.openingHours = input.openingHours === null ? Prisma.DbNull : (input.openingHours as Prisma.InputJsonValue);
    }

    const updated = await prisma.$transaction(async (tx) => {
      if (input.categoryIds) {
        await tx.shopCategoryMapping.deleteMany({ where: { shopId: shop.id } });
        await tx.shopCategoryMapping.createMany({
          data: input.categoryIds.map((categoryId) => ({ shopId: shop.id, categoryId })),
        });
      }
      return tx.shop.update({ where: { id: shop.id }, data, include: shopDetailInclude });
    });

    await recordAudit({
      actorId: userId,
      shopId: shop.id,
      action: 'shop.update',
      entityType: 'Shop',
      entityId: shop.id,
      metadata: { fields: Object.keys(input) },
      ip: context.ip,
      userAgent: context.userAgent,
    });

    return detailShop(updated);
  },

  /**
   * Resolves a shop and proves the caller may access it. A shop ID from the
   * client is never trusted: ownership or staff membership is always checked.
   */
  async requireShopAccess(userId: string, roles: Role[], shopId: string) {
    const shop = await prisma.shop.findFirst({ where: { id: shopId, deletedAt: null } });
    if (!shop) throw AppError.notFound('Shop not found');

    if (roles.includes('SUPER_ADMIN')) return shop;
    if (shop.ownerId === userId) return shop;

    if (roles.includes('STAFF')) {
      const staff = await prisma.staff.findFirst({
        where: { shopId, userId, isActive: true, acceptedAt: { not: null } },
        select: { id: true },
      });
      if (staff) return shop;
    }

    throw AppError.forbidden('You do not have access to this shop');
  },

  /**
   * Resolves the shop a signed-in user may work in. Owners come first; staff
   * must have an active, accepted membership. The shop never comes from input.
   */
  async getAccessibleShop(userId: string) {
    const owned = await prisma.shop.findFirst({
      where: { ownerId: userId, deletedAt: null },
      include: shopDetailInclude,
      orderBy: { createdAt: 'asc' },
    });
    if (owned) return { shop: owned, staffRole: null, staffId: null, isOwner: true };

    const staff = await prisma.staff.findFirst({
      where: { userId, isActive: true, acceptedAt: { not: null }, shop: { deletedAt: null } },
      include: { shop: { include: shopDetailInclude } },
      orderBy: { acceptedAt: 'asc' },
    });
    if (!staff) throw AppError.notFound('You do not have a shop yet');

    return { shop: staff.shop, staffRole: staff.role, staffId: staff.id, isOwner: false };
  },

  /** Owners pass every check; staff must hold one of the allowed roles. */
  async requireShopRole(userId: string, allowed: StaffRole[]) {
    const access = await this.getAccessibleShop(userId);
    if (access.isOwner) return access;
    if (access.staffRole && allowed.includes(access.staffRole)) return access;
    throw AppError.forbidden('Your staff role cannot do this action');
  },

  async getDashboardShop(userId: string) {
    const shop = await prisma.shop.findFirst({
      where: { ownerId: userId, deletedAt: null },
      include: {
        subscription: { include: { plan: true } },
        categories: { include: { category: { select: { id: true, name: true, slug: true } } } },
        _count: { select: { products: { where: { deletedAt: null } }, orders: true } },
      },
      orderBy: { createdAt: 'asc' },
    });
    if (!shop) return null;

    const { subscription, _count, categories, ...rest } = shop;
    return {
      ...publicShop(rest as Shop),
      categories: categories.map((entry) => entry.category),
      counts: { products: _count.products, orders: _count.orders },
      subscription: subscription
        ? {
            id: subscription.id,
            status: effectiveStatus(subscription),
            billingCycle: subscription.billingCycle,
            startsAt: subscription.startsAt,
            endsAt: subscription.endsAt,
            plan: {
              id: subscription.plan.id,
              name: subscription.plan.name,
              slug: subscription.plan.slug,
              priceMonthly: Number(subscription.plan.priceMonthly),
              priceYearly: Number(subscription.plan.priceYearly),
              billingCycle: subscription.plan.billingCycle,
              productLimit: subscription.plan.productLimit,
            },
          }
        : null,
    };
  },

  /**
   * Share QR for the owner shop. The code points at the public store page and
   * sits in the middle of the branded DukaanHub PDF poster.
   */
  async getShopQr(userId: string) {
    const shop = await prisma.shop.findFirst({
      where: { ownerId: userId, deletedAt: null },
      select: { slug: true, name: true, city: true },
      orderBy: { createdAt: 'asc' },
    });
    if (!shop) throw AppError.notFound('You do not have a shop yet');

    const base = env.PUBLIC_WEB_URL.replace(/\/+$/, '');
    const url = `${base}/store/${encodeURIComponent(shop.slug)}`;
    const colors = { dark: '#172126', light: '#ffffff' };
    const [qrPng, pngDataUrl] = await Promise.all([
      QRCode.toBuffer(url, { type: 'png', errorCorrectionLevel: 'M', margin: 2, width: 1100, color: colors }),
      QRCode.toDataURL(url, { errorCorrectionLevel: 'M', margin: 2, width: 512, color: colors }),
    ]);
    const pdf = await renderShopQrPoster({ shopName: shop.name, city: shop.city, url, qrPng });

    return {
      url,
      slug: shop.slug,
      name: shop.name,
      city: shop.city,
      fileName: `${shop.slug}-qr-poster.pdf`,
      pdfDataUrl: `data:application/pdf;base64,${pdf.toString('base64')}`,
      pngDataUrl,
    };
  },

  publicShop,
  detailShop,
};
