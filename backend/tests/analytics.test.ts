import request from 'supertest';
import { app } from '../src/app';
import { prisma } from '../src/lib/prisma';
import { loginAs, seedShop, seedUser } from './helpers';

const DAY = 24 * 60 * 60 * 1000;

let sequence = 0;

type SeedOrder = {
  shopId: string;
  customerId: string;
  total: number;
  daysAgo: number;
  status?: 'PENDING' | 'ACCEPTED' | 'PREPARING' | 'READY_FOR_PICKUP' | 'OUT_FOR_DELIVERY' | 'DELIVERED' | 'CANCELLED' | 'REJECTED';
  paymentStatus?: 'UNPAID' | 'VERIFICATION_PENDING' | 'PAID' | 'REJECTED' | 'REFUNDED';
  items?: Array<{ productId?: string | null; name: string; unitPrice: number; quantity: number }>;
};

async function seedOrder(input: SeedOrder) {
  sequence += 1;
  return prisma.order.create({
    data: {
      orderNumber: `AN-${Date.now()}-${sequence}`,
      shopId: input.shopId,
      customerId: input.customerId,
      status: input.status ?? 'DELIVERED',
      paymentStatus: input.paymentStatus ?? 'PAID',
      subtotal: input.total,
      total: input.total,
      placedAt: new Date(Date.now() - input.daysAgo * DAY),
      items: {
        create: (input.items ?? []).map((item) => ({
          productId: item.productId ?? null,
          productName: item.name,
          unitPrice: item.unitPrice,
          quantity: item.quantity,
          lineTotal: item.unitPrice * item.quantity,
        })),
      },
    },
  });
}

/**
 * Two shops with real orders.
 * Shop A paid, valid sales in the last 30 days: 1000 + 500 + 200 + 250 = 1950 (4 orders).
 * The previous 30 days hold 1000. Shop B holds 9999 in the last 30 days.
 */
async function buildFixture() {
  const admin = await seedUser({ email: 'root@dukaanhub.test', roles: ['SUPER_ADMIN'] });
  const ownerA = await seedUser({ email: 'analytics.owner.a@example.com', roles: ['SHOP_OWNER'] });
  const ownerB = await seedUser({ email: 'analytics.owner.b@example.com', roles: ['SHOP_OWNER'] });
  const shopA = await seedShop(ownerA.id, 'analytics-shop-a', { name: 'Shop A' });
  const shopB = await seedShop(ownerB.id, 'analytics-shop-b', { name: 'Shop B' });

  const c1 = await seedUser({ email: 'analytics.c1@example.com' });
  const c2 = await seedUser({ email: 'analytics.c2@example.com' });
  const c3 = await seedUser({ email: 'analytics.c3@example.com' });
  const c4 = await seedUser({ email: 'analytics.c4@example.com' });
  const c5 = await seedUser({ email: 'analytics.c5@example.com' });

  const kurta = await prisma.product.create({ data: { shopId: shopA.id, name: 'Kurta', slug: 'kurta', price: 500 } });
  const dupatta = await prisma.product.create({ data: { shopId: shopA.id, name: 'Dupatta', slug: 'dupatta', price: 500 } });
  const otherProduct = await prisma.product.create({ data: { shopId: shopB.id, name: 'Other Shop Item', slug: 'other', price: 9999 } });

  // Shop A
  await seedOrder({ shopId: shopA.id, customerId: c1.id, total: 1000, daysAgo: 2, items: [{ productId: kurta.id, name: 'Kurta', unitPrice: 500, quantity: 2 }] });
  await seedOrder({ shopId: shopA.id, customerId: c1.id, total: 500, daysAgo: 3, items: [{ productId: dupatta.id, name: 'Dupatta', unitPrice: 500, quantity: 1 }] });
  await seedOrder({ shopId: shopA.id, customerId: c2.id, total: 300, daysAgo: 5, status: 'PENDING', paymentStatus: 'VERIFICATION_PENDING', items: [{ productId: kurta.id, name: 'Kurta', unitPrice: 300, quantity: 1 }] });
  await seedOrder({ shopId: shopA.id, customerId: c2.id, total: 700, daysAgo: 6, status: 'CANCELLED', items: [{ name: 'Cancelled Shirt', unitPrice: 700, quantity: 1 }] });
  await seedOrder({ shopId: shopA.id, customerId: c2.id, total: 200, daysAgo: 1, items: [{ productId: dupatta.id, name: 'Dupatta', unitPrice: 200, quantity: 1 }] });
  await seedOrder({ shopId: shopA.id, customerId: c4.id, total: 250, daysAgo: 10, status: 'PREPARING', items: [{ productId: kurta.id, name: 'Kurta', unitPrice: 250, quantity: 1 }] });
  await seedOrder({ shopId: shopA.id, customerId: c4.id, total: 1000, daysAgo: 40, items: [{ name: 'Shirt', unitPrice: 1000, quantity: 1 }] });
  await seedOrder({ shopId: shopA.id, customerId: c3.id, total: 400, daysAgo: 80, items: [{ productId: kurta.id, name: 'Kurta', unitPrice: 400, quantity: 1 }] });

  // Shop B
  await seedOrder({ shopId: shopB.id, customerId: c5.id, total: 9999, daysAgo: 1, items: [{ productId: otherProduct.id, name: 'Other Shop Item', unitPrice: 9999, quantity: 1 }] });

  // Subscription payments for the admin view.
  const plan = await prisma.subscriptionPlan.create({
    data: { name: 'Business', slug: 'business', priceMonthly: 499, priceYearly: 4990 },
  });
  const plan2 = await prisma.subscriptionPlan.create({
    data: { name: 'Starter', slug: 'starter', priceMonthly: 199, priceYearly: 1990 },
  });
  await prisma.subscriptionPayment.createMany({
    data: [
      { shopId: shopA.id, planId: plan.id, amount: 499, paymentRef: 'UTR-A1', submittedById: ownerA.id, status: 'APPROVED', reviewedById: admin.id, reviewedAt: new Date(Date.now() - 2 * DAY) },
      { shopId: shopB.id, planId: plan2.id, amount: 199, paymentRef: 'UTR-B1', submittedById: ownerB.id, status: 'APPROVED', reviewedById: admin.id, reviewedAt: new Date(Date.now() - 20 * DAY) },
      { shopId: shopB.id, planId: plan.id, amount: 499, paymentRef: 'UTR-B2', submittedById: ownerB.id, status: 'REJECTED', reviewedAt: new Date(Date.now() - 1 * DAY) },
    ],
  });
  await prisma.shopSubscription.createMany({
    data: [
      { shopId: shopA.id, planId: plan.id, status: 'ACTIVE', amount: 499, startsAt: new Date(), endsAt: new Date(Date.now() + 20 * DAY) },
      { shopId: shopB.id, planId: plan2.id, status: 'ACTIVE', amount: 199, startsAt: new Date(), endsAt: new Date(Date.now() + 20 * DAY) },
    ],
  });

  const sessionA = await loginAs(app, ownerA.email);
  const sessionB = await loginAs(app, ownerB.email);
  const adminSession = await loginAs(app, admin.email);
  return {
    admin,
    ownerA,
    ownerB,
    shopA,
    shopB,
    tokenA: `Bearer ${sessionA.accessToken}`,
    tokenB: `Bearer ${sessionB.accessToken}`,
    adminToken: `Bearer ${adminSession.accessToken}`,
  };
}

