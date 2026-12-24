import request from 'supertest';
import { app } from '../src/app';
import { prisma } from '../src/lib/prisma';
import { loginAs, seedMarketplaceCategory, seedShop, seedUser } from './helpers';

function shopPayload(categoryId: string, overrides: Record<string, unknown> = {}) {
  return {
    name: 'Sunrise Kirana',
    phone: '+919811112223',
    addressLine1: '11, Market Road',
    city: 'Pune',
    state: 'Maharashtra',
    postalCode: '411001',
    categoryIds: [categoryId],
    upiId: 'sunrise@upi',
    deliveryEnabled: true,
    deliveryFee: 25,
    ...overrides,
  };
}

describe('POST /api/v1/shops', () => {
  it('creates a pending shop with a unique slug and the owner from the session', async () => {
    const category = await seedMarketplaceCategory('grocery');
    const owner = await seedUser({ email: 'new.owner@example.com', roles: ['SHOP_OWNER'] });
    const session = await loginAs(app, owner.email);

    const response = await request(app)
      .post('/api/v1/shops')
      .set('Authorization', `Bearer ${session.accessToken}`)
      .send({ ...shopPayload(category.id), ownerId: 'someone-else' });

    expect(response.status).toBe(201);
    expect(response.body.data.slug).toBe('sunrise-kirana');
    expect(response.body.data.status).toBe('PENDING');
    expect(response.body.data.categories).toHaveLength(1);

    const stored = await prisma.shop.findUniqueOrThrow({ where: { id: response.body.data.id } });
    expect(stored.ownerId).toBe(owner.id);
  });

  it('blocks a second shop for the same owner', async () => {
    const category = await seedMarketplaceCategory('grocery');
    const owner = await seedUser({ email: 'one.shop@example.com', roles: ['SHOP_OWNER'] });
    const session = await loginAs(app, owner.email);

    await request(app)
      .post('/api/v1/shops')
      .set('Authorization', `Bearer ${session.accessToken}`)
      .send(shopPayload(category.id))
      .expect(201);

    const second = await request(app)
      .post('/api/v1/shops')
      .set('Authorization', `Bearer ${session.accessToken}`)
      .send(shopPayload(category.id, { name: 'Second Shop' }));

    expect(second.status).toBe(409);
  });

  it('adds a suffix when the shop name is already taken', async () => {
    const category = await seedMarketplaceCategory('grocery');
    const ownerA = await seedUser({ email: 'slug.a@example.com', roles: ['SHOP_OWNER'] });
    const ownerB = await seedUser({ email: 'slug.b@example.com', roles: ['SHOP_OWNER'] });

    const first = await loginAs(app, ownerA.email);
    const second = await loginAs(app, ownerB.email);

    const shopA = await request(app)
      .post('/api/v1/shops')
      .set('Authorization', `Bearer ${first.accessToken}`)
      .send(shopPayload(category.id, { name: 'Same Name Store' }));
    const shopB = await request(app)
      .post('/api/v1/shops')
      .set('Authorization', `Bearer ${second.accessToken}`)
      .send(shopPayload(category.id, { name: 'Same Name Store' }));

    expect(shopA.body.data.slug).toBe('same-name-store');
    expect(shopB.body.data.slug).toBe('same-name-store-2');
  });

  it('rejects unknown categories', async () => {
    const owner = await seedUser({ email: 'bad.category@example.com', roles: ['SHOP_OWNER'] });
    const session = await loginAs(app, owner.email);

    const response = await request(app)
      .post('/api/v1/shops')
      .set('Authorization', `Bearer ${session.accessToken}`)
      .send(shopPayload('not-a-real-category'));

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('BAD_REQUEST');
  });

  it('blocks customers from registering a shop', async () => {
    const category = await seedMarketplaceCategory('grocery');
    const customer = await seedUser({ email: 'not.owner@example.com', roles: ['CUSTOMER'] });
    const session = await loginAs(app, customer.email);

    const response = await request(app)
      .post('/api/v1/shops')
      .set('Authorization', `Bearer ${session.accessToken}`)
      .send(shopPayload(category.id));

    expect(response.status).toBe(403);
  });
});

describe('PATCH /api/v1/owner/shop', () => {
  it('updates only the signed-in owner’s shop', async () => {
    const ownerA = await seedUser({ email: 'profile.a@example.com', roles: ['SHOP_OWNER'] });
    const ownerB = await seedUser({ email: 'profile.b@example.com', roles: ['SHOP_OWNER'] });
    const shopA = await seedShop(ownerA.id, 'profile-shop-a', { name: 'Shop A' });
    const shopB = await seedShop(ownerB.id, 'profile-shop-b', { name: 'Shop B' });

    const session = await loginAs(app, ownerA.email);
    const response = await request(app)
      .patch('/api/v1/owner/shop')
      .set('Authorization', `Bearer ${session.accessToken}`)
      .send({ name: 'Shop A Renamed', deliveryFee: 55, upiId: 'shopa@upi', slug: 'hijack', status: 'APPROVED' });

    expect(response.status).toBe(200);
    expect(response.body.data.name).toBe('Shop A Renamed');
    expect(response.body.data.deliveryFee).toBe(55);
    expect(response.body.data.slug).toBe(shopA.slug);

    const unchanged = await prisma.shop.findUniqueOrThrow({ where: { id: shopB.id } });
    expect(unchanged.name).toBe('Shop B');
  });

  it('returns 404 when the owner has no shop', async () => {
    const owner = await seedUser({ email: 'no.shop@example.com', roles: ['SHOP_OWNER'] });
    const session = await loginAs(app, owner.email);

    const response = await request(app)
      .patch('/api/v1/owner/shop')
      .set('Authorization', `Bearer ${session.accessToken}`)
      .send({ name: 'Ghost Shop' });

    expect(response.status).toBe(404);
  });

  it('rejects invalid opening hours and UPI IDs', async () => {
    const owner = await seedUser({ email: 'hours@example.com', roles: ['SHOP_OWNER'] });
    await seedShop(owner.id, 'hours-shop');
    const session = await loginAs(app, owner.email);

    const badHours = await request(app)
      .patch('/api/v1/owner/shop')
      .set('Authorization', `Bearer ${session.accessToken}`)
      .send({ openingHours: { monday: { open: '18:00', close: '09:00' } } });
    const badUpi = await request(app)
      .patch('/api/v1/owner/shop')
      .set('Authorization', `Bearer ${session.accessToken}`)
      .send({ upiId: 'not-a-upi' });

    expect(badHours.status).toBe(422);
    expect(badUpi.status).toBe(422);
  });
});
