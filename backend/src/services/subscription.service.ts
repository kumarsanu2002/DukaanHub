import {
  Prisma,
  type PlanInterval,
  type ShopSubscription,
  type SubscriptionPaymentMethod,
  type SubscriptionPaymentStatus,
  type SubscriptionStatus,
} from '@prisma/client';
import { env } from '../config/env';
import { AppError } from '../lib/errors';
import { buildPaginationMeta } from '../lib/http';
import { prisma } from '../lib/prisma';
import { recordAudit } from './audit.service';
import { notificationService } from './notification.service';
import { razorpayService, type RazorpayPayment, type RazorpayWebhookEvent } from './razorpay.service';
import type { RazorpayVerifyInput } from '../validators/subscription.schema';

const DAY_MS = 24 * 60 * 60 * 1000;

type PlanShape = {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  priceMonthly: Prisma.Decimal;
  priceYearly: Prisma.Decimal;
  billingCycle: PlanInterval;
  productLimit: number | null;
  staffLimit: number | null;
  features: Prisma.JsonValue;
  isPopular: boolean;
};

type SubLike = { status: SubscriptionStatus; endsAt: Date | null; graceEndsAt: Date | null };

export type EffectiveStatus = 'PENDING' | 'ACTIVE' | 'GRACE' | 'EXPIRED' | 'CANCELLED';

/**
 * The status a person sees. ACTIVE runs until endsAt, then the grace period
 * runs until graceEndsAt, and after that the plan is EXPIRED. The stored row
 * catches up through sweep().
 */
export function effectiveStatus(sub: SubLike, now = new Date()): EffectiveStatus {
  const inGrace = Boolean(sub.graceEndsAt && sub.graceEndsAt.getTime() > now.getTime());
  if (sub.status === 'ACTIVE') {
    if (!sub.endsAt || sub.endsAt.getTime() > now.getTime()) return 'ACTIVE';
    return inGrace ? 'GRACE' : 'EXPIRED';
  }
  if (sub.status === 'PAST_DUE') return inGrace ? 'GRACE' : 'EXPIRED';
  return sub.status;
}

/**
 * Plan access for product and staff creation. A shop in its grace period
 * keeps its plan limits. Without a subscription, or with an ended plan,
 * `usable` is false and product and staff creation is blocked.
 */
type AccessPlan = { name: string; productLimit?: number | null; staffLimit?: number | null };

export function planAccess(sub: (SubLike & { plan: AccessPlan }) | null, now = new Date()) {
  if (!sub) return { status: null, usable: false, planName: null, productLimit: null, staffLimit: null };
  const status = effectiveStatus(sub, now);
  const usable = status === 'ACTIVE' || status === 'GRACE';
  return {
    status,
    usable,
    planName: sub.plan.name,
    productLimit: usable ? (sub.plan.productLimit ?? null) : null,
    staffLimit: usable ? (sub.plan.staffLimit ?? null) : null,
  };
}

function addMonths(date: Date, months: number) {
  const next = new Date(date.getTime());
  const day = next.getUTCDate();
  next.setUTCDate(1);
  next.setUTCMonth(next.getUTCMonth() + months);
  const lastDay = new Date(Date.UTC(next.getUTCFullYear(), next.getUTCMonth() + 1, 0)).getUTCDate();
  next.setUTCDate(Math.min(day, lastDay));
  return next;
}

function daysLeft(date: Date | null, now: Date) {
  if (!date) return null;
  return Math.max(0, Math.ceil((date.getTime() - now.getTime()) / DAY_MS));
}

function serializePlan(plan: PlanShape) {
  return {
    id: plan.id,
    name: plan.name,
    slug: plan.slug,
    description: plan.description,
    priceMonthly: Number(plan.priceMonthly),
    priceYearly: Number(plan.priceYearly),
    billingCycle: plan.billingCycle,
    productLimit: plan.productLimit,
    staffLimit: plan.staffLimit,
    features: Array.isArray(plan.features) ? plan.features : [],
    isPopular: plan.isPopular,
  };
}

