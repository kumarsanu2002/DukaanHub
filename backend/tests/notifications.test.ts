import request from 'supertest';
import { app } from '../src/app';
import { prisma } from '../src/lib/prisma';
import { loginAs, seedUser } from './helpers';
import { addStaff, makeProduct, makeShop } from './ops-helpers';

async function notifyUser(userId: string, title: string) {
  return prisma.notification.create({
    data: { userId, type: 'test', title, body: 'Test body' },
  });
}

describe('notification centre', () => {
  it('lists only the signed-in user’s notifications', async () => {
    const a = await seedUser({ email: 'notify.a@example.com' });
    const b = await seedUser({ email: 'notify.b@example.com' });
    await notifyUser(a.id, 'For A');
    await notifyUser(b.id, 'For B');

    const sessionA = await loginAs(app, a.email);
    const sessionB = await loginAs(app, b.email);
    const tokenA = `Bearer ${sessionA.accessToken}`;
    const tokenB = `Bearer ${sessionB.accessToken}`;

    const listA = await request(app).get('/api/v1/notifications').set('Authorization', tokenA);
    expect(listA.status).toBe(200);
    expect(listA.body.data.items).toHaveLength(1);
    expect(listA.body.data.items[0].title).toBe('For A');
    expect(listA.body.data.unread).toBe(1);

    const listB = await request(app).get('/api/v1/notifications').set('Authorization', tokenB);
    expect(listB.body.data.items).toHaveLength(1);
    expect(listB.body.data.items[0].title).toBe('For B');
  });

  it('does not let one user read or change another user’s notification', async () => {
    const a = await seedUser({ email: 'notify.c@example.com' });
    const b = await seedUser({ email: 'notify.d@example.com' });
    const noteA = await notifyUser(a.id, 'Private A');

    const sessionB = await loginAs(app, b.email);
    const tokenB = `Bearer ${sessionB.accessToken}`;

    const read = await request(app)
      .post(`/api/v1/notifications/${noteA.id}/read`)
      .set('Authorization', tokenB);
    expect(read.status).toBe(404);

    const after = await prisma.notification.findUniqueOrThrow({ where: { id: noteA.id } });
    expect(after.isRead).toBe(false);

    const markAll = await request(app).post('/api/v1/notifications/read-all').set('Authorization', tokenB);
    expect(markAll.status).toBe(200);
    expect(markAll.body.data.updated).toBe(0);

    const stillUnread = await prisma.notification.findUniqueOrThrow({ where: { id: noteA.id } });
    expect(stillUnread.isRead).toBe(false);
  });

  it('marks one and all notifications read for the owner', async () => {
    const user = await seedUser({ email: 'notify.e@example.com' });
    const first = await notifyUser(user.id, 'First');
    const second = await notifyUser(user.id, 'Second');
    const session = await loginAs(app, user.email);
    const token = `Bearer ${session.accessToken}`;

    const count = await request(app).get('/api/v1/notifications/unread-count').set('Authorization', token);
    expect(count.body.data.unread).toBe(2);

    const read = await request(app).post(`/api/v1/notifications/${first.id}/read`).set('Authorization', token);
    expect(read.status).toBe(200);

    const afterOne = await request(app).get('/api/v1/notifications/unread-count').set('Authorization', token);
    expect(afterOne.body.data.unread).toBe(1);

    const unreadOnly = await request(app)
      .get('/api/v1/notifications?unreadOnly=true')
      .set('Authorization', token);
    expect(unreadOnly.body.data.items).toHaveLength(1);
    expect(unreadOnly.body.data.items[0].id).toBe(second.id);

    const all = await request(app).post('/api/v1/notifications/read-all').set('Authorization', token);
    expect(all.body.data.updated).toBe(1);

    const afterAll = await request(app).get('/api/v1/notifications/unread-count').set('Authorization', token);
    expect(afterAll.body.data.unread).toBe(0);
  });

  it('keeps push subscriptions private to the signed-in user', async () => {
    const a = await seedUser({ email: 'push.a@example.com' });
    const b = await seedUser({ email: 'push.b@example.com' });
    const sessionA = await loginAs(app, a.email);
    const sessionB = await loginAs(app, b.email);
    const tokenA = `Bearer ${sessionA.accessToken}`;
    const tokenB = `Bearer ${sessionB.accessToken}`;

    const key = await request(app).get('/api/v1/push/public-key');
    expect(key.status).toBe(200);
    expect(key.body.data).toHaveProperty('enabled');
    expect(key.body.data).toHaveProperty('publicKey');

    const endpoint = 'https://push.example.test/subscription-a';
    const subscribed = await request(app)
      .post('/api/v1/push/subscriptions')
      .set('Authorization', tokenA)
      .send({ endpoint, keys: { p256dh: 'key-a', auth: 'auth-a' } });
    expect(subscribed.status).toBe(201);

    // B cannot delete A's subscription by sending the same endpoint.
    const foreignDelete = await request(app)
      .delete('/api/v1/push/subscriptions')
      .set('Authorization', tokenB)
      .send({ endpoint });
    expect(foreignDelete.status).toBe(200);
    expect(await prisma.pushSubscription.count({ where: { endpoint } })).toBe(1);

    const ownDelete = await request(app)
      .delete('/api/v1/push/subscriptions')
      .set('Authorization', tokenA)
      .send({ endpoint });
    expect(ownDelete.status).toBe(200);
    expect(await prisma.pushSubscription.count({ where: { endpoint } })).toBe(0);
  });

  it('requires authentication for notifications and push', async () => {
    expect((await request(app).get('/api/v1/notifications')).status).toBe(401);
    expect((await request(app).get('/api/v1/notifications/unread-count')).status).toBe(401);
    expect(
      (await request(app).post('/api/v1/push/subscriptions').send({ endpoint: 'https://x.test', keys: {} })).status,
    ).toBe(401);
  });
});

