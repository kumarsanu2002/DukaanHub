import request from 'supertest';
import { app } from '../src/app';
import { prisma } from '../src/lib/prisma';
import { emailService } from '../src/services/email.service';
import { loginAs, seedActiveSubscription, seedShop, seedUser } from './helpers';

function tokenFromMail(spy: jest.SpyInstance, path: string) {
  const calls = spy.mock.calls.map((args) => String((args[0] as { text: string }).text));
  const match = calls.join('\n').match(new RegExp(`${path}\\?token=([a-f0-9]+)`));
  if (!match) throw new Error(`No token found for ${path}`);
  return match[1] as string;
}

describe('password reset and email verification', () => {
  it('resets a password with the emailed link and invalidates the token', async () => {
    await seedUser({ email: 'reset@example.com' });
    const spy = jest.spyOn(emailService, 'sendSafe').mockResolvedValue(true);

    expect((await request(app).post('/api/v1/auth/forgot-password').send({ email: 'reset@example.com' })).status).toBe(200);
    expect((await request(app).post('/api/v1/auth/forgot-password').send({ email: 'nobody@example.com' })).status).toBe(200);
    const token = tokenFromMail(spy, '/reset-password');

    const reset = await request(app).post('/api/v1/auth/reset-password').send({ token, password: 'NewPass1234' });
    expect(reset.status).toBe(200);
    await expect(loginAs(app, 'reset@example.com', 'NewPass1234')).resolves.toBeTruthy();

    const reuse = await request(app).post('/api/v1/auth/reset-password').send({ token, password: 'OtherPass1234' });
    expect(reuse.status).toBe(400);
    spy.mockRestore();
  });

  it('verifies an email address with the emailed link', async () => {
    const user = await seedUser({ email: 'verify@example.com' });
    const session = await loginAs(app, 'verify@example.com');
    const spy = jest.spyOn(emailService, 'sendSafe').mockResolvedValue(true);

    const sent = await request(app).post('/api/v1/auth/verify-email/send').set('Authorization', `Bearer ${session.accessToken}`);
    expect(sent.status).toBe(200);
    expect(sent.body.data.sent).toBe(true);
    const token = tokenFromMail(spy, '/verify-email');

    const verified = await request(app).post('/api/v1/auth/verify-email').send({ token });
    expect(verified.status).toBe(200);
    const row = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(row.emailVerifiedAt).not.toBeNull();
    spy.mockRestore();
  });
});

describe('saved addresses and favourites', () => {
  it('keeps saved addresses private to their owner', async () => {
    await seedUser({ email: 'addr.a@example.com' });
    await seedUser({ email: 'addr.b@example.com' });
    const a = await loginAs(app, 'addr.a@example.com');
    const b = await loginAs(app, 'addr.b@example.com');
    const body = { label: 'Home', recipientName: 'Asha', phone: '+919800000001', line1: '12 MG Road', city: 'Pune', state: 'Maharashtra', postalCode: '411001' };

    const created = await request(app).post('/api/v1/addresses').set('Authorization', `Bearer ${a.accessToken}`).send(body);
    expect(created.status).toBe(201);
    expect(created.body.data.isDefault).toBe(true);

    expect((await request(app).patch(`/api/v1/addresses/${created.body.data.id}`).set('Authorization', `Bearer ${b.accessToken}`).send({ city: 'Mumbai' })).status).toBe(404);
    expect((await request(app).delete(`/api/v1/addresses/${created.body.data.id}`).set('Authorization', `Bearer ${b.accessToken}`)).status).toBe(404);
    expect((await request(app).get('/api/v1/addresses').set('Authorization', `Bearer ${a.accessToken}`)).body.data).toHaveLength(1);
    expect((await request(app).delete(`/api/v1/addresses/${created.body.data.id}`).set('Authorization', `Bearer ${a.accessToken}`)).status).toBe(204);
  });

  it('saves and removes a visible shop in favourites', async () => {
    const owner = await seedUser({ email: 'fav.owner@example.com', roles: ['SHOP_OWNER'] });
    const shop = await seedShop(owner.id, 'fav-shop');
    await seedActiveSubscription(shop.id);
    await seedUser({ email: 'fav.buyer@example.com' });
    const buyer = await loginAs(app, 'fav.buyer@example.com');

    expect((await request(app).post(`/api/v1/favorites/${shop.id}`).set('Authorization', `Bearer ${buyer.accessToken}`)).status).toBe(200);
    const list = await request(app).get('/api/v1/favorites').set('Authorization', `Bearer ${buyer.accessToken}`);
    expect(list.body.data.map((item: { shopId: string }) => item.shopId)).toEqual([shop.id]);
    expect((await request(app).delete(`/api/v1/favorites/${shop.id}`).set('Authorization', `Bearer ${buyer.accessToken}`)).status).toBe(200);
    expect((await request(app).get('/api/v1/favorites').set('Authorization', `Bearer ${buyer.accessToken}`)).body.data).toEqual([]);
  });
});

