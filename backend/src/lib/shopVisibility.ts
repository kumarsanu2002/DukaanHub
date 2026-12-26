import type { Prisma } from '@prisma/client';

type PlanDates = { status: string; endsAt: Date | null; graceEndsAt: Date | null };

/**
 * True while a shop plan has not expired. ACTIVE and PAST_DUE stay usable
 * until the end date plus the grace period. A shop without any plan row is
 * not usable, because a paid plan is required before the shop goes live and
 * before it can add products or staff.
 */
export function isPlanUsable(sub: PlanDates | null | undefined, now = new Date()): boolean {
  if (!sub) return false;
  if (sub.status !== 'ACTIVE' && sub.status !== 'PAST_DUE') return false;
  if (sub.graceEndsAt && sub.graceEndsAt.getTime() > now.getTime()) return true;
  return Boolean(sub.endsAt && sub.endsAt.getTime() > now.getTime());
}

/**
 * Shops that customers can see: approved, not deleted, and with an active,
 * unpaid-grace or grace-period plan. A shop without a plan stays hidden even
 * after admin approval. An expired or cancelled plan hides the shop. Nothing
 * is deleted, and the shop appears again as soon as a new plan is active.
 */
export function publicShopVisibility(now = new Date()): Prisma.ShopWhereInput {
  return {
    status: 'APPROVED',
    deletedAt: null,
    subscription: {
      is: {
        status: { in: ['ACTIVE', 'PAST_DUE'] },
        OR: [{ graceEndsAt: { gt: now } }, { graceEndsAt: null, endsAt: { gt: now } }],
      },
    },
  };
}

/** Adds the public visibility rule to a caller's shop filter. */
export function publicShopWhere(where: Prisma.ShopWhereInput = {}, now = new Date()): Prisma.ShopWhereInput {
  return { AND: [where, publicShopVisibility(now)] };
}
