import { Prisma } from '@prisma/client';
import { AppError } from '../lib/errors';
import { buildPaginationMeta } from '../lib/http';
import { prisma } from '../lib/prisma';
import { publicShopWhere } from '../lib/shopVisibility';
import { recordAudit } from './audit.service';
import { shopService } from './shop.service';
import {
  storefrontThemeSchema,
  type StorefrontQuery,
  type StorefrontThemeInput,
} from '../validators/storefront.schema';

export const defaultStorefrontTheme: StorefrontThemeInput = storefrontThemeSchema.parse({});

function normalizeTheme(config: unknown): StorefrontThemeInput {
  const parsed = storefrontThemeSchema.safeParse(config);
  return parsed.success ? parsed.data : defaultStorefrontTheme;
}

const storefrontProductSelect = {
  id: true,
  name: true,
  slug: true,
  description: true,
  price: true,
  compareAtPrice: true,
  stockQuantity: true,
  trackInventory: true,
  isFeatured: true,
  category: { select: { id: true, name: true, slug: true } },
  images: { select: { id: true, url: true, alt: true, sortOrder: true }, orderBy: { sortOrder: 'asc' } },
  variants: {
    select: { id: true, name: true, value: true, price: true, stockQuantity: true },
    orderBy: { name: 'asc' },
  },
} satisfies Prisma.ProductSelect;

type StorefrontProduct = Prisma.ProductGetPayload<{ select: typeof storefrontProductSelect }>;

function serializeProduct(product: StorefrontProduct) {
  return {
    id: product.id,
    name: product.name,
    slug: product.slug,
    description: product.description,
    price: Number(product.price),
    compareAtPrice: product.compareAtPrice !== null ? Number(product.compareAtPrice) : null,
    stockQuantity: product.stockQuantity,
    trackInventory: product.trackInventory,
    isFeatured: product.isFeatured,
    category: product.category,
    images: product.images,
    variants: product.variants.map((variant) => ({
      ...variant,
      price: variant.price !== null ? Number(variant.price) : null,
    })),
  };
}

async function ownerStorefront(userId: string) {
  const shop = await prisma.shop.findFirst({
    where: { ownerId: userId, deletedAt: null },
    select: {
      id: true,
      name: true,
      slug: true,
      status: true,
      logoUrl: true,
      bannerUrl: true,
      city: true,
      theme: { select: { config: true, publishedAt: true } },
    },
  });
  if (!shop) throw AppError.notFound('You do not have a shop yet');

  const latestRevision = await prisma.shopThemeRevision.findFirst({
    where: { shopId: shop.id },
    orderBy: { revision: 'desc' },
    select: { revision: true, config: true, createdAt: true },
  });

  const draft = normalizeTheme(shop.theme?.config);
  const live = latestRevision ? normalizeTheme(latestRevision.config) : null;

  return {
    shop: {
      id: shop.id,
      name: shop.name,
      slug: shop.slug,
      status: shop.status,
      logoUrl: shop.logoUrl,
      bannerUrl: shop.bannerUrl,
      city: shop.city,
    },
    theme: draft,
    liveTheme: live,
    revision: latestRevision?.revision ?? 0,
    isPublished: latestRevision !== null,
    publishedAt: shop.theme?.publishedAt ?? latestRevision?.createdAt ?? null,
    // A brand-new shop starts on the default theme; that alone is not a change.
    hasUnpublishedChanges: live
      ? JSON.stringify(draft) !== JSON.stringify(live)
      : JSON.stringify(draft) !== JSON.stringify(defaultStorefrontTheme),
    publicUrl: `/shop/${shop.slug}`,
  };
}

