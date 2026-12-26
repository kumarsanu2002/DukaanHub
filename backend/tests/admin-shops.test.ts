import request from 'supertest';
import { app } from '../src/app';
import { prisma } from '../src/lib/prisma';
import { loginAs, seedActiveSubscription, seedMarketplaceCategory, seedShop, seedUser } from './helpers';

describe('admin shop approval', () => {
  it('lists shops with owner details and filters by status', async () => {
    await seedUser({ email: 'root@dukaanhub.test', roles: ['SUPER_ADMIN'] });
    const owner = await seedUser({ email: 'pending.owner@example.com', roles: ['SHOP_OWNER'] });
    await seedShop(owner.id, 'pending-store', { name: 'Pending Store', status: 'PENDING' });
    const other = await seedUser({ email: 'live.owner@example.com', roles: ['SHOP_OWNER'] });
    await seedShop(other.id, 'live-store', { name: 'Live Store', status: 'APPROVED' });

    const session = await loginAs(app, 'root@dukaanhub.test');
    const response = await request(app)
      .get('/api/v1/admin/shops?status=PENDING')
      .set('Authorization', `Bearer ${session.accessToken}`);

    expect(response.status).toBe(200);
    expect(response.body.data).toHaveLength(1);
    expect(response.body.data[0].name).toBe('Pending Store');
    expect(response.body.data[0].owner.email).toBe('pending.owner@example.com');
    expect(response.body.meta.total).toBe(1);
  });

  it('approves a shop, notifies the owner and writes an audit log', async () => {
    await seedUser({ email: 'root@dukaanhub.test', roles: ['SUPER_ADMIN'] });
    const owner = await seedUser({ email: 'waiting.owner@example.com', roles: ['SHOP_OWNER'] });
    const shop = await seedShop(owner.id, 'waiting-shop', { status: 'PENDING' });

    const session = await loginAs(app, 'root@dukaanhub.test');
    const response = await request(app)
      .patch(`/api/v1/admin/shops/${shop.id}/status`)
      .set('Authorization', `Bearer ${session.accessToken}`)
      .send({ status: 'APPROVED' });

    expect(response.status).toBe(200);
    expect(response.body.data.status).toBe('APPROVED');

    const notification = await prisma.notification.findFirst({ where: { userId: owner.id, type: 'shop.approved' } });
    expect(notification).not.toBeNull();

    const audit = await prisma.auditLog.findFirst({ where: { action: 'admin.shop.approved', entityId: shop.id } });
    expect(audit?.actorId).toBeTruthy();

    // Approval alone does not make the shop public. It needs an active plan too.
    expect((await request(app).get('/api/v1/marketplace/shops/waiting-shop')).status).toBe(404);
    await seedActiveSubscription(shop.id);
    expect((await request(app).get('/api/v1/marketplace/shops/waiting-shop')).status).toBe(200);
  });

  it('requires a reason to reject and stores it', async () => {
    await seedUser({ email: 'root@dukaanhub.test', roles: ['SUPER_ADMIN'] });
    const owner = await seedUser({ email: 'fix.owner@example.com', roles: ['SHOP_OWNER'] });
    const shop = await seedShop(owner.id, 'fix-shop', { status: 'PENDING' });
    const session = await loginAs(app, 'root@dukaanhub.test');

    const withoutReason = await request(app)
      .patch(`/api/v1/admin/shops/${shop.id}/status`)
      .set('Authorization', `Bearer ${session.accessToken}`)
      .send({ status: 'REJECTED' });
    expect(withoutReason.status).toBe(400);

    const rejected = await request(app)
      .patch(`/api/v1/admin/shops/${shop.id}/status`)
      .set('Authorization', `Bearer ${session.accessToken}`)
      .send({ status: 'REJECTED', rejectionReason: 'Add a clear shop photo and full address.' });

    expect(rejected.status).toBe(200);
    expect(rejected.body.data.rejectionReason).toContain('clear shop photo');

    const stored = await prisma.shop.findUniqueOrThrow({ where: { id: shop.id } });
    expect(stored.status).toBe('REJECTED');
  });

  it('suspends a shop', async () => {
    await seedUser({ email: 'root@dukaanhub.test', roles: ['SUPER_ADMIN'] });
    const owner = await seedUser({ email: 'suspend.owner@example.com', roles: ['SHOP_OWNER'] });
    const shop = await seedShop(owner.id, 'suspend-shop');
    const session = await loginAs(app, 'root@dukaanhub.test');

    const response = await request(app)
      .patch(`/api/v1/admin/shops/${shop.id}/status`)
      .set('Authorization', `Bearer ${session.accessToken}`)
      .send({ status: 'SUSPENDED' });

    expect(response.status).toBe(200);
    const stored = await prisma.shop.findUniqueOrThrow({ where: { id: shop.id } });
    expect(stored.status).toBe('SUSPENDED');
  });

  it('keeps owners out of the admin shop routes', async () => {
    const owner = await seedUser({ email: 'owner.blocked@example.com', roles: ['SHOP_OWNER'] });
    const shop = await seedShop(owner.id, 'blocked-shop');
    const session = await loginAs(app, owner.email);

    const list = await request(app).get('/api/v1/admin/shops').set('Authorization', `Bearer ${session.accessToken}`);
    const change = await request(app)
      .patch(`/api/v1/admin/shops/${shop.id}/status`)
      .set('Authorization', `Bearer ${session.accessToken}`)
      .send({ status: 'APPROVED' });

    expect(list.status).toBe(403);
    expect(change.status).toBe(403);
    const stored = await prisma.shop.findUniqueOrThrow({ where: { id: shop.id } });
    expect(stored.status).toBe('APPROVED');
  });
});