const get = (path: string, token: string) => request(app).get(path).set('Authorization', token);

describe('owner analytics', () => {
  it('sums only paid, non-cancelled sales of the shop and compares with the previous window', async () => {
    const fx = await buildFixture();
    const response = await get('/api/v1/owner/analytics/overview?days=30', fx.tokenA);
    expect(response.status).toBe(200);

    const data = response.body.data;
    expect(data.days).toBe(30);
    expect(data.sales).toMatchObject({
      total: 1950,
      previousTotal: 1000,
      changePercent: 95,
      paidOrders: 4,
      previousPaidOrders: 1,
      averageOrderValue: 488,
    });
    expect(data.orders.placed).toBe(6);
    expect(data.orders.pendingPaymentCount).toBe(1);
    expect(data.orders.pendingPaymentAmount).toBe(300);
    const byStatus = Object.fromEntries(data.orders.byStatus.map((row: { status: string; count: number }) => [row.status, row.count]));
    expect(byStatus).toEqual({ DELIVERED: 3, PENDING: 1, CANCELLED: 1, PREPARING: 1 });
  });

  it('uses the default window of 30 days and rejects invalid ranges', async () => {
    const fx = await buildFixture();
    const noQuery = await get('/api/v1/owner/analytics/overview', fx.tokenA);
    expect(noQuery.status).toBe(200);
    expect(noQuery.body.data.days).toBe(30);
    expect(noQuery.body.data.sales.total).toBe(1950);

    const zero = await get('/api/v1/owner/analytics/overview?days=0', fx.tokenA);
    const tooLong = await get('/api/v1/owner/analytics/overview?days=400', fx.tokenA);
    const badLimit = await get('/api/v1/owner/analytics/products?limit=100', fx.tokenA);
    expect([zero.status, tooLong.status, badLimit.status]).toEqual([422, 422, 422]);
  });

  it('returns zero values for a shop with no orders', async () => {
    const owner = await seedUser({ email: 'empty.owner@example.com', roles: ['SHOP_OWNER'] });
    await seedShop(owner.id, 'empty-analytics-shop');
    const session = await loginAs(app, owner.email);
    const token = `Bearer ${session.accessToken}`;

    const overview = await get('/api/v1/owner/analytics/overview', token);
    expect(overview.status).toBe(200);
    expect(overview.body.data.sales).toMatchObject({ total: 0, paidOrders: 0, averageOrderValue: 0, changePercent: null });
    expect(overview.body.data.customers.totalCustomers).toBe(0);

    const customers = await get('/api/v1/owner/analytics/customers', token);
    expect(customers.status).toBe(200);
    expect(customers.body.data.topCustomers).toEqual([]);
    expect(customers.body.data.lapsedCustomers).toEqual([]);
  });

  it('groups daily paid sales for the selected window', async () => {
    const fx = await buildFixture();
    const response = await get('/api/v1/owner/analytics/sales?days=7', fx.tokenA);
    expect(response.status).toBe(200);
    const points = response.body.data.points as Array<{ date: string; orders: number; sales: number }>;
    expect(points).toHaveLength(7);
    const totalSales = points.reduce((sum, point) => sum + point.sales, 0);
    const totalOrders = points.reduce((sum, point) => sum + point.orders, 0);
    // Within 7 days: 1000 (2 days ago), 500 (3 days ago) and 200 (1 day ago).
    expect(totalSales).toBe(1700);
    expect(totalOrders).toBe(3);
    expect(points.every((point) => /^\d{4}-\d{2}-\d{2}$/.test(point.date))).toBe(true);
  });

  it('ranks top products from paid orders and leaves out unpaid, cancelled and foreign items', async () => {
    const fx = await buildFixture();
    const response = await get('/api/v1/owner/analytics/products?days=30&limit=5', fx.tokenA);
    expect(response.status).toBe(200);
    expect(response.body.data.items).toEqual([
      { productId: expect.any(String), name: 'Kurta', units: 3, revenue: 1250 },
      { productId: expect.any(String), name: 'Dupatta', units: 2, revenue: 700 },
    ]);

    const limited = await get('/api/v1/owner/analytics/products?days=30&limit=1', fx.tokenA);
    expect(limited.body.data.items).toHaveLength(1);
    expect(limited.body.data.items[0].name).toBe('Kurta');
  });

  it('summarises customers, repeat buyers, top buyers and lapsed buyers', async () => {
    const fx = await buildFixture();
    const response = await get('/api/v1/owner/analytics/customers?days=30&limit=2', fx.tokenA);
    expect(response.status).toBe(200);
    const data = response.body.data;

    expect(data.lapsedAfterDays).toBe(60);
    expect(data.summary).toEqual({
      totalCustomers: 4,
      newCustomers: 2,
      repeatCustomers: 3,
      repeatRate: 75,
      lapsedCustomers: 1,
      averageSpend: 838,
    });
    expect(data.topCustomers).toHaveLength(2);
    expect(data.topCustomers.map((row: { email: string }) => row.email)).toEqual([
      'analytics.c1@example.com',
      'analytics.c4@example.com',
    ]);
    expect(data.topCustomers[0]).toMatchObject({ orders: 2, paidSpend: 1500, isRepeat: true });
    expect(data.lapsedCustomers).toHaveLength(1);
    expect(data.lapsedCustomers[0]).toMatchObject({ email: 'analytics.c3@example.com', paidSpend: 400, isRepeat: false });
    expect(data.lapsedCustomers[0].daysSinceLastOrder).toBeGreaterThanOrEqual(79);
  });
});

