import request from 'supertest';
import { app } from '../src/app';
import { prisma } from '../src/lib/prisma';
import { loginAs, seedUser } from './helpers';
import { addStaff, makeOrder, makeShop } from './ops-helpers';

async function setup(slug: string, ownerEmail: string) {
  const owner = await seedUser({ email: ownerEmail, roles: ['SHOP_OWNER'] });
  const shop = await makeShop(owner.id, slug);
  const customer = await seedUser({ email: `${slug}.customer@example.com` });
  const session = await loginAs(app, ownerEmail);
  return { owner, shop, customer, token: `Bearer ${session.accessToken}` };
}

describe('delivery assignment', () => {
  it('assigns a delivery to accepted staff and notifies them', async () => {
    const ctx = await setup('deliver-a', 'deliver.owner.a@example.com');
    const rider = await seedUser({ email: 'rider.a@example.com' });
    const staff = await addStaff(ctx.shop.id, rider.id, 'DELIVERY');
    const order = await makeOrder({ shopId: ctx.shop.id, customerId: ctx.customer.id });
    const deliveryId = order.delivery!.id;

    const assigned = await request(app)
      .patch(`/api/v1/owner/deliveries/${deliveryId}/assign`)
      .set('Authorization', ctx.token)
      .send({ staffId: staff.id, trackingNote: 'Call before you arrive' });

    expect(assigned.status).toBe(200);
    expect(assigned.body.data.status).toBe('ASSIGNED');
    expect(assigned.body.data.assigneeStaffId).toBe(staff.id);
    expect(assigned.body.data.assigneeName).toBe(rider.fullName);

    const note = await prisma.notification.findFirst({
      where: { userId: rider.id, type: 'delivery.assigned' },
    });
    expect(note).not.toBeNull();

    const history = await prisma.orderStatusHistory.findFirst({
      where: { orderId: order.id, note: { contains: 'Delivery assigned' } },
    });
    expect(history).not.toBeNull();
  });

  it('shows delivery staff only their own assigned deliveries', async () => {
    const ctx = await setup('deliver-b', 'deliver.owner.b@example.com');
    const rider = await seedUser({ email: 'rider.b@example.com' });
    const otherRider = await seedUser({ email: 'rider.b2@example.com' });
    const staff = await addStaff(ctx.shop.id, rider.id, 'DELIVERY');
    const otherStaff = await addStaff(ctx.shop.id, otherRider.id, 'DELIVERY');

    const mine = await makeOrder({ shopId: ctx.shop.id, customerId: ctx.customer.id });
    const theirs = await makeOrder({ shopId: ctx.shop.id, customerId: ctx.customer.id });

    await request(app)
      .patch(`/api/v1/owner/deliveries/${mine.delivery!.id}/assign`)
      .set('Authorization', ctx.token)
      .send({ staffId: staff.id })
      .expect(200);
    await request(app)
      .patch(`/api/v1/owner/deliveries/${theirs.delivery!.id}/assign`)
      .set('Authorization', ctx.token)
      .send({ staffId: otherStaff.id })
      .expect(200);

    const riderSession = await loginAs(app, rider.email);
    const riderToken = `Bearer ${riderSession.accessToken}`;

    const list = await request(app).get('/api/v1/owner/deliveries').set('Authorization', riderToken);
    expect(list.status).toBe(200);
    expect(list.body.data.items).toHaveLength(1);
    expect(list.body.data.items[0].id).toBe(mine.delivery!.id);

    const foreign = await request(app)
      .get(`/api/v1/owner/deliveries/${theirs.delivery!.id}`)
      .set('Authorization', riderToken);
    expect(foreign.status).toBe(404);

    const assignAsRider = await request(app)
      .patch(`/api/v1/owner/deliveries/${mine.delivery!.id}/assign`)
      .set('Authorization', riderToken)
      .send({ assigneeName: 'Some rider' });
    expect(assignAsRider.status).toBe(403);

    const ownerList = await request(app).get('/api/v1/owner/deliveries').set('Authorization', ctx.token);
    expect(ownerList.body.data.items).toHaveLength(2);
  });

  it('moves the order with the delivery status', async () => {
    const ctx = await setup('deliver-c', 'deliver.owner.c@example.com');
    const rider = await seedUser({ email: 'rider.c@example.com' });
    const staff = await addStaff(ctx.shop.id, rider.id, 'DELIVERY');
    const order = await makeOrder({ shopId: ctx.shop.id, customerId: ctx.customer.id, status: 'ACCEPTED' });
    const deliveryId = order.delivery!.id;

    await request(app)
      .patch(`/api/v1/owner/deliveries/${deliveryId}/assign`)
      .set('Authorization', ctx.token)
      .send({ staffId: staff.id })
      .expect(200);

    const started = await request(app)
      .patch(`/api/v1/owner/deliveries/${deliveryId}`)
      .set('Authorization', ctx.token)
      .send({ status: 'OUT_FOR_DELIVERY' });
    expect(started.status).toBe(200);
    expect(started.body.data.status).toBe('OUT_FOR_DELIVERY');

    const orderStarted = await prisma.order.findUniqueOrThrow({ where: { id: order.id } });
    expect(orderStarted.status).toBe('OUT_FOR_DELIVERY');

    const delivered = await request(app)
      .patch(`/api/v1/owner/deliveries/${deliveryId}`)
      .set('Authorization', ctx.token)
      .send({ status: 'DELIVERED' });
    expect(delivered.status).toBe(200);
    expect(delivered.body.data.deliveredAt).not.toBeNull();

    const orderDone = await prisma.order.findUniqueOrThrow({ where: { id: order.id } });
    expect(orderDone.status).toBe('DELIVERED');
    expect(orderDone.completedAt).not.toBeNull();

    const customerNote = await prisma.notification.findFirst({
      where: { userId: ctx.customer.id, type: 'delivery.delivered' },
    });
    expect(customerNote).not.toBeNull();

    const closed = await request(app)
      .patch(`/api/v1/owner/deliveries/${deliveryId}`)
      .set('Authorization', ctx.token)
      .send({ status: 'OUT_FOR_DELIVERY' });
    expect(closed.status).toBe(400);
  });

  it('keeps deliveries and assignees inside one shop', async () => {
    const a = await setup('deliver-d', 'deliver.owner.d@example.com');
    const b = await setup('deliver-e', 'deliver.owner.e@example.com');
    const bRider = await seedUser({ email: 'rider.e@example.com' });
    const bStaff = await addStaff(b.shop.id, bRider.id, 'DELIVERY');
    const orderA = await makeOrder({ shopId: a.shop.id, customerId: a.customer.id });

    const readForeign = await request(app)
      .get(`/api/v1/owner/deliveries/${orderA.delivery!.id}`)
      .set('Authorization', b.token);
    expect(readForeign.status).toBe(404);

    const assignForeign = await request(app)
      .patch(`/api/v1/owner/deliveries/${orderA.delivery!.id}/assign`)
      .set('Authorization', b.token)
      .send({ staffId: bStaff.id });
    expect(assignForeign.status).toBe(404);

    // A rider from another shop cannot be assigned to a delivery here.
    const foreignStaff = await request(app)
      .patch(`/api/v1/owner/deliveries/${orderA.delivery!.id}/assign`)
      .set('Authorization', a.token)
      .send({ staffId: bStaff.id });
    expect(foreignStaff.status).toBe(400);

    const untouched = await prisma.delivery.findUniqueOrThrow({ where: { id: orderA.delivery!.id } });
    expect(untouched.assigneeStaffId).toBeNull();
  });

  it('needs an assignee before a delivery can start', async () => {
    const ctx = await setup('deliver-f', 'deliver.owner.f@example.com');
    const order = await makeOrder({ shopId: ctx.shop.id, customerId: ctx.customer.id, status: 'ACCEPTED' });

    const started = await request(app)
      .patch(`/api/v1/owner/deliveries/${order.delivery!.id}`)
      .set('Authorization', ctx.token)
      .send({ status: 'OUT_FOR_DELIVERY' });
    expect(started.status).toBe(400);
    expect(started.body.error.message).toMatch(/Assign this delivery/);
  });

  it('requires authentication on delivery routes', async () => {
    expect((await request(app).get('/api/v1/owner/deliveries')).status).toBe(401);
  });
});