describe('reviews, coupons and owner alert email', () => {
  it('accepts one review per delivered paid order and lets the owner reply', async () => {
    const owner = await seedUser({ email: 'rev.owner@example.com', roles: ['SHOP_OWNER'] });
    const shop = await seedShop(owner.id, 'review-shop');
    await seedActiveSubscription(shop.id);
    const ownerSession = await loginAs(app, 'rev.owner@example.com');
    await seedUser({ email: 'rev.buyer@example.com' });
    const buyer = await loginAs(app, 'rev.buyer@example.com');
    const buyerRow = await prisma.user.findUniqueOrThrow({ where: { email: 'rev.buyer@example.com' } });
    const order = await prisma.order.create({
      data: { orderNumber: 'DH-REV-0001', customerId: buyerRow.id, shopId: shop.id, status: 'DELIVERED', paymentStatus: 'PAID', subtotal: 499, total: 499 },
    });

    const created = await request(app).post('/api/v1/reviews').set('Authorization', `Bearer ${buyer.accessToken}`).send({ orderId: order.id, rating: 5, comment: 'Great service' });
    expect(created.status).toBe(201);
    expect((await request(app).post('/api/v1/reviews').set('Authorization', `Bearer ${buyer.accessToken}`).send({ orderId: order.id, rating: 4 })).status).toBe(409);

    const publicList = await request(app).get('/api/v1/reviews/shop/review-shop');
    expect(publicList.body.data.ratingCount).toBe(1);
    expect(publicList.body.data.ratingAvg).toBe(5);

    const reply = await request(app)
      .patch(`/api/v1/owner/reviews/${created.body.data.id}/reply`)
      .set('Authorization', `Bearer ${ownerSession.accessToken}`)
      .send({ reply: 'Thank you!' });
    expect(reply.status).toBe(200);
    expect((await request(app).get('/api/v1/reviews/shop/review-shop')).body.data.items[0].ownerReply).toBe('Thank you!');
  });

  it('applies a coupon at checkout and emails the owner about the new order', async () => {
    const owner = await seedUser({ email: 'coupon.owner@example.com', roles: ['SHOP_OWNER'] });
    const shop = await seedShop(owner.id, 'coupon-shop');
    await seedActiveSubscription(shop.id);
    await prisma.shop.update({ where: { id: shop.id }, data: { pickupEnabled: true, upiId: 'coupon@upi' } });
    const ownerSession = await loginAs(app, 'coupon.owner@example.com');
    const product = await prisma.product.create({
      data: { shopId: shop.id, name: 'Kurta', slug: 'kurta', price: 500, stockQuantity: 5, isActive: true },
    });
    await seedUser({ email: 'coupon.buyer@example.com' });
    const buyer = await loginAs(app, 'coupon.buyer@example.com');

    const coupon = await request(app).post('/api/v1/owner/coupons').set('Authorization', `Bearer ${ownerSession.accessToken}`).send({ code: 'save10', type: 'PERCENT', value: 10, minOrderAmount: 100 });
    expect(coupon.status).toBe(201);
    expect(coupon.body.data.code).toBe('SAVE10');

    expect((await request(app).post('/api/v1/cart/items').set('Authorization', `Bearer ${buyer.accessToken}`).send({ productId: product.id, quantity: 1 })).status).toBe(201);
    const badQuote = await request(app).get('/api/v1/orders/checkout-summary?deliveryMethod=PICKUP&couponCode=NOPE').set('Authorization', `Bearer ${buyer.accessToken}`);
    expect(badQuote.status).toBe(400);

    const quote = await request(app).get('/api/v1/orders/checkout-summary?deliveryMethod=PICKUP&couponCode=SAVE10').set('Authorization', `Bearer ${buyer.accessToken}`);
    expect(quote.body.data.discountTotal).toBe(50);
    expect(quote.body.data.total).toBe(450);

    const mailSpy = jest.spyOn(emailService, 'sendSafe').mockResolvedValue(true);
    const order = await request(app).post('/api/v1/orders').set('Authorization', `Bearer ${buyer.accessToken}`).send({ deliveryMethod: 'PICKUP', couponCode: 'save10' });
    expect(order.status).toBe(201);
    expect(order.body.data.total).toBe(450);
    expect(order.body.data.couponCode).toBe('SAVE10');
    expect(mailSpy.mock.calls.some((args) => String((args[0] as { subject: string }).subject).includes('New order'))).toBe(true);
    mailSpy.mockRestore();

    const used = await prisma.coupon.findUniqueOrThrow({ where: { id: coupon.body.data.id } });
    expect(used.usedCount).toBe(1);
  });
});
