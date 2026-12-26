import request from 'supertest';
import { app } from '../src/app';
import { prisma } from '../src/lib/prisma';
import { loginAs, seedMarketplaceCategory, seedShop, seedUser } from './helpers';

async function seedPlans(count: number) {
  for (let index = 0; index < count; index += 1) {
    await prisma.subscriptionPlan.create({
      data: {
        name: `Plan ${index + 1}`,
        slug: `plan-${index + 1}`,
        description: 'A plan used to check that compressed responses are sent for large payloads.',
        priceMonthly: 199 + index * 100,
        priceYearly: 1990 + index * 1000,
        productLimit: 50,
        staffLimit: 2,
        sortOrder: index,
        features: ['Unlimited products', 'Staff accounts', 'Delivery management', 'Sales analytics'],
      },
    });
  }
}

describe('response compression', () => {
  it('gives gzip when the client accepts it and a large JSON body is returned', async () => {
    await seedPlans(6);

    const compressed = await request(app).get('/api/v1/subscription/plans').set('Accept-Encoding', 'gzip');
    expect(compressed.status).toBe(200);
    expect(compressed.headers['content-encoding']).toBe('gzip');
    expect(compressed.headers.vary).toMatch(/accept-encoding/i);

    const plain = await request(app).get('/api/v1/subscription/plans').set('Accept-Encoding', 'identity');
    expect(plain.status).toBe(200);
    expect(plain.headers['content-encoding']).toBeUndefined();
  });
});

describe('cache headers', () => {
  it('marks public catalogue responses as briefly cacheable', async () => {
    await seedMarketplaceCategory('fashion');
    const owner = await seedUser({ email: 'cache.owner@example.com', roles: ['SHOP_OWNER'] });
    await seedShop(owner.id, 'cache-shop', {}, { plan: true });

    const plans = await request(app).get('/api/v1/subscription/plans');
    expect(plans.headers['cache-control']).toBe('public, max-age=300, stale-while-revalidate=600');

    const categories = await request(app).get('/api/v1/marketplace/categories');
    expect(categories.headers['cache-control']).toBe('public, max-age=60, stale-while-revalidate=120');

    const cities = await request(app).get('/api/v1/marketplace/cities');
    expect(cities.headers['cache-control']).toBe('public, max-age=60, stale-while-revalidate=120');

    const shops = await request(app).get('/api/v1/marketplace/shops');
    expect(shops.headers['cache-control']).toBe('public, max-age=30, stale-while-revalidate=60');

    const storefront = await request(app).get('/api/v1/marketplace/shops/cache-shop');
    expect(storefront.headers['cache-control']).toBe('public, max-age=30, stale-while-revalidate=60');
  });

  it('marks signed-in responses as private and not storable', async () => {
    const owner = await seedUser({ email: 'private.owner@example.com', roles: ['SHOP_OWNER'] });
    await prisma.shop.create({ data: { ownerId: owner.id, name: 'Private Shop', slug: 'private-shop', status: 'APPROVED' } });
    const customer = await seedUser({ email: 'private.customer@example.com' });
    const ownerSession = await loginAs(app, owner.email);
    const customerSession = await loginAs(app, customer.email);

    const ownerReads = await Promise.all([
      request(app).get('/api/v1/owner/context').set('Authorization', `Bearer ${ownerSession.accessToken}`),
      request(app).get('/api/v1/owner/subscription').set('Authorization', `Bearer ${ownerSession.accessToken}`),
      request(app).get('/api/v1/owner/analytics/overview').set('Authorization', `Bearer ${ownerSession.accessToken}`),
      request(app).get('/api/v1/notifications').set('Authorization', `Bearer ${customerSession.accessToken}`),
      request(app).get('/api/v1/orders').set('Authorization', `Bearer ${customerSession.accessToken}`),
      request(app).get('/api/v1/auth/me').set('Authorization', `Bearer ${customerSession.accessToken}`),
    ]);

    for (const response of ownerReads) {
      expect([200, 201]).toContain(response.status);
      expect(response.headers['cache-control']).toBe('private, no-store');
    }

    // A sign-in response carries tokens, so it must not be stored either.
    const login = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: customer.email, password: 'TestPass123' });
    expect(login.status).toBe(200);
    expect(login.headers['cache-control']).toMatch(/no-store/);
  });
});

describe('analytics indexes', () => {
  it('has the order indexes used by analytics queries', async () => {
    const rows = await prisma.$queryRaw<Array<{ indexname: string }>>`
      SELECT indexname FROM pg_indexes
      WHERE schemaname = 'public' AND tablename = 'Order'
        AND indexname IN ('Order_shopId_paymentStatus_placedAt_idx', 'Order_shopId_placedAt_idx')
      ORDER BY indexname
    `;
    expect(rows.map((row) => row.indexname)).toEqual([
      'Order_shopId_paymentStatus_placedAt_idx',
      'Order_shopId_placedAt_idx',
    ]);
  });
});
