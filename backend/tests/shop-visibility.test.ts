import request from 'supertest';
import { app } from '../src/app';
import { prisma } from '../src/lib/prisma';
import { loginAs, seedActiveSubscription, seedShop, seedUser } from './helpers';

const DAY = 24 * 60 * 60 * 1000;

async function seedPlan() {
  return prisma.subscriptionPlan.create({
    data: {
      name: 'Monthly',
      slug: `visibility-${Math.random().toString(36).slice(2, 8)}`,
      billingCycle: 'MONTHLY',
      priceMonthly: 299,
      priceYearly: 3000,
      staffLimit: 10,
      features: ['Feature one'],
    },
  });
}

async function seedSubscription(
  shopId: string,
  planId: string,
  input: { status: 'ACTIVE' | 'PAST_DUE' | 'EXPIRED'; endsAt: Date; graceEndsAt: Date },
) {
  return prisma.shopSubscription.create({
    data: {
      shopId,
      planId,
      status: input.status,
      billingCycle: 'MONTHLY',
      amount: 299,
      startsAt: new Date(input.endsAt.getTime() - 30 * DAY),
      endsAt: input.endsAt,
      graceEndsAt: input.graceEndsAt,
    },
  });
}

describe('shop visibility and plan expiry', () => {
  it('hides an approved shop until it takes a plan, then shows it', async () => {
    const owner = await seedUser({ email: 'visibility.noplan@example.com', roles: ['SHOP_OWNER'] });
    const shop = await seedShop(owner.id, 'noplan-shop');

    const before = await request(app).get('/api/v1/marketplace/shops');
    expect(before.body.data.map((item: { slug: string }) => item.slug)).not.toContain('noplan-shop');
    expect((await request(app).get('/api/v1/marketplace/shops/noplan-shop')).status).toBe(404);
    expect((await request(app).get('/store/noplan-shop')).status).toBe(404);
    expect((await request(app).get('/sitemap.xml')).text).not.toContain('/store/noplan-shop');

    await seedActiveSubscription(shop.id);

    const after = await request(app).get('/api/v1/marketplace/shops');
    expect(after.body.data.map((item: { slug: string }) => item.slug)).toContain('noplan-shop');
    expect((await request(app).get('/api/v1/marketplace/shops/noplan-shop')).status).toBe(200);
    expect((await request(app).get('/store/noplan-shop')).status).toBe(200);
    expect((await request(app).get('/sitemap.xml')).text).toContain('/store/noplan-shop');
  });

  it('hides an expired shop from customers but keeps its data', async () => {
    const owner = await seedUser({ email: 'visibility.expired@example.com', roles: ['SHOP_OWNER'] });
    const shop = await seedShop(owner.id, 'expired-shop');
    const plan = await seedPlan();
    const now = Date.now();
    await seedSubscription(shop.id, plan.id, {
      status: 'EXPIRED',
      endsAt: new Date(now - 10 * DAY),
      graceEndsAt: new Date(now - 3 * DAY),
    });
    const product = await prisma.product.create({
      data: { shopId: shop.id, name: 'Cotton Kurta', slug: 'cotton-kurta', price: 499, stockQuantity: 5, isActive: true },
    });

    const listing = await request(app).get('/api/v1/marketplace/shops');
    expect(listing.body.data.map((item: { slug: string }) => item.slug)).not.toContain('expired-shop');

    expect((await request(app).get('/api/v1/marketplace/shops/expired-shop')).status).toBe(404);
    expect((await request(app).get('/store/expired-shop')).status).toBe(404);
    const sitemap = await request(app).get('/sitemap.xml');
    expect(sitemap.text).not.toContain('/store/expired-shop');

    await seedUser({ email: 'visibility.buyer@example.com' });
    const buyer = await loginAs(app, 'visibility.buyer@example.com');
    const cart = await request(app)
      .post('/api/v1/cart/items')
      .set('Authorization', `Bearer ${buyer.accessToken}`)
      .send({ productId: product.id, quantity: 1 });
    expect(cart.status).toBe(400);
    expect(cart.body.error.message).toMatch(/not open for orders/i);

    // Nothing is deleted: the shop, plan row and products are still in the database.
    expect(await prisma.shop.findUnique({ where: { id: shop.id } })).not.toBeNull();
    expect(await prisma.shopSubscription.findUnique({ where: { shopId: shop.id } })).not.toBeNull();
    expect(await prisma.product.findUnique({ where: { id: product.id } })).not.toBeNull();
  });

  it('keeps a shop visible in grace and shows it again after renewal', async () => {
    const owner = await seedUser({ email: 'visibility.renew@example.com', roles: ['SHOP_OWNER'] });
    const shop = await seedShop(owner.id, 'renew-shop');
    const plan = await seedPlan();
    const now = Date.now();
    await seedSubscription(shop.id, plan.id, {
      status: 'PAST_DUE',
      endsAt: new Date(now - 2 * DAY),
      graceEndsAt: new Date(now + 5 * DAY),
    });

    expect((await request(app).get('/api/v1/marketplace/shops/renew-shop')).status).toBe(200);

    await prisma.shopSubscription.update({
      where: { shopId: shop.id },
      data: { status: 'EXPIRED', endsAt: new Date(now - 12 * DAY), graceEndsAt: new Date(now - 5 * DAY) },
    });
    expect((await request(app).get('/api/v1/marketplace/shops/renew-shop')).status).toBe(404);

    // A new verified payment sets the plan back to ACTIVE with future dates.
    await prisma.shopSubscription.update({
      where: { shopId: shop.id },
      data: { status: 'ACTIVE', startsAt: new Date(now), endsAt: new Date(now + 30 * DAY), graceEndsAt: new Date(now + 37 * DAY) },
    });
    expect((await request(app).get('/api/v1/marketplace/shops/renew-shop')).status).toBe(200);
  });

  it('hides an expired clinic and rejects a new booking', async () => {
    const owner = await seedUser({ email: 'visibility.clinic@example.com', roles: ['SHOP_OWNER'] });
    const clinic = await prisma.shop.create({
      data: {
        ownerId: owner.id,
        kind: 'CLINIC',
        name: 'Hidden Clinic',
        slug: 'hidden-clinic',
        status: 'APPROVED',
        city: 'Pune',
        addressLine1: '21, FC Road',
        phone: '+919800000001',
        pickupEnabled: false,
        deliveryEnabled: false,
        clinicProfile: {
          create: {
            doctorName: 'Dr. Test Rao',
            specialty: 'General Physician',
            consultationFee: 500,
            slotDurationMinutes: 15,
            isAcceptingBookings: true,
          },
        },
      },
    });
    const plan = await seedPlan();
    const now = Date.now();
    await seedSubscription(clinic.id, plan.id, {
      status: 'EXPIRED',
      endsAt: new Date(now - 10 * DAY),
      graceEndsAt: new Date(now - 3 * DAY),
    });
    const slot = await prisma.clinicSlot.create({
      data: {
        shopId: clinic.id,
        startsAt: new Date(now + 2 * DAY),
        endsAt: new Date(now + 2 * DAY + 15 * 60_000),
        status: 'OPEN',
      },
    });

    const list = await request(app).get('/api/v1/clinics');
    expect(list.body.data.map((item: { slug: string }) => item.slug)).not.toContain('hidden-clinic');
    expect((await request(app).get('/api/v1/clinics/hidden-clinic')).status).toBe(404);

    await seedUser({ email: 'visibility.patient@example.com' });
    const patient = await loginAs(app, 'visibility.patient@example.com');
    const booking = await request(app)
      .post('/api/v1/bookings')
      .set('Authorization', `Bearer ${patient.accessToken}`)
      .send({ slotId: slot.id, patientName: 'Test Patient', patientPhone: '+919800000123' });
    expect(booking.status).toBe(404);
  });
});