function serializeSubscription(sub: ShopSubscription & { plan: PlanShape }, now = new Date()) {
  return {
    id: sub.id,
    status: effectiveStatus(sub, now),
    storedStatus: sub.status,
    billingCycle: sub.billingCycle,
    amount: Number(sub.amount),
    startsAt: sub.startsAt,
    endsAt: sub.endsAt,
    graceEndsAt: sub.graceEndsAt,
    daysLeft: daysLeft(sub.endsAt, now),
    graceDaysLeft: daysLeft(sub.graceEndsAt, now),
    paymentRef: sub.paymentRef,
    paymentProofUrl: sub.paymentProofUrl,
    submittedAt: sub.submittedAt,
    verifiedAt: sub.verifiedAt,
    rejectionReason: sub.rejectionReason,
    plan: serializePlan(sub.plan),
  };
}

type PaymentRow = {
  id: string;
  shopId: string;
  planId: string;
  billingCycle: PlanInterval;
  amount: Prisma.Decimal;
  method: SubscriptionPaymentMethod;
  gatewayOrderId: string | null;
  gatewayPaymentId: string | null;
  paymentRef: string | null;
  proofUrl: string | null;
  status: SubscriptionPaymentStatus;
  submittedAt: Date;
  reviewedAt: Date | null;
  rejectionReason: string | null;
  periodStartsAt: Date | null;
  periodEndsAt: Date | null;
  plan: { name: string; slug: string };
};

function serializePayment(row: PaymentRow) {
  return {
    id: row.id,
    shopId: row.shopId,
    plan: { id: row.planId, name: row.plan.name, slug: row.plan.slug },
    billingCycle: row.billingCycle,
    amount: Number(row.amount),
    method: row.method,
    gatewayPaymentId: row.gatewayPaymentId,
    paymentRef: row.paymentRef,
    proofUrl: row.proofUrl,
    status: row.status,
    submittedAt: row.submittedAt,
    reviewedAt: row.reviewedAt,
    rejectionReason: row.rejectionReason,
    periodStartsAt: row.periodStartsAt,
    periodEndsAt: row.periodEndsAt,
  };
}

function graceDays() {
  return env.SUBSCRIPTION_GRACE_DAYS;
}

const paymentInclude = { plan: { select: { name: true, slug: true } } } as const;

/**
 * Owns every rule for a shop plan: plan listings, manual (legacy) payment
 * approval, Razorpay order creation, signature verification, webhooks and the
 * expiry sweep. The shop is always resolved from the session owner.
 */
