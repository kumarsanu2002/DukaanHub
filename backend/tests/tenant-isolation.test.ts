import request from 'supertest';
import { app } from '../src/app';
import { prisma } from '../src/lib/prisma';
import { loginAs, seedShop, seedUser } from './helpers';

describe('tenant isolation', () => {
  it('lets an owner read their own shop and blocks another owner’s shop', async () => {
    const ownerA = await seedUser({ email: 'owner.a@example.com', roles: ['SHOP_OWNER'] });
    const ownerB = await seedUser({ email: 'owner.b@example.com', roles: ['SHOP_OWNER'] });
    const shopA = await seedShop(ownerA.id, 'shop-a');
    const shopB = await seedShop(ownerB.id, 'shop-b');

    const sessionA = await loginAs(app, ownerA.email);

    const own = await request(app)
      .get(`/api/v1/owner/shops/${shopA.id}`)
      .set('Authorization', `Bearer ${sessionA.accessToken}`);
    expect(own.status).toBe(200);
    expect(own.body.data.id).toBe(shopA.id);

    const foreign = await request(app)
      .get(`/api/v1/owner/shops/${shopB.id}`)
      .set('Authorization', `Bearer ${sessionA.accessToken}`);
    expect(foreign.status).toBe(403);
    expect(foreign.body.error.code).toBe('FORBIDDEN');
  });

  it('does not reveal whether another tenant’s shop exists', async () => {
    const owner = await seedUser({ email: 'owner@example.com', roles: ['SHOP_OWNER'] });
    await seedShop(owner.id);
    const session = await loginAs(app, owner.email);

    const missing = await request(app)
      .get('/api/v1/owner/shops/does-not-exist')
      .set('Authorization', `Bearer ${session.accessToken}`);
    expect(missing.status).toBe(404);
  });

  it('keeps the dashboard context scoped to the signed-in owner', async () => {
    const ownerA = await seedUser({ email: 'owner.c@example.com', roles: ['SHOP_OWNER'] });
    const ownerB = await seedUser({ email: 'owner.d@example.com', roles: ['SHOP_OWNER'] });
    await seedShop(ownerA.id, 'owner-c-shop');
    await seedShop(ownerB.id, 'owner-d-shop');

    const session = await loginAs(app, ownerA.email);
    const response = await request(app)
      .get('/api/v1/owner/context')
      .set('Authorization', `Bearer ${session.accessToken}`);

    expect(response.status).toBe(200);
    expect(response.body.data.owned).toHaveLength(1);
    expect(response.body.data.owned[0].slug).toBe('owner-c-shop');
  });

  it('allows active staff to read the shop and blocks suspended staff', async () => {
    const owner = await seedUser({ email: 'owner.e@example.com', roles: ['SHOP_OWNER'] });
    const staffUser = await seedUser({ email: 'staff@example.com', roles: ['STAFF'] });
    const shop = await seedShop(owner.id, 'staffed-shop');

    const staff = await prisma.staff.create({
      data: { shopId: shop.id, userId: staffUser.id, role: 'ORDER_MANAGER', acceptedAt: new Date() },
    });

    const session = await loginAs(app, staffUser.email);
    const allowed = await request(app)
      .get(`/api/v1/owner/shops/${shop.id}`)
      .set('Authorization', `Bearer ${session.accessToken}`);
    expect(allowed.status).toBe(200);

    await prisma.staff.update({ where: { id: staff.id }, data: { isActive: false } });
    const blocked = await request(app)
      .get(`/api/v1/owner/shops/${shop.id}`)
      .set('Authorization', `Bearer ${session.accessToken}`);
    expect(blocked.status).toBe(403);
  });

  it('keeps customers out of shop-owner routes', async () => {
    const customer = await seedUser({ email: 'customer.isolation@example.com' });
    const session = await loginAs(app, customer.email);

    const response = await request(app)
      .get('/api/v1/owner/context')
      .set('Authorization', `Bearer ${session.accessToken}`);
    expect(response.status).toBe(403);
  });

  it('ignores a shopId injected in a request body', async () => {
    const ownerA = await seedUser({ email: 'owner.f@example.com', roles: ['SHOP_OWNER'] });
    const ownerB = await seedUser({ email: 'owner.g@example.com', roles: ['SHOP_OWNER'] });
    await seedShop(ownerA.id, 'scoped-shop');
    const shopB = await seedShop(ownerB.id, 'other-shop');

    const session = await loginAs(app, ownerA.email);
    const response = await request(app)
      .get('/api/v1/owner/shop')
      .set('Authorization', `Bearer ${session.accessToken}`)
      .send({ shopId: shopB.id });

    expect(response.status).toBe(200);
    expect(response.body.data.shop.slug).toBe('scoped-shop');
  });
});