describe('admin analytics', () => {
  it('shows platform totals, top shops and the plan mix', async () => {
    const fx = await buildFixture();
    const response = await get('/api/v1/admin/analytics/overview?days=30', fx.adminToken);
    expect(response.status).toBe(200);
    const data = response.body.data;

    expect(data.gmv).toMatchObject({ total: 11949, paidOrders: 5, previousTotal: 1000, changePercent: 1095 });
    expect(data.subscriptionRevenue).toMatchObject({ total: 698, approvedPayments: 2, previousTotal: 0, changePercent: null });
    expect(data.topShops).toHaveLength(2);
    expect(data.topShops[0]).toMatchObject({ shopId: fx.shopB.id, name: 'Shop B', sales: 9999, paidOrders: 1 });
    expect(data.topShops[1]).toMatchObject({ shopId: fx.shopA.id, name: 'Shop A', sales: 1950, paidOrders: 4 });
    expect(data.planMix).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ slug: 'business', shops: 1 }),
        expect.objectContaining({ slug: 'starter', shops: 1 }),
      ]),
    );
    expect(data.shops.total).toBe(2);
  });
});

describe('analytics tenant isolation', () => {
  it('never mixes one shop’s numbers into another shop’s analytics', async () => {
    const fx = await buildFixture();

    const aOverview = await get('/api/v1/owner/analytics/overview?days=30', fx.tokenA);
    const bOverview = await get('/api/v1/owner/analytics/overview?days=30', fx.tokenB);
    expect(aOverview.body.data.sales.total).toBe(1950);
    expect(bOverview.body.data.sales.total).toBe(9999);

    const aProducts = await get('/api/v1/owner/analytics/products?days=30', fx.tokenA);
    expect(aProducts.body.data.items.map((row: { name: string }) => row.name)).not.toContain('Other Shop Item');

    const bProducts = await get('/api/v1/owner/analytics/products?days=30', fx.tokenB);
    expect(bProducts.body.data.items.map((row: { name: string }) => row.name)).toEqual(['Other Shop Item']);

    const aCustomers = await get('/api/v1/owner/analytics/customers?days=30', fx.tokenA);
    const aEmails = aCustomers.body.data.topCustomers.map((row: { email: string }) => row.email);
    expect(aEmails).not.toContain('analytics.c5@example.com');
    expect(aCustomers.body.data.summary.totalCustomers).toBe(4);

    const bCustomers = await get('/api/v1/owner/analytics/customers?days=30', fx.tokenB);
    expect(bCustomers.body.data.summary.totalCustomers).toBe(1);
    expect(bCustomers.body.data.topCustomers.map((row: { email: string }) => row.email)).toEqual(['analytics.c5@example.com']);

    const aSales = await get('/api/v1/owner/analytics/sales?days=30', fx.tokenA);
    const aSeriesTotal = aSales.body.data.points.reduce((sum: number, point: { sales: number }) => sum + point.sales, 0);
    expect(aSeriesTotal).toBe(1950);
  });

  it('ignores a shopId in the query and always uses the signed-in owner’s shop', async () => {
    const fx = await buildFixture();
    const response = await get(`/api/v1/owner/analytics/overview?days=30&shopId=${fx.shopB.id}`, fx.tokenA);
    expect(response.status).toBe(200);
    expect(response.body.data.sales.total).toBe(1950);
  });

  it('blocks staff, customers and admins from the owner analytics routes', async () => {
    const fx = await buildFixture();
    const staffUser = await seedUser({ email: 'analytics.staff@example.com', roles: ['STAFF'] });
    await prisma.staff.create({
      data: { shopId: fx.shopA.id, userId: staffUser.id, role: 'MANAGER', acceptedAt: new Date() },
    });
    const customer = await seedUser({ email: 'analytics.customer@example.com' });
    const staffToken = `Bearer ${(await loginAs(app, staffUser.email)).accessToken}`;
    const customerToken = `Bearer ${(await loginAs(app, customer.email)).accessToken}`;
    const paths = [
      '/api/v1/owner/analytics/overview',
      '/api/v1/owner/analytics/sales',
      '/api/v1/owner/analytics/products',
      '/api/v1/owner/analytics/customers',
    ];

    for (const token of [staffToken, customerToken]) {
      for (const path of paths) {
        const response = await get(path, token);
        expect(response.status).toBe(403);
      }
    }

    // An admin passes the owner-role gate but has no shop, so nothing is returned.
    for (const path of paths) {
      const response = await get(path, fx.adminToken);
      expect(response.status).toBe(404);
    }

    for (const path of paths) {
      const anonymous = await request(app).get(path);
      expect(anonymous.status).toBe(401);
    }
  });

  it('keeps owners, staff and customers out of the admin analytics route', async () => {
    const fx = await buildFixture();
    const staffUser = await seedUser({ email: 'analytics.staff2@example.com', roles: ['STAFF'] });
    const customer = await seedUser({ email: 'analytics.customer2@example.com' });

    for (const email of [fx.ownerA.email, staffUser.email, customer.email]) {
      const token = `Bearer ${(await loginAs(app, email)).accessToken}`;
      const response = await get('/api/v1/admin/analytics/overview', token);
      expect(response.status).toBe(403);
    }

    const anonymous = await request(app).get('/api/v1/admin/analytics/overview');
    expect(anonymous.status).toBe(401);
  });

  it('returns 404 for an owner account that has no shop yet', async () => {
    const owner = await seedUser({ email: 'noshop.owner@example.com', roles: ['SHOP_OWNER'] });
    const session = await loginAs(app, owner.email);
    const token = `Bearer ${session.accessToken}`;
    const tokenA = token;
    const overview = await get('/api/v1/owner/analytics/overview', tokenA);
    const customers = await get('/api/v1/owner/analytics/customers', tokenA);
    expect([overview.status, customers.status]).toEqual([404, 404]);
  });
});
