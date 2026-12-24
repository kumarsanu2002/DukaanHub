import request from 'supertest';
import { app } from '../src/app';
import { prisma } from '../src/lib/prisma';
import { loginAs, seedActiveSubscription, seedUser } from './helpers';
import { makeShop } from './ops-helpers';

async function ownerWithShop(email: string, slug: string) {
  const owner = await seedUser({ email, roles: ['SHOP_OWNER'] });
  const shop = await makeShop(owner.id, slug);
  const session = await loginAs(app, email);
  return { owner, shop, session, token: `Bearer ${session.accessToken}` };
}

describe('staff accounts', () => {
  it('invites, accepts and then allows shop order access', async () => {
    const a = await ownerWithShop('staff.owner.a@example.com', 'staff-shop-a');
    const person = await seedUser({ email: 'staff.person@example.com' });
    const personSession = await loginAs(app, person.email);
    const personToken = `Bearer ${personSession.accessToken}`;

    const invited = await request(app)
      .post('/api/v1/owner/staff')
      .set('Authorization', a.token)
      .send({ email: person.email, role: 'ORDER_MANAGER' });
    expect(invited.status).toBe(201);
    expect(invited.body.data.status).toBe('INVITED');
    expect(invited.body.data.user.email).toBe(person.email);

    const staffRow = await prisma.staff.findFirstOrThrow({ where: { shopId: a.shop.id, userId: person.id } });
    expect(staffRow.acceptedAt).toBeNull();

    const note = await prisma.notification.findFirst({ where: { userId: person.id, type: 'staff.invite' } });
    expect(note).not.toBeNull();

    const invites = await request(app).get('/api/v1/staff/invites').set('Authorization', personToken);
    expect(invites.status).toBe(200);
    expect(invites.body.data).toHaveLength(1);
    expect(invites.body.data[0].shop.id).toBe(a.shop.id);

    // Not accepted yet, so the shop is still closed to this account.
    const beforeAccept = await request(app).get('/api/v1/owner/orders').set('Authorization', personToken);
    expect(beforeAccept.status).toBe(404);

    const accepted = await request(app)
      .post(`/api/v1/staff/invites/${staffRow.id}/accept`)
      .set('Authorization', personToken);
    expect(accepted.status).toBe(200);
    expect(accepted.body.data.status).toBe('ACTIVE');

    const orders = await request(app).get('/api/v1/owner/orders').set('Authorization', personToken);
    expect(orders.status).toBe(200);
    expect(orders.body.data.items).toHaveLength(0);

    const roles = await prisma.userRole.findMany({ where: { userId: person.id } });
    expect(roles.map((entry) => entry.role)).toContain('STAFF');

    const ownerNote = await prisma.notification.findFirst({ where: { userId: a.owner.id, type: 'staff.accepted' } });
    expect(ownerNote).not.toBeNull();
  });

  it('keeps staff rows inside the owner’s own shop', async () => {
    const a = await ownerWithShop('staff.owner.b@example.com', 'staff-shop-b');
    const b = await ownerWithShop('staff.owner.c@example.com', 'staff-shop-c');
    const person = await seedUser({ email: 'staff.person.b@example.com' });

    const invited = await request(app)
      .post('/api/v1/owner/staff')
      .set('Authorization', a.token)
      .send({ email: person.email, role: 'MANAGER' })
      .expect(201);
    const staffId = invited.body.data.id as string;

    const listB = await request(app).get('/api/v1/owner/staff').set('Authorization', b.token);
    expect(listB.status).toBe(200);
    expect(listB.body.data.items).toHaveLength(0);

    const patchForeign = await request(app)
      .patch(`/api/v1/owner/staff/${staffId}`)
      .set('Authorization', b.token)
      .send({ role: 'DELIVERY' });
    expect(patchForeign.status).toBe(404);

    const removeForeign = await request(app)
      .delete(`/api/v1/owner/staff/${staffId}`)
      .set('Authorization', b.token);
    expect(removeForeign.status).toBe(404);

    const stillThere = await prisma.staff.findUniqueOrThrow({ where: { id: staffId } });
    expect(stillThere.role).toBe('MANAGER');
    expect(stillThere.isActive).toBe(true);
  });

  it('refuses self, owners, unknown emails and duplicate invites', async () => {
    const a = await ownerWithShop('staff.owner.d@example.com', 'staff-shop-d');
    const otherOwner = await seedUser({ email: 'staff.other.owner@example.com', roles: ['SHOP_OWNER'] });
    await makeShop(otherOwner.id, 'staff-other-owner-shop');
    const person = await seedUser({ email: 'staff.person.c@example.com' });

    const self = await request(app)
      .post('/api/v1/owner/staff')
      .set('Authorization', a.token)
      .send({ email: a.owner.email, role: 'MANAGER' });
    expect(self.status).toBe(400);

    const owner = await request(app)
      .post('/api/v1/owner/staff')
      .set('Authorization', a.token)
      .send({ email: otherOwner.email, role: 'MANAGER' });
    expect(owner.status).toBe(400);

    const missing = await request(app)
      .post('/api/v1/owner/staff')
      .set('Authorization', a.token)
      .send({ email: 'nobody@example.com', role: 'MANAGER' });
    expect(missing.status).toBe(404);

    await request(app)
      .post('/api/v1/owner/staff')
      .set('Authorization', a.token)
      .send({ email: person.email, role: 'DELIVERY' })
      .expect(201);

    const duplicate = await request(app)
      .post('/api/v1/owner/staff')
      .set('Authorization', a.token)
      .send({ email: person.email, role: 'DELIVERY' });
    expect(duplicate.status).toBe(409);
  });

  it('deactivating removes shop access and the STAFF role', async () => {
    const a = await ownerWithShop('staff.owner.e@example.com', 'staff-shop-e');
    const person = await seedUser({ email: 'staff.person.d@example.com' });
    const personSession = await loginAs(app, person.email);
    const personToken = `Bearer ${personSession.accessToken}`;

    const invited = await request(app)
      .post('/api/v1/owner/staff')
      .set('Authorization', a.token)
      .send({ email: person.email, role: 'ORDER_MANAGER' })
      .expect(201);
    const staffId = invited.body.data.id as string;
    await request(app).post(`/api/v1/staff/invites/${staffId}/accept`).set('Authorization', personToken).expect(200);
    await request(app).get('/api/v1/owner/orders').set('Authorization', personToken).expect(200);

    const removed = await request(app).delete(`/api/v1/owner/staff/${staffId}`).set('Authorization', a.token);
    expect(removed.status).toBe(204);

    // The STAFF role is gone, so the route guard stops the request.
    const blocked = await request(app).get('/api/v1/owner/orders').set('Authorization', personToken);
    expect(blocked.status).toBe(403);
    expect(blocked.body.error.code).toBe('FORBIDDEN');

    const roles = await prisma.userRole.findMany({ where: { userId: person.id, role: 'STAFF' } });
    expect(roles).toHaveLength(0);
  });

  it('lets a person decline an invite', async () => {
    const a = await ownerWithShop('staff.owner.f@example.com', 'staff-shop-f');
    const person = await seedUser({ email: 'staff.person.e@example.com' });
    const personSession = await loginAs(app, person.email);

    const invited = await request(app)
      .post('/api/v1/owner/staff')
      .set('Authorization', a.token)
      .send({ email: person.email, role: 'DELIVERY' })
      .expect(201);

    const declined = await request(app)
      .post(`/api/v1/staff/invites/${invited.body.data.id}/decline`)
      .set('Authorization', `Bearer ${personSession.accessToken}`);
    expect(declined.status).toBe(204);

    expect(await prisma.staff.count({ where: { shopId: a.shop.id } })).toBe(0);
    expect(await prisma.userRole.count({ where: { userId: person.id, role: 'STAFF' } })).toBe(0);
  });

  it('keeps customers and staff out of staff management', async () => {
    const a = await ownerWithShop('staff.owner.g@example.com', 'staff-shop-g');
    const customer = await seedUser({ email: 'staff.customer@example.com' });
    const staffUser = await seedUser({ email: 'staff.member.g@example.com', roles: ['STAFF'] });
    await prisma.staff.create({
      data: { shopId: a.shop.id, userId: staffUser.id, role: 'MANAGER', acceptedAt: new Date() },
    });

    for (const email of [customer.email, staffUser.email]) {
      const session = await loginAs(app, email);
      const list = await request(app).get('/api/v1/owner/staff').set('Authorization', `Bearer ${session.accessToken}`);
      const invite = await request(app)
        .post('/api/v1/owner/staff')
        .set('Authorization', `Bearer ${session.accessToken}`)
        .send({ email: customer.email, role: 'MANAGER' });
      expect(list.status).toBe(403);
      expect(invite.status).toBe(403);
    }
  });

  it('blocks staff invites until a plan is active', async () => {
    const owner = await seedUser({ email: 'staff.noplan@example.com', roles: ['SHOP_OWNER'] });
    const shop = await makeShop(owner.id, 'staff-noplan-shop', { plan: false });
    const person = await seedUser({ email: 'staff.noplan.person@example.com' });
    const session = await loginAs(app, owner.email);
    const token = `Bearer ${session.accessToken}`;

    const blocked = await request(app)
      .post('/api/v1/owner/staff')
      .set('Authorization', token)
      .send({ email: person.email, role: 'MANAGER' });
    expect(blocked.status).toBe(403);
    expect(blocked.body.error.code).toBe('PLAN_REQUIRED');
    expect(await prisma.staff.count({ where: { shopId: shop.id } })).toBe(0);

    const list = await request(app).get('/api/v1/owner/staff').set('Authorization', token);
    expect(list.body.data.planActive).toBe(false);

    await seedActiveSubscription(shop.id);
    const allowed = await request(app)
      .post('/api/v1/owner/staff')
      .set('Authorization', token)
      .send({ email: person.email, role: 'MANAGER' });
    expect(allowed.status).toBe(201);
  });

  it('enforces the plan staff limit', async () => {
    const a = await ownerWithShop('staff.owner.h@example.com', 'staff-shop-h');
    const plan = await prisma.subscriptionPlan.create({
      data: {
        name: 'Solo',
        slug: 'solo-test',
        priceMonthly: 0,
        priceYearly: 0,
        staffLimit: 1,
      },
    });
    await prisma.shopSubscription.update({
      where: { shopId: a.shop.id },
      data: { planId: plan.id, amount: 0 },
    });

    const first = await seedUser({ email: 'staff.limit.one@example.com' });
    const second = await seedUser({ email: 'staff.limit.two@example.com' });

    await request(app)
      .post('/api/v1/owner/staff')
      .set('Authorization', a.token)
      .send({ email: first.email, role: 'DELIVERY' })
      .expect(201);

    const blocked = await request(app)
      .post('/api/v1/owner/staff')
      .set('Authorization', a.token)
      .send({ email: second.email, role: 'DELIVERY' });
    expect(blocked.status).toBe(403);
    expect(blocked.body.error.code).toBe('PLAN_LIMIT_REACHED');
  });

  it('requires authentication on staff routes', async () => {
    expect((await request(app).get('/api/v1/owner/staff')).status).toBe(401);
    expect((await request(app).get('/api/v1/staff/invites')).status).toBe(401);
  });
});
