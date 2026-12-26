import type { Prisma } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { shopService } from './shop.service';

const DAY_MS = 24 * 60 * 60 * 1000;
const EXCLUDED_STATUSES = ['REJECTED', 'CANCELLED'] as const;
const LAPSED_AFTER_DAYS = 60;

function startOfUtcDay(date: Date) {
  const copy = new Date(date.getTime());
  copy.setUTCHours(0, 0, 0, 0);
  return copy;
}

/** The window covers today and the days-1 days before it. The previous window is the same length just before it. */
function buildRange(days: number, now = new Date()) {
  const start = startOfUtcDay(new Date(now.getTime() - (days - 1) * DAY_MS));
  const prevEnd = start;
  const prevStart = new Date(start.getTime() - days * DAY_MS);
  return { start, end: now, prevStart, prevEnd };
}

function percentChange(current: number, previous: number) {
  if (previous === 0) return null;
  return Math.round(((current - previous) / previous) * 100);
}

/** Paid, non-cancelled orders for one shop or for one date window. */
function paidSalesWhere(extra: { shopId?: string; from: Date; to: Date }): Prisma.OrderWhereInput {
  return {
    ...(extra.shopId ? { shopId: extra.shopId } : {}),
    paymentStatus: 'PAID',
    status: { notIn: [...EXCLUDED_STATUSES] },
    placedAt: { gte: extra.from, lte: extra.to },
  };
}

/** Customer counts for one shop. Only non-cancelled orders count; spend counts paid orders only. */
async function customerSummary(shopId: string, rangeStart: Date, now = new Date()) {
  const orders = await prisma.order.findMany({
    where: { shopId, status: { notIn: [...EXCLUDED_STATUSES] } },
    select: { customerId: true, total: true, paymentStatus: true, placedAt: true },
    orderBy: { placedAt: 'asc' },
  });

  const byCustomer = new Map<string, { orders: number; paidSpend: number; firstOrderAt: Date; lastOrderAt: Date }>();
  for (const order of orders) {
    const entry = byCustomer.get(order.customerId) ?? {
      orders: 0,
      paidSpend: 0,
      firstOrderAt: order.placedAt,
      lastOrderAt: order.placedAt,
    };
    entry.orders += 1;
    if (order.paymentStatus === 'PAID') entry.paidSpend += Number(order.total);
    if (order.placedAt < entry.firstOrderAt) entry.firstOrderAt = order.placedAt;
    if (order.placedAt > entry.lastOrderAt) entry.lastOrderAt = order.placedAt;
    byCustomer.set(order.customerId, entry);
  }

  const totalCustomers = byCustomer.size;
  let newCustomers = 0;
  let repeatCustomers = 0;
  let lapsedCustomers = 0;
  let totalPaidSpend = 0;
  const lapsedBefore = now.getTime() - LAPSED_AFTER_DAYS * DAY_MS;

  for (const entry of byCustomer.values()) {
    if (entry.firstOrderAt.getTime() >= rangeStart.getTime()) newCustomers += 1;
    if (entry.orders >= 2) repeatCustomers += 1;
    if (entry.lastOrderAt.getTime() < lapsedBefore) lapsedCustomers += 1;
    totalPaidSpend += entry.paidSpend;
  }

  return {
    totalCustomers,
    newCustomers,
    repeatCustomers,
    repeatRate: totalCustomers > 0 ? Math.round((repeatCustomers / totalCustomers) * 100) : 0,
    lapsedCustomers,
    averageSpend: totalCustomers > 0 ? Math.round(totalPaidSpend / totalCustomers) : 0,
  };
}