describe('marketplace categories', () => {
  it('counts only approved shops for the public taxonomy', async () => {
    const category = await seedMarketplaceCategory('fashion');
    const approvedOwner = await seedUser({ email: 'approved.owner@example.com', roles: ['SHOP_OWNER'] });
    const pendingOwner = await seedUser({ email: 'pending.cat@example.com', roles: ['SHOP_OWNER'] });
    const approved = await seedShop(approvedOwner.id, 'approved-fashion', { status: 'APPROVED' }, { plan: true });
    const pending = await seedShop(pendingOwner.id, 'pending-fashion', { status: 'PENDING' });
    await prisma.shopCategoryMapping.createMany({
      data: [
        { shopId: approved.id, categoryId: category.id },
        { shopId: pending.id, categoryId: category.id },
      ],
    });

    const response = await request(app).get('/api/v1/marketplace/categories');
    expect(response.status).toBe(200);
    const found = response.body.data.find((entry: { slug: string }) => entry.slug === 'fashion');
    expect(found.shopCount).toBe(1);
  });

  it('lets admins create and update categories and blocks owners', async () => {
    await seedUser({ email: 'root@dukaanhub.test', roles: ['SUPER_ADMIN'] });
    const owner = await seedUser({ email: 'cat.owner@example.com', roles: ['SHOP_OWNER'] });

    const adminSession = await loginAs(app, 'root@dukaanhub.test');
    const ownerSession = await loginAs(app, owner.email);

    const created = await request(app)
      .post('/api/v1/admin/categories')
      .set('Authorization', `Bearer ${adminSession.accessToken}`)
      .send({ name: 'Pet Supplies', icon: 'paw-print' });
    expect(created.status).toBe(201);
    expect(created.body.data.slug).toBe('pet-supplies');

    const updated = await request(app)
      .patch(`/api/v1/admin/categories/${created.body.data.id}`)
      .set('Authorization', `Bearer ${adminSession.accessToken}`)
      .send({ name: 'Pet Care', isActive: false });
    expect(updated.status).toBe(200);
    expect(updated.body.data.slug).toBe('pet-supplies');

    const blocked = await request(app)
      .post('/api/v1/admin/categories')
      .set('Authorization', `Bearer ${ownerSession.accessToken}`)
      .send({ name: 'Owner Category' });
    expect(blocked.status).toBe(403);
  });
});