export const storefrontService = {
  async getOwnerStorefront(userId: string) {
    return ownerStorefront(userId);
  },

  /** Saves a working draft. The public storefront keeps serving the last published revision. */
  async saveDraft(
    userId: string,
    input: StorefrontThemeInput,
    context: { ip?: string; userAgent?: string },
  ) {
    const shop = await shopService.getOwnedShop(userId);

    await prisma.shopTheme.upsert({
      where: { shopId: shop.id },
      update: { config: input as unknown as Prisma.InputJsonValue },
      create: { shopId: shop.id, config: input as unknown as Prisma.InputJsonValue },
    });

    await recordAudit({
      actorId: userId,
      shopId: shop.id,
      action: 'storefront.update',
      entityType: 'ShopTheme',
      entityId: shop.id,
      metadata: { accent: input.accent, layout: input.layout },
      ip: context.ip,
      userAgent: context.userAgent,
    });

    return ownerStorefront(userId);
  },

  /** Copies the draft into a new revision and makes it the live theme. */
  async publish(userId: string, context: { ip?: string; userAgent?: string }) {
    const shop = await shopService.getOwnedShop(userId);
    const theme = await prisma.shopTheme.upsert({
      where: { shopId: shop.id },
      update: {},
      create: { shopId: shop.id, config: defaultStorefrontTheme as unknown as Prisma.InputJsonValue },
    });

    const config = normalizeTheme(theme.config);

    const revision = await prisma.$transaction(async (tx) => {
      const latest = await tx.shopThemeRevision.findFirst({
        where: { shopId: shop.id },
        orderBy: { revision: 'desc' },
        select: { revision: true },
      });
      const nextRevision = (latest?.revision ?? 0) + 1;

      const created = await tx.shopThemeRevision.create({
        data: {
          shopId: shop.id,
          revision: nextRevision,
          config: config as unknown as Prisma.InputJsonValue,
          createdById: userId,
        },
      });

      await tx.shopTheme.update({
        where: { shopId: shop.id },
        data: { revision: nextRevision, isPublished: true, publishedAt: new Date() },
      });

      return created;
    });

    await recordAudit({
      actorId: userId,
      shopId: shop.id,
      action: 'storefront.publish',
      entityType: 'ShopThemeRevision',
      entityId: revision.id,
      metadata: { revision: revision.revision },
      ip: context.ip,
      userAgent: context.userAgent,
    });

    return ownerStorefront(userId);
  },

  /** Public storefront for an approved shop. Pending and suspended shops are hidden. */
  async getPublicStorefront(slug: string, query: StorefrontQuery) {
    const shop = await prisma.shop.findFirst({
      where: publicShopWhere({ slug }),
      select: {
        id: true,
        name: true,
        slug: true,
        description: true,
        logoUrl: true,
        bannerUrl: true,
        phone: true,
        email: true,
        addressLine1: true,
        addressLine2: true,
        city: true,
        state: true,
        postalCode: true,
        latitude: true,
        longitude: true,
        openingHours: true,
        isVerified: true,
        pickupEnabled: true,
        deliveryEnabled: true,
        deliveryFee: true,
        minOrderAmount: true,
        upiId: true,
        upiName: true,
        upiQrUrl: true,
        ratingAvg: true,
        ratingCount: true,
        categories: {
          select: { category: { select: { id: true, name: true, slug: true, icon: true } } },
        },
      },
    });
    if (!shop) throw AppError.notFound('Shop not found');

    const latestRevision = await prisma.shopThemeRevision.findFirst({
      where: { shopId: shop.id },
      orderBy: { revision: 'desc' },
      select: { revision: true, config: true, createdAt: true },
    });

    const productWhere: Prisma.ProductWhereInput = {
      shopId: shop.id,
      isActive: true,
      deletedAt: null,
      ...(query.category ? { category: { slug: query.category, isActive: true } } : {}),
      ...(query.q
        ? {
            OR: [
              { name: { contains: query.q, mode: 'insensitive' } },
              { description: { contains: query.q, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const skip = (query.page - 1) * query.perPage;
    const [total, products, featuredProducts, categories] = await Promise.all([
      prisma.product.count({ where: productWhere }),
      prisma.product.findMany({
        where: productWhere,
        select: storefrontProductSelect,
        orderBy: [{ isFeatured: 'desc' }, { createdAt: 'desc' }],
        skip,
        take: query.perPage,
      }),
      prisma.product.findMany({
        where: { shopId: shop.id, isActive: true, deletedAt: null, isFeatured: true },
        select: storefrontProductSelect,
        orderBy: { createdAt: 'desc' },
        take: 6,
      }),
      prisma.productCategory.findMany({
        where: { shopId: shop.id, isActive: true },
        select: {
          id: true,
          name: true,
          slug: true,
          _count: { select: { products: { where: { isActive: true, deletedAt: null } } } },
        },
        orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
      }),
    ]);

    return {
      shop: {
        id: shop.id,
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
        latitude: shop.latitude !== null ? Number(shop.latitude) : null,
        longitude: shop.longitude !== null ? Number(shop.longitude) : null,
        openingHours: shop.openingHours,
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
        categories: shop.categories.map((entry) => entry.category),
      },
      theme: normalizeTheme(latestRevision?.config),
      themePublished: latestRevision !== null,
      themeRevision: latestRevision?.revision ?? 0,
      categories: categories.map((category) => ({
        id: category.id,
        name: category.name,
        slug: category.slug,
        productCount: category._count.products,
      })),
      featuredProducts: featuredProducts.map(serializeProduct),
      products: products.map(serializeProduct),
      pagination: buildPaginationMeta(query.page, query.perPage, total),
    };
  },

  /** Public product page for one active product of an approved shop. */
  async getPublicProduct(shopSlug: string, productSlug: string) {
    const product = await prisma.product.findFirst({
      where: {
        slug: productSlug,
        isActive: true,
        deletedAt: null,
        shop: publicShopWhere({ slug: shopSlug }),
      },
      select: {
        ...storefrontProductSelect,
        shop: {
          select: {
            id: true,
            name: true,
            slug: true,
            description: true,
            logoUrl: true,
            bannerUrl: true,
            city: true,
            state: true,
            isVerified: true,
            pickupEnabled: true,
            deliveryEnabled: true,
            deliveryFee: true,
            minOrderAmount: true,
            upiId: true,
            ratingAvg: true,
            ratingCount: true,
          },
        },
      },
    });
    if (!product) throw AppError.notFound('Product not found');

    const { shop, ...productFields } = product;
    const latestRevision = await prisma.shopThemeRevision.findFirst({
      where: { shopId: shop.id },
      orderBy: { revision: 'desc' },
      select: { config: true },
    });

    return {
      shop: {
        id: shop.id,
        name: shop.name,
        slug: shop.slug,
        description: shop.description,
        logoUrl: shop.logoUrl,
        bannerUrl: shop.bannerUrl,
        city: shop.city,
        state: shop.state,
        isVerified: shop.isVerified,
        pickupEnabled: shop.pickupEnabled,
        deliveryEnabled: shop.deliveryEnabled,
        deliveryFee: Number(shop.deliveryFee),
        minOrderAmount: Number(shop.minOrderAmount),
        upiId: shop.upiId,
        ratingAvg: Number(shop.ratingAvg),
        ratingCount: shop.ratingCount,
      },
      product: serializeProduct(productFields),
      theme: normalizeTheme(latestRevision?.config),
    };
  },
};