describe('order notifications', () => {
  it('tells the shop team about a new order and the customer about progress', async () => {
    const owner = await seedUser({ email: 'notify.owner@example.com', roles: ['SHOP_OWNER'] });
    const shop = await makeShop(owner.id, 'notify-shop');
    const manager = await seedUser({ email: 'notify.manager@example.com' });
    const staff = await addStaff(shop.id, manager.id, 'ORDER_MANAGER');
    expect(staff.acceptedAt).not.toBeNull();

    const customer = await seedUser({ email: 'notify.customer@example.com' });
    const product = await makeProduct(shop.id, { price: 150 });
    const ownerSession = await loginAs(app, owner.email);
    const customerSession = await loginAs(app, customer.email);

    await request(app)
      .post('/api/v1/cart/items')
      .set('Authorization', `Bearer ${customerSession.accessToken}`)
      .send({ productId: product.id, quantity: 1 })
      .expect(201);

    const placed = await request(app)
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${customerSession.accessToken}`)
      .send({ deliveryMethod: 'PICKUP' });
    expect(placed.status).toBe(201);
    const orderId = placed.body.data.id as string;

    const ownerNote = await prisma.notification.findFirst({ where: { userId: owner.id, type: 'order.new' } });
    const managerNote = await prisma.notification.findFirst({ where: { userId: manager.id, type: 'order.new' } });
    expect(ownerNote).not.toBeNull();
    expect(managerNote).not.toBeNull();

    await request(app)
      .patch(`/api/v1/owner/orders/${orderId}/status`)
      .set('Authorization', `Bearer ${ownerSession.accessToken}`)
      .send({ status: 'ACCEPTED' })
      .expect(200);

    const customerNote = await prisma.notification.findFirst({
      where: { userId: customer.id, type: 'order.status' },
    });
    expect(customerNote).not.toBeNull();
    expect(customerNote?.title).toMatch(/accepted/i);
  });

  it('tells the shop team when a payment proof arrives', async () => {
    const owner = await seedUser({ email: 'notify.proof.owner@example.com', roles: ['SHOP_OWNER'] });
    const shop = await makeShop(owner.id, 'notify-proof-shop');
    const customer = await seedUser({ email: 'notify.proof.customer@example.com' });
    const product = await makeProduct(shop.id);
    const customerSession = await loginAs(app, customer.email);

    await request(app)
      .post('/api/v1/cart/items')
      .set('Authorization', `Bearer ${customerSession.accessToken}`)
      .send({ productId: product.id, quantity: 1 })
      .expect(201);
    const placed = await request(app)
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${customerSession.accessToken}`)
      .send({ deliveryMethod: 'PICKUP' })
      .expect(201);

    const png = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
      'base64',
    );
    await request(app)
      .post(`/api/v1/orders/${placed.body.data.id}/payment-proof`)
      .set('Authorization', `Bearer ${customerSession.accessToken}`)
      .attach('proof', png, { filename: 'proof.png', contentType: 'image/png' })
      .expect(201);

    const proofNote = await prisma.notification.findFirst({
      where: { userId: owner.id, type: 'order.payment.proof' },
    });
    expect(proofNote).not.toBeNull();
  });
});
