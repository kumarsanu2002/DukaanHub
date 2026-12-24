import request from 'supertest';
import { app } from '../src/app';
import { prisma } from '../src/lib/prisma';
import { loginAs, seedShop, seedUser } from './helpers';

describe('admin access control', () => {
  it('blocks customers and shop owners from admin routes', async () => {
    await seedUser({ email: 'plain@example.com' });
    const owner = await seedUser({ email: 'owner.admin-test@example.com', roles: ['SHOP_OWNER'] });

    const customerSession = await loginAs(app, 'plain@example.com');
    const ownerSession = await loginAs(app, 'owner.admin-test@example.com');

    const customerResponse = await request(app)
      .get('/api/v1/admin/dashboard')
      .set('Authorization', `Bearer ${customerSession.accessToken}`);
    const ownerResponse = await request(app)
      .get('/api/v1/admin/dashboard')
      .set('Authorization', `Bearer ${ownerSession.accessToken}`);

    expect(customerResponse.status).toBe(403);
    expect(ownerResponse.status).toBe(403);
    expect(owner.id).toEqual(expect.any(String));
  });

  it('returns real platform counts to a super admin', async () => {
    const admin = await seedUser({ email: 'admin@dukaanhub.test', roles: ['SUPER_ADMIN'] });
    const owner = await seedUser({ email: 'owner.counts@example.com', roles: ['SHOP_OWNER'] });
    await seedShop(owner.id, 'counted-shop');
    await seedUser({ email: 'pending.owner@example.com', roles: ['SHOP_OWNER'] });
    await prisma.shop.create({
      data: { ownerId: owner.id, name: 'Pending Shop', slug: 'pending-shop', status: 'PENDING' },
    });

    const session = await loginAs(app, admin.email);
    const response = await request(app)
      .get('/api/v1/admin/dashboard')
      .set('Authorization', `Bearer ${session.accessToken}`);

    expect(response.status).toBe(200);
    expect(response.body.data.shops).toBe(2);
    expect(response.body.data.pendingShops).toBe(1);
    expect(response.body.data.users).toBe(3);
  });

  it('suspends a user, revokes their sessions and writes an audit log', async () => {
    await seedUser({ email: 'root@dukaanhub.test', roles: ['SUPER_ADMIN'] });
    const target = await seedUser({ email: 'bad.actor@example.com' });
    const targetSession = await loginAs(app, target.email);
    const adminSession = await loginAs(app, 'root@dukaanhub.test');

    const suspend = await request(app)
      .patch(`/api/v1/admin/users/${target.id}/status`)
      .set('Authorization', `Bearer ${adminSession.accessToken}`)
      .send({ isActive: false });
    expect(suspend.status).toBe(200);

    const meAfter = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${targetSession.accessToken}`);
    expect(meAfter.status).toBe(401);

    const refreshAfter = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', targetSession.cookies);
    expect(refreshAfter.status).toBe(401);

    const audit = await prisma.auditLog.findFirst({ where: { action: 'admin.user.suspend' } });
    expect(audit).not.toBeNull();
    expect(audit?.entityId).toBe(target.id);
  });

  it('prevents an admin from disabling their own account', async () => {
    const admin = await seedUser({ email: 'self@dukaanhub.test', roles: ['SUPER_ADMIN'] });
    const session = await loginAs(app, admin.email);
    const response = await request(app)
      .patch(`/api/v1/admin/users/${admin.id}/status`)
      .set('Authorization', `Bearer ${session.accessToken}`)
      .send({ isActive: false });
    expect(response.status).toBe(400);
  });
});
