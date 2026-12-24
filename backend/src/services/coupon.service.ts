import type { Coupon, Prisma } from '@prisma/client';
import { AppError } from '../lib/errors';
import { prisma } from '../lib/prisma';
import { shopService } from './shop.service';
import type { CouponInput, UpdateCouponInput } from '../validators/coupon.schema';

const round2 = (value: number) => Math.round(value * 100) / 100;

export function serializeCoupon(coupon: Coupon) {
  return {
    id: coupon.id,
    code: coupon.code,
    type: coupon.type,
    value: Number(coupon.value),
    minOrderAmount: coupon.minOrderAmount !== null ? Number(coupon.minOrderAmount) : null,
    maxUses: coupon.maxUses,
    usedCount: coupon.usedCount,
    startsAt: coupon.startsAt,
    endsAt: coupon.endsAt,
    isActive: coupon.isActive,
    createdAt: coupon.createdAt,
  };
}

/** Checks a coupon for a shop and subtotal, and returns the rupee discount. */
export function couponDiscount(coupon: Coupon, subtotal: number, now = new Date()) {
  if (!coupon.isActive) throw AppError.badRequest('This coupon is not active');
  if (coupon.startsAt && coupon.startsAt.getTime() > now.getTime()) throw AppError.badRequest('This coupon is not active yet');
  if (coupon.endsAt && coupon.endsAt.getTime() < now.getTime()) throw AppError.badRequest('This coupon has ended');
  if (coupon.maxUses !== null && coupon.usedCount >= coupon.maxUses) throw AppError.badRequest('This coupon has reached its limit');
  if (coupon.minOrderAmount !== null && subtotal < Number(coupon.minOrderAmount)) {
    throw AppError.badRequest(`This coupon needs a minimum order of ₹${Number(coupon.minOrderAmount).toFixed(2)}`);
  }
  const raw = coupon.type === 'PERCENT' ? (subtotal * Number(coupon.value)) / 100 : Number(coupon.value);
  return round2(Math.min(subtotal, Math.max(0, raw)));
}

export const couponService = {
  async resolve(shopId: string, code: string, subtotal: number) {
    const normalized = code.trim().toUpperCase();
    if (!normalized) return null;
    const coupon = await prisma.coupon.findUnique({ where: { shopId_code: { shopId, code: normalized } } });
    if (!coupon) throw AppError.badRequest('This coupon code is not valid for this shop');
    return { coupon, discount: couponDiscount(coupon, subtotal) };
  },

  async listForOwner(userId: string) {
    const shop = await shopService.getOwnedShop(userId);
    const rows = await prisma.coupon.findMany({ where: { shopId: shop.id }, orderBy: { createdAt: 'desc' } });
    return rows.map(serializeCoupon);
  },

  async createForOwner(userId: string, input: CouponInput) {
    const shop = await shopService.getOwnedShop(userId);
    const code = input.code.trim().toUpperCase();
    const existing = await prisma.coupon.findUnique({ where: { shopId_code: { shopId: shop.id, code } }, select: { id: true } });
    if (existing) throw AppError.conflict('You already have a coupon with this code');
    const created = await prisma.coupon.create({
      data: {
        shopId: shop.id,
        code,
        type: input.type,
        value: input.value,
        minOrderAmount: input.minOrderAmount ?? null,
        maxUses: input.maxUses ?? null,
        startsAt: input.startsAt ? new Date(input.startsAt) : null,
        endsAt: input.endsAt ? new Date(input.endsAt) : null,
        isActive: input.isActive ?? true,
      },
    });
    return serializeCoupon(created);
  },

  async updateForOwner(userId: string, couponId: string, input: UpdateCouponInput) {
    const shop = await shopService.getOwnedShop(userId);
    const coupon = await prisma.coupon.findFirst({ where: { id: couponId, shopId: shop.id } });
    if (!coupon) throw AppError.notFound('Coupon not found');
    const data: Prisma.CouponUpdateInput = {};
    if (input.code !== undefined) {
      const code = input.code.trim().toUpperCase();
      if (code !== coupon.code) {
        const clash = await prisma.coupon.findUnique({ where: { shopId_code: { shopId: shop.id, code } }, select: { id: true } });
        if (clash) throw AppError.conflict('You already have a coupon with this code');
        data.code = code;
      }
    }
    if (input.type !== undefined) data.type = input.type;
    if (input.value !== undefined) data.value = input.value;
    if (input.minOrderAmount !== undefined) data.minOrderAmount = input.minOrderAmount;
    if (input.maxUses !== undefined) data.maxUses = input.maxUses;
    if (input.startsAt !== undefined) data.startsAt = input.startsAt ? new Date(input.startsAt) : null;
    if (input.endsAt !== undefined) data.endsAt = input.endsAt ? new Date(input.endsAt) : null;
    if (input.isActive !== undefined) data.isActive = input.isActive;
    const updated = await prisma.coupon.update({ where: { id: coupon.id }, data });
    return serializeCoupon(updated);
  },

  /** Coupons are kept for past orders; removing one only switches it off. */
  async deactivateForOwner(userId: string, couponId: string) {
    const shop = await shopService.getOwnedShop(userId);
    const claimed = await prisma.coupon.updateMany({ where: { id: couponId, shopId: shop.id }, data: { isActive: false } });
    if (claimed.count === 0) throw AppError.notFound('Coupon not found');
  },
};