export const analyticsService = {
  /** Owner overview. The shop is always resolved from the signed-in owner. */
  async ownerOverview(userId: string, days: number) {
    const shop = await shopService.getOwnedShop(userId);
    const range = buildRange(days);

    const [current, previous, placed, pending, customerStats] = await Promise.all([
      prisma.order.aggregate({
        where: paidSalesWhere({ shopId: shop.id, from: range.start, to: range.end }),
        _sum: { total: true },
        _count: { _all: true },
      }),
      prisma.order.aggregate({
        where: paidSalesWhere({ shopId: shop.id, from: range.prevStart, to: range.prevEnd }),
        _sum: { total: true },
        _count: { _all: true },
      }),
      prisma.order.groupBy({
        by: ['status'],
        where: { shopId: shop.id, placedAt: { gte: range.start, lte: range.end } },
        _count: { _all: true },
      }),
      prisma.order.aggregate({
        where: {
          shopId: shop.id,
          placedAt: { gte: range.start, lte: range.end },
          paymentStatus: 'VERIFICATION_PENDING',
          status: { notIn: [...EXCLUDED_STATUSES] },
        },
        _sum: { total: true },
        _count: { _all: true },
      }),
      customerSummary(shop.id, range.start),
    ]);

    const total = Number(current._sum.total ?? 0);
    const prevTotal = Number(previous._sum.total ?? 0);
    const paidOrders = current._count._all;

    return {
      days,
      range: { from: range.start, to: range.end },
      sales: {
        total,
        previousTotal: prevTotal,
        changePercent: percentChange(total, prevTotal),
        paidOrders,
        previousPaidOrders: previous._count._all,
        averageOrderValue: paidOrders > 0 ? Math.round(total / paidOrders) : 0,
      },
      orders: {
        placed: placed.reduce((sum, row) => sum + row._count._all, 0),
        byStatus: placed.map((row) => ({ status: row.status, count: row._count._all })),
        pendingPaymentCount: pending._count._all,
        pendingPaymentAmount: Number(pending._sum.total ?? 0),
      },
      customers: customerStats,
    };
  },

  /** Daily paid sales for the selected window. */
  async ownerSales(userId: string, days: number) {
    const shop = await shopService.getOwnedShop(userId);
    const range = buildRange(days);

    const orders = await prisma.order.findMany({
      where: paidSalesWhere({ shopId: shop.id, from: range.start, to: range.end }),
      select: { placedAt: true, total: true },
    });

    const buckets = new Map<string, { orders: number; sales: number }>();
    for (let index = 0; index < days; index += 1) {
      const day = new Date(range.start.getTime() + index * DAY_MS).toISOString().slice(0, 10);
      buckets.set(day, { orders: 0, sales: 0 });
    }
    for (const order of orders) {
      const key = startOfUtcDay(order.placedAt).toISOString().slice(0, 10);
      const bucket = buckets.get(key);
      if (bucket) {
        bucket.orders += 1;
        bucket.sales += Number(order.total);
      }
    }

    return {
      days,
      range: { from: range.start, to: range.end },
      points: Array.from(buckets.entries()).map(([date, value]) => ({ date, orders: value.orders, sales: value.sales })),
    };
  },

  /** Best-selling products from paid orders of the signed-in owner's shop. */
  async ownerTopProducts(userId: string, days: number, limit: number) {
    const shop = await shopService.getOwnedShop(userId);
    const range = buildRange(days);

    const grouped = await prisma.orderItem.groupBy({
      by: ['productId', 'productName'],
      where: { order: paidSalesWhere({ shopId: shop.id, from: range.start, to: range.end }) },
      _sum: { quantity: true, lineTotal: true },
      orderBy: [{ _sum: { lineTotal: 'desc' } }, { _sum: { quantity: 'desc' } }],
      take: limit,
    });

    return {
      days,
      items: grouped.map((row) => ({
        productId: row.productId,
        name: row.productName,
        units: row._sum.quantity ?? 0,
        revenue: Number(row._sum.lineTotal ?? 0),
      })),
    };
  },

  /** Customer insights for the signed-in owner's shop: totals, top buyers and lapsed buyers. */
  async ownerCustomers(userId: string, days: number, limit: number) {
    const shop = await shopService.getOwnedShop(userId);
    const range = buildRange(days);
    const now = new Date();
    const summary = await customerSummary(shop.id, range.start, now);

    const orders = await prisma.order.findMany({
      where: { shopId: shop.id, status: { notIn: [...EXCLUDED_STATUSES] } },
      select: {
        customerId: true,
        total: true,
        paymentStatus: true,
        placedAt: true,
        customer: { select: { id: true, fullName: true, email: true, phone: true } },
      },
      orderBy: { placedAt: 'asc' },
    });

    type Row = {
      id: string;
      fullName: string;
      email: string;
      phone: string | null;
      orders: number;
      paidSpend: number;
      firstOrderAt: Date;
      lastOrderAt: Date;
    };
    const byCustomer = new Map<string, Row>();
    for (const order of orders) {
      const row = byCustomer.get(order.customerId) ?? {
        id: order.customer.id,
        fullName: order.customer.fullName,
        email: order.customer.email,
        phone: order.customer.phone,
        orders: 0,
        paidSpend: 0,
        firstOrderAt: order.placedAt,
        lastOrderAt: order.placedAt,
      };
      row.orders += 1;
      if (order.paymentStatus === 'PAID') row.paidSpend += Number(order.total);
      if (order.placedAt < row.firstOrderAt) row.firstOrderAt = order.placedAt;
      if (order.placedAt > row.lastOrderAt) row.lastOrderAt = order.placedAt;
      byCustomer.set(order.customerId, row);
    }

    const all = Array.from(byCustomer.values());
    const lapsedBefore = now.getTime() - LAPSED_AFTER_DAYS * DAY_MS;
    const serialize = (row: Row) => ({
      id: row.id,
      fullName: row.fullName,
      email: row.email,
      phone: row.phone,
      orders: row.orders,
      paidSpend: row.paidSpend,
      firstOrderAt: row.firstOrderAt,
      lastOrderAt: row.lastOrderAt,
      isRepeat: row.orders >= 2,
      daysSinceLastOrder: Math.floor((now.getTime() - row.lastOrderAt.getTime()) / DAY_MS),
    });

    const topCustomers = [...all]
      .sort((a, b) => b.paidSpend - a.paidSpend || b.orders - a.orders || b.lastOrderAt.getTime() - a.lastOrderAt.getTime())
      .slice(0, limit)
      .map(serialize);
    const lapsed = all
      .filter((row) => row.lastOrderAt.getTime() < lapsedBefore)
      .sort((a, b) => b.paidSpend - a.paidSpend || a.lastOrderAt.getTime() - b.lastOrderAt.getTime())
      .slice(0, limit)
      .map(serialize);

    return {
      days,
      range: { from: range.start, to: now },
      lapsedAfterDays: LAPSED_AFTER_DAYS,
      summary,
      topCustomers,
      lapsedCustomers: lapsed,
    };
  },

  /** Platform-wide numbers for the admin console. No shop scope: admins see all shops. */
  async adminOverview(days: number) {
    const range = buildRange(days);

    const [newUsers, newShops, totalUsers, totalShops, current, previous, subscriptions, previousSubs, shopSales, plans] =
      await Promise.all([
        prisma.user.count({ where: { deletedAt: null, createdAt: { gte: range.start, lte: range.end } } }),
        prisma.shop.count({ where: { deletedAt: null, createdAt: { gte: range.start, lte: range.end } } }),
        prisma.user.count({ where: { deletedAt: null } }),
        prisma.shop.count({ where: { deletedAt: null } }),
        prisma.order.aggregate({
          where: paidSalesWhere({ from: range.start, to: range.end }),
          _sum: { total: true },
          _count: { _all: true },
        }),
        prisma.order.aggregate({
          where: paidSalesWhere({ from: range.prevStart, to: range.prevEnd }),
          _sum: { total: true },
          _count: { _all: true },
        }),
        prisma.subscriptionPayment.aggregate({
          where: { status: 'APPROVED', reviewedAt: { gte: range.start, lte: range.end } },
          _sum: { amount: true },
          _count: { _all: true },
        }),
        prisma.subscriptionPayment.aggregate({
          where: { status: 'APPROVED', reviewedAt: { gte: range.prevStart, lte: range.prevEnd } },
          _sum: { amount: true },
        }),
        prisma.order.groupBy({
          by: ['shopId'],
          where: paidSalesWhere({ from: range.start, to: range.end }),
          _sum: { total: true },
          _count: { _all: true },
          orderBy: { _sum: { total: 'desc' } },
          take: 5,
        }),
        prisma.shopSubscription.groupBy({
          by: ['planId'],
          where: { status: 'ACTIVE' },
          _count: { _all: true },
        }),
      ]);

    const shopIds = shopSales.map((row) => row.shopId);
    const shops = shopIds.length
      ? await prisma.shop.findMany({
          where: { id: { in: shopIds } },
          select: { id: true, name: true, slug: true, city: true },
        })
      : [];
    const shopById = new Map(shops.map((shop) => [shop.id, shop]));

    const planIds = plans.map((row) => row.planId);
    const planRows = planIds.length
      ? await prisma.subscriptionPlan.findMany({ where: { id: { in: planIds } }, select: { id: true, name: true, slug: true } })
      : [];
    const planById = new Map(planRows.map((plan) => [plan.id, plan]));

    const gmv = Number(current._sum.total ?? 0);
    const prevGmv = Number(previous._sum.total ?? 0);
    const subscriptionRevenue = Number(subscriptions._sum.amount ?? 0);
    const prevSubscriptionRevenue = Number(previousSubs._sum.amount ?? 0);

    return {
      days,
      range: { from: range.start, to: range.end },
      users: { total: totalUsers, new: newUsers },
      shops: { total: totalShops, new: newShops },
      gmv: {
        total: gmv,
        previousTotal: prevGmv,
        changePercent: percentChange(gmv, prevGmv),
        paidOrders: current._count._all,
        previousPaidOrders: previous._count._all,
      },
      subscriptionRevenue: {
        total: subscriptionRevenue,
        previousTotal: prevSubscriptionRevenue,
        changePercent: percentChange(subscriptionRevenue, prevSubscriptionRevenue),
        approvedPayments: subscriptions._count._all,
      },
      topShops: shopSales.map((row) => ({
        shopId: row.shopId,
        name: shopById.get(row.shopId)?.name ?? 'Unknown shop',
        slug: shopById.get(row.shopId)?.slug ?? '',
        city: shopById.get(row.shopId)?.city ?? null,
        sales: Number(row._sum.total ?? 0),
        paidOrders: row._count._all,
      })),
      planMix: plans
        .map((row) => ({
          planId: row.planId,
          name: planById.get(row.planId)?.name ?? 'Unknown plan',
          slug: planById.get(row.planId)?.slug ?? '',
          shops: row._count._all,
        }))
        .sort((a, b) => b.shops - a.shops),
    };
  },
};