describe('owner shop QR code', () => {
  it('returns a share link, QR image and branded PDF poster for the owner shop only', async () => {
    const owner = await seedUser({ email: 'qr.owner@example.com', roles: ['SHOP_OWNER'] });
    await seedShop(owner.id, 'qr-shop');
    const session = await loginAs(app, owner.email);

    const response = await request(app).get('/api/v1/owner/shop/qr').set('Authorization', `Bearer ${session.accessToken}`);
    expect(response.status).toBe(200);
    expect(response.body.data.url).toBe('http://localhost:3001/store/qr-shop');
    expect(response.body.data.name).toBe('Shop qr-shop');
    expect(response.body.data.fileName).toBe('qr-shop-qr-poster.pdf');
    expect(response.body.data.pngDataUrl).toMatch(/^data:image\/png;base64,/);
    expect(response.body.data.pdfDataUrl).toMatch(/^data:application\/pdf;base64,/);
    const pdf = Buffer.from(response.body.data.pdfDataUrl.split(',')[1], 'base64');
    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');

    const customer = await seedUser({ email: 'qr.customer@example.com' });
    const customerSession = await loginAs(app, customer.email);
    const forbidden = await request(app)
      .get('/api/v1/owner/shop/qr')
      .set('Authorization', `Bearer ${customerSession.accessToken}`);
    expect(forbidden.status).toBe(403);

    const noShop = await seedUser({ email: 'qr.noshop@example.com', roles: ['SHOP_OWNER'] });
    const noShopSession = await loginAs(app, noShop.email);
    const missing = await request(app)
      .get('/api/v1/owner/shop/qr')
      .set('Authorization', `Bearer ${noShopSession.accessToken}`);
    expect(missing.status).toBe(404);
  });
});