export const subscriptionService = {
  async listPlans() {
    const plans = await prisma.subscriptionPlan.findMany({
      where: { isActive: true },
      orderBy: [{ sortOrder: 'asc' }, { priceMonthly: 'asc' }],
    });

    return plans.map(serializePlan);
  },

  /**
   * Moves stored rows forward: ACTIVE to PAST_DUE when the period ends, and
   * PAST_DUE to EXPIRED when the grace period ends. Each move notifies the
   * shop owner once, because the row only changes status on the first sweep.
   */
  async sweep(now = new Date()) {
    const ending = await prisma.shopSubscription.findMany({
      where: { status: 'ACTIVE', endsAt: { lte: now } },
      include: { shop: { select: { ownerId: true, name: true } }, plan: { select: { name: true } } },
    });

    for (const sub of ending) {
      const graceEndsAt = sub.graceEndsAt ?? new Date((sub.endsAt?.getTime() ?? now.getTime()) + graceDays() * DAY_MS);
      await prisma.shopSubscription.updateMany({
        where: { id: sub.id, status: 'ACTIVE' },
        data: { status: 'PAST_DUE', graceEndsAt },
      });
      if (graceEndsAt.getTime() > now.getTime()) {
        await notificationService.notify({
          userIds: [sub.shop.ownerId],
          type: 'subscription.grace',
          title: 'Your plan is in the grace period',
          body: `${sub.plan.name} for ${sub.shop.name} ended. Renew before ${graceEndsAt.toDateString()} to keep your shop visible and keep your plan limits.`,
          data: { shopId: sub.shopId },
          push: { title: 'Plan grace period', body: `${sub.plan.name} needs a renewal`, url: '/dashboard/subscription' },
        });
      }
    }

    const lapsing = await prisma.shopSubscription.findMany({
      where: { status: 'PAST_DUE', graceEndsAt: { lte: now } },
      include: { shop: { select: { ownerId: true, name: true } }, plan: { select: { name: true } } },
    });

    for (const sub of lapsing) {
      const changed = await prisma.shopSubscription.updateMany({
        where: { id: sub.id, status: 'PAST_DUE' },
        data: { status: 'EXPIRED' },
      });
      if (changed.count > 0) {
        await notificationService.notify({
          userIds: [sub.shop.ownerId],
          type: 'subscription.expired',
          title: 'Your plan has expired',
          body: `${sub.plan.name} for ${sub.shop.name} has ended. Your shop is hidden from customers until you choose a plan. Your products and orders are safe.`,
          data: { shopId: sub.shopId },
          push: { title: 'Plan expired', body: 'Your shop is hidden. Renew to show it again', url: '/dashboard/subscription' },
        });
      }
    }

    return { movedToGrace: ending.length, expired: lapsing.length };
  },

  async getMySubscription(userId: string) {
    await this.sweep();
    const shop = await prisma.shop.findFirst({
      where: { ownerId: userId, deletedAt: null },
      select: { id: true, name: true, subscription: { include: { plan: true } } },
    });
    if (!shop) throw AppError.notFound('You do not have a shop yet');

    const now = new Date();
    // Unfinished Razorpay checkouts are not shown as payments; only completed
    // or legacy manual rows appear in the history.
    const payments = await prisma.subscriptionPayment.findMany({
      where: { shopId: shop.id, NOT: { method: 'RAZORPAY', status: 'PENDING' } },
      include: paymentInclude,
      orderBy: { submittedAt: 'desc' },
      take: 10,
    });
    const pending = await prisma.subscriptionPayment.findFirst({
      where: { shopId: shop.id, status: 'PENDING', method: 'MANUAL' },
      include: paymentInclude,
      orderBy: { submittedAt: 'desc' },
    });

    return {
      shopId: shop.id,
      shopName: shop.name,
      graceDays: graceDays(),
      gateway: { enabled: razorpayService.isConfigured() },
      subscription: shop.subscription ? serializeSubscription(shop.subscription, now) : null,
      pendingPayment: pending ? serializePayment(pending) : null,
      payments: payments.map(serializePayment),
    };
  },

  /**
   * Creates a Razorpay order for a plan. The plan price and billing cycle come
   * from the database; the shop comes from the session owner.
   */
  async createRazorpayOrder(
    userId: string,
    planId: string,
    context: { ip?: string; userAgent?: string },
  ) {
    if (!razorpayService.isConfigured()) {
      throw new AppError(503, 'PAYMENT_GATEWAY_NOT_CONFIGURED', 'Online plan payments are not set up yet.');
    }

    const shop = await prisma.shop.findFirst({
      where: { ownerId: userId, deletedAt: null },
      select: { id: true, name: true },
    });
    if (!shop) throw AppError.notFound('You do not have a shop yet');

    const plan = await prisma.subscriptionPlan.findFirst({ where: { id: planId, isActive: true } });
    if (!plan) throw AppError.badRequest('Choose an available plan');

    const pendingManual = await prisma.subscriptionPayment.findFirst({
      where: { shopId: shop.id, status: 'PENDING', method: 'MANUAL' },
      select: { id: true },
    });
    if (pendingManual) throw AppError.conflict('The platform team is still checking your last payment');

    const owner = await prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: { fullName: true, email: true, phone: true },
    });

    // Each plan has one fixed cycle. The server takes the cycle from the plan
    // and never from the request, so the amount and period match the plan.
    const billingCycle = plan.billingCycle;
    const amount = billingCycle === 'YEARLY' ? Number(plan.priceYearly) : Number(plan.priceMonthly);
    const amountPaise = Math.round(amount * 100);

    const payment = await prisma.subscriptionPayment.create({
      data: {
        shopId: shop.id,
        planId: plan.id,
        billingCycle,
        amount,
        status: 'PENDING',
        method: 'RAZORPAY',
        submittedById: userId,
      },
    });

    let order;
    try {
      order = await razorpayService.createOrder({
        amountPaise,
        receipt: payment.id,
        notes: { paymentId: payment.id, shopId: shop.id, planId: plan.id, billingCycle },
      });
    } catch (error) {
      // Nothing was sent to Razorpay, so remove the empty attempt.
      await prisma.subscriptionPayment.deleteMany({ where: { id: payment.id, gatewayOrderId: null } });
      throw error;
    }

    await prisma.subscriptionPayment.update({ where: { id: payment.id }, data: { gatewayOrderId: order.id } });

    await recordAudit({
      actorId: userId,
      shopId: shop.id,
      action: 'subscription.gateway.order',
      entityType: 'SubscriptionPayment',
      entityId: payment.id,
      metadata: { plan: plan.slug, billingCycle, amount, orderId: order.id },
      ip: context.ip,
      userAgent: context.userAgent,
    });

    return {
      orderId: order.id,
      amount: amountPaise,
      currency: 'INR',
      keyId: razorpayService.keyId(),
      planName: plan.name,
      billingCycle,
      prefill: { name: owner.fullName, email: owner.email, contact: owner.phone ?? '' },
    };
  },

  /**
   * Confirms a Razorpay Checkout result. The order is looked up in the signed-in
   * owner's own payments, the signature is checked against the stored order id,
   * and the payment is then fetched from Razorpay so the amount and status are
   * verified on the server, not trusted from the browser.
   */
  async verifyRazorpayPayment(
    userId: string,
    input: RazorpayVerifyInput,
    context: { ip?: string; userAgent?: string },
  ) {
    if (!razorpayService.isConfigured()) {
      throw new AppError(503, 'PAYMENT_GATEWAY_NOT_CONFIGURED', 'Online plan payments are not set up yet.');
    }

    const payment = await prisma.subscriptionPayment.findFirst({
      where: {
        gatewayOrderId: input.razorpayOrderId,
        method: 'RAZORPAY',
        shop: { ownerId: userId, deletedAt: null },
      },
      select: { id: true, gatewayOrderId: true },
    });
    if (!payment || !payment.gatewayOrderId) throw AppError.notFound('Payment request not found');

    const signatureOk = razorpayService.verifyCheckoutSignature({
      orderId: payment.gatewayOrderId,
      paymentId: input.razorpayPaymentId,
      signature: input.razorpaySignature,
    });
    if (!signatureOk) throw AppError.badRequest('The payment signature is not valid');

    const gatewayPayment = await razorpayService.fetchPayment(input.razorpayPaymentId);
    await assertGatewayPayment(payment.id, gatewayPayment);

    if (gatewayPayment.status === 'authorized') {
      await razorpayService.capturePayment({
        paymentId: gatewayPayment.id,
        amountPaise: gatewayPayment.amount,
        currency: gatewayPayment.currency,
      });
    } else if (gatewayPayment.status !== 'captured') {
      throw AppError.badRequest('The payment is not complete yet');
    }

    return activateGatewayPayment(payment.id, gatewayPayment.id, context);
  },

  /**
   * Razorpay webhook. The raw body signature is checked first, then the payment
   * is matched by the Razorpay order id stored in our own row. Duplicate
   * deliveries are safe: activation only happens on the first claim.
   */
  async handleRazorpayWebhook(payload: RazorpayWebhookEvent, rawBody: Buffer | undefined, signature: string | undefined) {
    if (!razorpayService.webhookConfigured()) {
      throw new AppError(503, 'PAYMENT_GATEWAY_NOT_CONFIGURED', 'Razorpay webhooks are not set up yet.');
    }
    if (!rawBody || !signature || !razorpayService.verifyWebhookSignature(rawBody, signature)) {
      throw AppError.badRequest('Invalid webhook signature');
    }

    if (payload.event !== 'payment.captured' && payload.event !== 'order.paid') {
      return { received: true, processed: false };
    }

    const entity = payload.payload?.payment?.entity;
    if (!entity?.id || !entity.order_id) return { received: true, processed: false };

    const payment = await prisma.subscriptionPayment.findFirst({
      where: { gatewayOrderId: entity.order_id, method: 'RAZORPAY' },
      select: { id: true, shopId: true, amount: true, status: true },
    });
    if (!payment) return { received: true, processed: false };
    if (payment.status === 'APPROVED') return { received: true, processed: true };

    const expectedPaise = Math.round(Number(payment.amount) * 100);
    if (entity.amount !== expectedPaise || entity.currency !== 'INR') {
      throw AppError.badRequest('The paid amount does not match the plan price');
    }
    if (entity.status !== 'captured' && entity.status !== 'authorized') {
      return { received: true, processed: false };
    }

    await activateGatewayPayment(payment.id, entity.id, {});
    return { received: true, processed: true };
  },

  async listPayments(input: {
    status?: SubscriptionPaymentStatus;
    page: number;
    perPage: number;
    skip: number;
    take: number;
  }) {
    await this.sweep();
    const where = input.status ? { status: input.status } : {};
    const [total, rows] = await Promise.all([
      prisma.subscriptionPayment.count({ where }),
      prisma.subscriptionPayment.findMany({
        where,
        include: {
          ...paymentInclude,
          shop: { select: { id: true, name: true, slug: true, owner: { select: { fullName: true, email: true } } } },
        },
        orderBy: [{ status: 'asc' }, { submittedAt: 'desc' }],
        skip: input.skip,
        take: input.take,
      }),
    ]);

    return {
      items: rows.map((row) => ({ ...serializePayment(row), shop: row.shop })),
      meta: buildPaginationMeta(input.page, input.perPage, total),
    };
  },

  /** Legacy manual payment approval. Razorpay payments activate automatically. */
  async approvePayment(adminId: string, paymentId: string, context: { ip?: string; userAgent?: string }) {
    const payment = await prisma.subscriptionPayment.findUnique({
      where: { id: paymentId },
      include: {
        plan: true,
        shop: { select: { id: true, name: true, ownerId: true, subscription: true } },
      },
    });
    if (!payment) throw AppError.notFound('Payment request not found');
    if (payment.method !== 'MANUAL') {
      throw AppError.conflict('Razorpay payments are confirmed automatically and cannot be approved by hand');
    }
    if (payment.status !== 'PENDING') throw AppError.conflict('This payment request is already reviewed');

    const now = new Date();
    const existing = payment.shop.subscription;
    const currentEnds = existing && (existing.status === 'ACTIVE' || existing.status === 'PAST_DUE') ? existing.endsAt : null;
    // A renewal during an active period adds to the end date. Anything else starts today.
    const startsAt = currentEnds && currentEnds.getTime() > now.getTime() ? currentEnds : now;
    const endsAt = addMonths(startsAt, payment.plan.billingCycle === 'YEARLY' ? 12 : 1);
    const graceEndsAt = new Date(endsAt.getTime() + graceDays() * DAY_MS);

    const updated = await prisma.$transaction(async (tx) => {
      const claimed = await tx.subscriptionPayment.updateMany({
        where: { id: payment.id, status: 'PENDING' },
        data: {
          status: 'APPROVED',
          reviewedById: adminId,
          reviewedAt: now,
          rejectionReason: null,
          periodStartsAt: startsAt,
          periodEndsAt: endsAt,
        },
      });
      if (claimed.count === 0) throw AppError.conflict('This payment request is already reviewed');

      await tx.shopSubscription.upsert({
        where: { shopId: payment.shopId },
        update: {
          planId: payment.planId,
          status: 'ACTIVE',
          billingCycle: payment.billingCycle,
          startsAt,
          endsAt,
          graceEndsAt,
          amount: payment.amount,
          paymentRef: payment.paymentRef,
          paymentProofUrl: payment.proofUrl,
          submittedAt: payment.submittedAt,
          verifiedAt: now,
          verifiedById: adminId,
          rejectionReason: null,
        },
        create: {
          shopId: payment.shopId,
          planId: payment.planId,
          status: 'ACTIVE',
          billingCycle: payment.billingCycle,
          startsAt,
          endsAt,
          graceEndsAt,
          amount: payment.amount,
          paymentRef: payment.paymentRef,
          paymentProofUrl: payment.proofUrl,
          submittedAt: payment.submittedAt,
          verifiedAt: now,
          verifiedById: adminId,
        },
      });

      return tx.subscriptionPayment.findUniqueOrThrow({
        where: { id: payment.id },
        include: paymentInclude,
      });
    });

    await recordAudit({
      actorId: adminId,
      shopId: payment.shopId,
      action: 'subscription.payment.approve',
      entityType: 'SubscriptionPayment',
      entityId: payment.id,
      metadata: { plan: payment.plan.slug, startsAt, endsAt },
      ip: context.ip,
      userAgent: context.userAgent,
    });

    await notificationService.notify({
      userIds: [payment.shop.ownerId],
      type: 'subscription.approved',
      title: 'Your plan is active',
      body: `${payment.plan.name} is active for ${payment.shop.name} until ${endsAt.toDateString()}.`,
      data: { shopId: payment.shopId, paymentId: payment.id },
      push: { title: 'Plan activated', body: `${payment.plan.name} · until ${endsAt.toDateString()}`, url: '/dashboard/subscription' },
    });

    return serializePayment(updated);
  },

  /** Legacy manual payment rejection. Razorpay payments are never rejected by hand. */
  async rejectPayment(
    adminId: string,
    paymentId: string,
    reason: string,
    context: { ip?: string; userAgent?: string },
  ) {
    const payment = await prisma.subscriptionPayment.findUnique({
      where: { id: paymentId },
      include: { plan: { select: { name: true, slug: true } }, shop: { select: { ownerId: true, name: true } } },
    });
    if (!payment) throw AppError.notFound('Payment request not found');
    if (payment.method !== 'MANUAL') {
      throw AppError.conflict('Razorpay payments are confirmed automatically and cannot be rejected by hand');
    }
    if (payment.status !== 'PENDING') throw AppError.conflict('This payment request is already reviewed');

    const claimed = await prisma.subscriptionPayment.updateMany({
      where: { id: payment.id, status: 'PENDING' },
      data: { status: 'REJECTED', reviewedById: adminId, reviewedAt: new Date(), rejectionReason: reason.trim() },
    });
    if (claimed.count === 0) throw AppError.conflict('This payment request is already reviewed');

    await recordAudit({
      actorId: adminId,
      shopId: payment.shopId,
      action: 'subscription.payment.reject',
      entityType: 'SubscriptionPayment',
      entityId: payment.id,
      metadata: { reason: reason.trim() },
      ip: context.ip,
      userAgent: context.userAgent,
    });

    await notificationService.notify({
      userIds: [payment.shop.ownerId],
      type: 'subscription.rejected',
      title: 'Plan payment needs another look',
      body: `${reason.trim()} Please send the payment again.`,
      data: { shopId: payment.shopId, paymentId: payment.id },
      push: { title: 'Plan payment rejected', body: reason.trim(), url: '/dashboard/subscription' },
    });

    return serializePayment(
      await prisma.subscriptionPayment.findUniqueOrThrow({
        where: { id: payment.id },
        include: paymentInclude,
      }),
    );
  },

  async adminShopDetail(shopId: string) {
    await this.sweep();
    const shop = await prisma.shop.findFirst({
      where: { id: shopId, deletedAt: null },
      include: {
        owner: { select: { id: true, fullName: true, email: true, phone: true, isActive: true } },
        categories: { include: { category: { select: { id: true, name: true, slug: true } } } },
        subscription: { include: { plan: true } },
        subscriptionPayments: {
          include: paymentInclude,
          orderBy: { submittedAt: 'desc' },
          take: 5,
        },
        _count: { select: { products: { where: { deletedAt: null } }, orders: true, staff: { where: { isActive: true } } } },
      },
    });
    if (!shop) throw AppError.notFound('Shop not found');

    const now = new Date();
    const { categories, subscription, subscriptionPayments, _count, ...rest } = shop;
    return {
      ...rest,
      categories: categories.map((entry) => entry.category),
      subscription: subscription ? serializeSubscription(subscription, now) : null,
      payments: subscriptionPayments.map(serializePayment),
      counts: { products: _count.products, orders: _count.orders, staff: _count.staff },
    };
  },

  async adminUpdateShopFlags(
    actorId: string,
    shopId: string,
    input: { isFeatured?: boolean; isVerified?: boolean },
    context: { ip?: string; userAgent?: string },
  ) {
    const shop = await prisma.shop.findFirst({ where: { id: shopId, deletedAt: null }, select: { id: true } });
    if (!shop) throw AppError.notFound('Shop not found');

    const updated = await prisma.shop.update({
      where: { id: shop.id },
      data: {
        ...(input.isFeatured !== undefined ? { isFeatured: input.isFeatured } : {}),
        ...(input.isVerified !== undefined ? { isVerified: input.isVerified } : {}),
      },
      select: { id: true, name: true, slug: true, status: true, isFeatured: true, isVerified: true },
    });

    await recordAudit({
      actorId,
      shopId: shop.id,
      action: 'admin.shop.flags',
      entityType: 'Shop',
      entityId: shop.id,
      metadata: { ...input },
      ip: context.ip,
      userAgent: context.userAgent,
    });

    return updated;
  },
};

