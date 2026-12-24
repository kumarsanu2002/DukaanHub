import { AppError } from '../lib/errors';
import { prisma } from '../lib/prisma';
import { publicShopWhere } from '../lib/shopVisibility';
import { recordAudit } from './audit.service';
import { shopService } from './shop.service';

const reviewInclude = {
  customer: { select: { fullName: true } },
  order: { select: { orderNumber: true } },
} as const;

function serializeReview(review: {
  id: string;
  rating: number;
  comment: string | null;
  ownerReply: string | null;
  ownerReplyAt: Date | null;
  createdAt: Date;
  customer: { fullName: string };
  order?: { orderNumber: string } | null;
}) {
  return {
    id: review.id,
    rating: review.rating,
    comment: review.comment,
    ownerReply: review.ownerReply,
    ownerReplyAt: review.ownerReplyAt,
    createdAt: review.createdAt,
    customerName: review.customer.fullName,
    ...(review.order ? { orderNumber: review.order.orderNumber } : {}),
  };
}

async function refreshShopRating(tx: typeof prisma | Parameters<Parameters<typeof prisma.$transaction>[0]>[0], shopId: string) {
  const stats = await tx.review.aggregate({
    where: { shopId, isPublished: true },
    _avg: { rating: true },
    _count: { _all: true },
  });
  await tx.shop.update({
    where: { id: shopId },
    data: { ratingAvg: stats._avg.rating ?? 0, ratingCount: stats._count._all },
  });
}

export const reviewService = {
  /** Published reviews for a public shop. */
  async listForShop(slug: string) {
    const shop = await prisma.shop.findFirst({ where: publicShopWhere({ slug }), select: { id: true, ratingAvg: true, ratingCount: true } });
    if (!shop) throw AppError.notFound('Shop not found');
    const rows = await prisma.review.findMany({
      where: { shopId: shop.id, isPublished: true },
      include: reviewInclude,
      orderBy: { createdAt: 'desc' },
      take: 30,
    });
    return {
      ratingAvg: Number(shop.ratingAvg),
      ratingCount: shop.ratingCount,
      items: rows.map(serializeReview),
    };
  },

  /** One review per delivered and paid order, written by that order's buyer. */
  async create(userId: string, input: { orderId: string; rating: number; comment?: string | null }) {
    const order = await prisma.order.findFirst({
      where: { id: input.orderId, customerId: userId },
      select: { id: true, shopId: true, status: true, paymentStatus: true, reviews: { select: { id: true } } },
    });
    if (!order) throw AppError.notFound('Order not found');
    if (order.status !== 'DELIVERED' || order.paymentStatus !== 'PAID') {
      throw AppError.badRequest('You can review the shop after the order is delivered and paid');
    }
    if (order.reviews.length > 0) throw AppError.conflict('You already reviewed this order');

    const created = await prisma.$transaction(async (tx) => {
      const review = await tx.review.create({
        data: {
          shopId: order.shopId,
          customerId: userId,
          orderId: order.id,
          rating: input.rating,
          comment: input.comment?.trim() || null,
        },
        include: reviewInclude,
      });
      await refreshShopRating(tx, order.shopId);
      return review;
    });

    await recordAudit({ actorId: userId, shopId: order.shopId, action: 'review.create', entityType: 'Review', entityId: created.id, metadata: { rating: input.rating } });
    return serializeReview(created);
  },

  async listForOwner(userId: string) {
    const shop = await shopService.getOwnedShop(userId);
    const rows = await prisma.review.findMany({ where: { shopId: shop.id }, include: reviewInclude, orderBy: { createdAt: 'desc' }, take: 100 });
    return rows.map(serializeReview);
  },

  async replyForOwner(userId: string, reviewId: string, reply: string | null) {
    const shop = await shopService.getOwnedShop(userId);
    const review = await prisma.review.findFirst({ where: { id: reviewId, shopId: shop.id }, select: { id: true } });
    if (!review) throw AppError.notFound('Review not found');
    const text = reply?.trim() || null;
    const updated = await prisma.review.update({
      where: { id: review.id },
      data: { ownerReply: text, ownerReplyAt: text ? new Date() : null },
      include: reviewInclude,
    });
    return serializeReview(updated);
  },
};
