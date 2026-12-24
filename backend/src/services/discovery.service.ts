import { Prisma } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { buildPaginationMeta } from '../lib/http';
import { haversineKm, spatialDistances } from '../lib/geo';
import { publicShopWhere } from '../lib/shopVisibility';
import type { DiscoveryQuery } from '../validators/storefront.schema';

const shopCardSelect = {
  id: true,
  name: true,
  slug: true,
  description: true,
  logoUrl: true,
  bannerUrl: true,
  city: true,
  state: true,
  addressLine1: true,
  latitude: true,
  longitude: true,
  isFeatured: true,
  isVerified: true,
  pickupEnabled: true,
  deliveryEnabled: true,
  deliveryFee: true,
  minOrderAmount: true,
  ratingAvg: true,
  ratingCount: true,
  openingHours: true,
  categories: {
    select: { category: { select: { id: true, name: true, slug: true, icon: true } } },
  },
  _count: {
    select: { products: { where: { isActive: true, deletedAt: null } } },
  },
} satisfies Prisma.ShopSelect;

type ShopCard = Prisma.ShopGetPayload<{ select: typeof shopCardSelect }>;

function serializeShopCard(shop: ShopCard, distance: number | null) {
  return {
    id: shop.id,
    name: shop.name,
    slug: shop.slug,
    description: shop.description,
    logoUrl: shop.logoUrl,
    bannerUrl: shop.bannerUrl,
    city: shop.city,
    state: shop.state,
    addressLine1: shop.addressLine1,
    latitude: shop.latitude !== null ? Number(shop.latitude) : null,
    longitude: shop.longitude !== null ? Number(shop.longitude) : null,
    isFeatured: shop.isFeatured,
    isVerified: shop.isVerified,
    pickupEnabled: shop.pickupEnabled,
    deliveryEnabled: shop.deliveryEnabled,
    deliveryFee: Number(shop.deliveryFee),
    minOrderAmount: Number(shop.minOrderAmount),
    ratingAvg: Number(shop.ratingAvg),
    ratingCount: shop.ratingCount,
    openingHours: shop.openingHours,
    productCount: shop._count.products,
    categories: shop.categories.map((entry) => entry.category),
    distanceKm: distance === null ? null : Math.round(distance * 10) / 10,
  };
}

function discoveryWhere(query: DiscoveryQuery): Prisma.ShopWhereInput {
  return publicShopWhere({
    ...(query.city ? { city: { equals: query.city, mode: 'insensitive' } } : {}),
    ...(query.featured === 'true' ? { isFeatured: true } : {}),
    ...(query.category
      ? { categories: { some: { category: { slug: query.category, isActive: true } } } }
      : {}),
    ...(query.q
      ? {
          OR: [
            { name: { contains: query.q, mode: 'insensitive' } },
            { description: { contains: query.q, mode: 'insensitive' } },
            { city: { contains: query.q, mode: 'insensitive' } },
          ],
        }
      : {}),
  });
}

export const discoveryService = {
  /**
   * Public marketplace discovery. Only approved, non-deleted shops are read.
   * With coordinates it filters by radius and sorts by distance, using PostGIS
   * when available and Haversine on the decimal columns otherwise.
   */
  async listShops(query: DiscoveryQuery) {
    const where = discoveryWhere(query);
    const skip = (query.page - 1) * query.perPage;

    if (query.lat === undefined || query.lng === undefined) {
      const orderBy: Prisma.ShopOrderByWithRelationInput[] =
        query.sort === 'rating'
          ? [{ ratingAvg: 'desc' }, { ratingCount: 'desc' }]
          : query.sort === 'newest'
            ? [{ createdAt: 'desc' }]
            : [{ isFeatured: 'desc' }, { ratingAvg: 'desc' }, { createdAt: 'desc' }];

      const [total, shops] = await Promise.all([
        prisma.shop.count({ where }),
        prisma.shop.findMany({ where, select: shopCardSelect, orderBy, skip, take: query.perPage }),
      ]);

      return {
        items: shops.map((shop) => serializeShopCard(shop, null)),
        meta: { ...buildPaginationMeta(query.page, query.perPage, total), mode: 'catalog' as const },
      };
    }

    const lat = query.lat;
    const lng = query.lng;

    // Distance filtering happens after the tenant-safe Prisma filter. The
    // candidate set is the filtered marketplace; distance is added in SQL.
    const candidates = await prisma.shop.findMany({ where, select: shopCardSelect });
    const spatial = await spatialDistances(
      lat,
      lng,
      candidates.map((shop) => shop.id),
    );

    const nearby = candidates
      .map((shop) => {
        const fallback =
          shop.latitude !== null && shop.longitude !== null
            ? haversineKm(lat, lng, Number(shop.latitude), Number(shop.longitude))
            : null;
        return { shop, distance: spatial.get(shop.id) ?? fallback };
      })
      .filter((entry): entry is { shop: ShopCard; distance: number } => entry.distance !== null)
      .filter((entry) => entry.distance <= query.radiusKm)
      .sort(
        (a, b) =>
          a.distance - b.distance ||
          Number(b.shop.isFeatured) - Number(a.shop.isFeatured) ||
          Number(b.shop.ratingAvg) - Number(a.shop.ratingAvg),
      );

    return {
      items: nearby
        .slice(skip, skip + query.perPage)
        .map((entry) => serializeShopCard(entry.shop, entry.distance)),
      meta: {
        ...buildPaginationMeta(query.page, query.perPage, nearby.length),
        mode: spatial.size > 0 ? ('postgis' as const) : ('coordinates' as const),
        center: { lat, lng },
        radiusKm: query.radiusKm,
      },
    };
  },

  /** Cities with approved shops, used by the discovery filters. */
  async listCities() {
    const rows = await prisma.shop.groupBy({
      by: ['city'],
      where: publicShopWhere({ city: { not: null } }),
      _count: { _all: true },
      orderBy: { _count: { city: 'desc' } },
    });

    return rows
      .filter((row): row is typeof row & { city: string } => Boolean(row.city))
      .map((row) => ({ city: row.city, shopCount: row._count._all }));
  },
};