/** Checks a Razorpay payment against our own row: same order, same amount, INR. */
async function assertGatewayPayment(paymentId: string, gatewayPayment: RazorpayPayment) {
  const payment = await prisma.subscriptionPayment.findUnique({ where: { id: paymentId } });
  if (!payment || payment.method !== 'RAZORPAY') throw AppError.notFound('Payment request not found');
  if (gatewayPayment.order_id !== payment.gatewayOrderId) {
    throw AppError.badRequest('The payment does not belong to this order');
  }
  const expectedPaise = Math.round(Number(payment.amount) * 100);
  if (gatewayPayment.amount !== expectedPaise || gatewayPayment.currency !== 'INR') {
    throw AppError.badRequest('The paid amount does not match the plan price');
  }
  return payment;
}

/**
 * Turns a verified Razorpay payment into an active plan. The conditional claim
 * (PENDING/CANCELLED to APPROVED) makes verification and the webhook race-safe:
 * only the first one extends the plan, later calls just return the same row.
 */
async function activateGatewayPayment(
  paymentId: string,
  gatewayPaymentId: string,
  context: { ip?: string; userAgent?: string },
) {
  const payment = await prisma.subscriptionPayment.findUnique({
    where: { id: paymentId },
    include: {
      plan: true,
      shop: { select: { id: true, name: true, ownerId: true, subscription: true } },
    },
  });
  if (!payment) throw AppError.notFound('Payment request not found');
  if (payment.method !== 'RAZORPAY') throw AppError.conflict('This payment request is not a Razorpay payment');

  if (payment.status === 'APPROVED') {
    return serializePayment(
      await prisma.subscriptionPayment.findUniqueOrThrow({ where: { id: payment.id }, include: paymentInclude }),
    );
  }

  const now = new Date();
  const existing = payment.shop.subscription;
  const currentEnds = existing && (existing.status === 'ACTIVE' || existing.status === 'PAST_DUE') ? existing.endsAt : null;
  // A renewal during an active period adds to the end date. Anything else starts today.
  const startsAt = currentEnds && currentEnds.getTime() > now.getTime() ? currentEnds : now;
  const endsAt = addMonths(startsAt, payment.plan.billingCycle === 'YEARLY' ? 12 : 1);
  const graceEndsAt = new Date(endsAt.getTime() + graceDays() * DAY_MS);

  const result = await prisma.$transaction(async (tx) => {
    const claimed = await tx.subscriptionPayment.updateMany({
      where: { id: payment.id, status: { in: ['PENDING', 'CANCELLED'] } },
      data: {
        status: 'APPROVED',
        gatewayPaymentId,
        reviewedAt: now,
        rejectionReason: null,
        periodStartsAt: startsAt,
        periodEndsAt: endsAt,
      },
    });

    if (claimed.count === 0) {
      const current = await tx.subscriptionPayment.findUniqueOrThrow({
        where: { id: payment.id },
        include: paymentInclude,
      });
      if (current.status === 'APPROVED') return { row: current, activated: false };
      throw AppError.conflict('This payment request is already closed');
    }

    await tx.shopSubscription.upsert({
      where: { shopId: payment.shopId },
      update: {
        planId: payment.planId,
        status: 'ACTIVE',
        billingCycle: payment.billingCycle,
        startsAt,
        endsAt,
        graceEndsAt,
        amount: payment.amount,
        paymentRef: gatewayPaymentId,
        paymentProofUrl: null,
        submittedAt: payment.submittedAt,
        verifiedAt: now,
        verifiedById: null,
        rejectionReason: null,
      },
      create: {
        shopId: payment.shopId,
        planId: payment.planId,
        status: 'ACTIVE',
        billingCycle: payment.billingCycle,
        startsAt,
        endsAt,
        graceEndsAt,
        amount: payment.amount,
        paymentRef: gatewayPaymentId,
        submittedAt: payment.submittedAt,
        verifiedAt: now,
      },
    });

    const row = await tx.subscriptionPayment.findUniqueOrThrow({
      where: { id: payment.id },
      include: paymentInclude,
    });
    return { row, activated: true };
  });

  if (result.activated) {
    await recordAudit({
      actorId: payment.shop.ownerId,
      shopId: payment.shopId,
      action: 'subscription.payment.razorpay',
      entityType: 'SubscriptionPayment',
      entityId: payment.id,
      metadata: {
        plan: payment.plan.slug,
        orderId: payment.gatewayOrderId,
        paymentId: gatewayPaymentId,
        amount: Number(payment.amount),
        startsAt,
        endsAt,
      },
      ip: context.ip,
      userAgent: context.userAgent,
    });

    await notificationService.notify({
      userIds: [payment.shop.ownerId],
      type: 'subscription.approved',
      title: 'Your plan is active',
      body: `${payment.plan.name} is active for ${payment.shop.name} until ${endsAt.toDateString()}.`,
      data: { shopId: payment.shopId, paymentId: payment.id },
      push: { title: 'Plan activated', body: `${payment.plan.name} · until ${endsAt.toDateString()}`, url: '/dashboard/subscription' },
    });
  }

  return serializePayment(result.row);
}
