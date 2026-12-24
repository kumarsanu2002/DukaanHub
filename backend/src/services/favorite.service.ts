import { AppError } from '../lib/errors';
import { prisma } from '../lib/prisma';
import { publicShopWhere } from '../lib/shopVisibility';

export const favoriteService = {
  async list(userId: string) {
    const rows = await prisma.favoriteShop.findMany({
      where: { userId, shop: publicShopWhere() },
      include: {
        shop: {
          select: {
            id: true,
            name: true,
            slug: true,
            logoUrl: true,
            bannerUrl: true,
            city: true,
            kind: true,
            ratingAvg: true,
            ratingCount: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
    return rows.map((row) => ({
      shopId: row.shopId,
      savedAt: row.createdAt,
      shop: { ...row.shop, ratingAvg: Number(row.shop.ratingAvg) },
    }));
  },

  async add(userId: string, shopId: string) {
    const shop = await prisma.shop.findFirst({ where: publicShopWhere({ id: shopId }), select: { id: true } });
    if (!shop) throw AppError.notFound('Shop not found');
    await prisma.favoriteShop.upsert({
      where: { userId_shopId: { userId, shopId } },
      update: {},
      create: { userId, shopId },
    });
    return { saved: true, shopId };
  },

  async remove(userId: string, shopId: string) {
    await prisma.favoriteShop.deleteMany({ where: { userId, shopId } });
    return { saved: false, shopId };
  },
};
