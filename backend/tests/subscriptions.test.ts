import crypto from 'node:crypto';
import request from 'supertest';
import { app } from '../src/app';
import { prisma } from '../src/lib/prisma';
import { subscriptionService } from '../src/services/subscription.service';
import { loginAs, seedShop, seedUser } from './helpers';

const DAY = 24 * 60 * 60 * 1000;
const KEY_ID = 'rzp_test_dukaanhub';
const KEY_SECRET = 'test_razorpay_secret_123456';
const WEBHOOK_SECRET = 'test_razorpay_webhook_secret_123456';

const fetchMock = jest.fn();

function jsonResponse(body: unknown, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  } as unknown as Response;
}

function signCheckout(orderId: string, paymentId: string) {
  return crypto.createHmac('sha256', KEY_SECRET).update(`${orderId}|${paymentId}`).digest('hex');
}

function signWebhook(rawBody: string) {
  return crypto.createHmac('sha256', WEBHOOK_SECRET).update(rawBody).digest('hex');
}

async function seedPlan(
  slug = 'monthly',
  overrides: Partial<{
    priceMonthly: number;
    priceYearly: number;
    billingCycle: 'MONTHLY' | 'YEARLY';
    productLimit: number | null;
    staffLimit: number | null;
    isActive: boolean;
  }> = {},
) {
  return prisma.subscriptionPlan.create({
    data: {
      name: slug.charAt(0).toUpperCase() + slug.slice(1),
      slug,
      billingCycle: overrides.billingCycle ?? 'MONTHLY',
      priceMonthly: overrides.priceMonthly ?? 299,
      priceYearly: overrides.priceYearly ?? 3000,
      productLimit: overrides.productLimit === undefined ? null : overrides.productLimit,
      staffLimit: overrides.staffLimit === undefined ? 10 : overrides.staffLimit,
      isActive: overrides.isActive ?? true,
      features: ['Feature one'],
    },
  });
}

async function ownerWithShop(email: string, slug: string) {
  const user = await seedUser({ email, roles: ['SHOP_OWNER'] });
  const shop = await seedShop(user.id, slug);
  const session = await loginAs(app, email);
  return { user, shop, token: `Bearer ${session.accessToken}` };
}

function productPayload(name = 'Cotton Kurta') {
  return { name, price: 499, stockQuantity: 5 };
}

/** Mocks POST /orders on Razorpay and asks the API for a new checkout order. */
async function createOrder(
  token: string,
  planId: string,
  options: { orderId?: string; amountPaise?: number } = {},
) {
  const orderId = options.orderId ?? 'order_TEST123';
  fetchMock.mockResolvedValueOnce(
    jsonResponse({ id: orderId, amount: options.amountPaise ?? 29900, currency: 'INR', receipt: 'x', status: 'created' }),
  );
  return request(app)
    .post('/api/v1/owner/subscription/razorpay/order')
    .set('Authorization', token)
    .send({ planId });
}

/** Mocks GET /payments/:id on Razorpay and sends the Checkout result to /verify. */
async function verifyPayment(
  token: string,
  input: {
    orderId: string;
    paymentId?: string;
    amountPaise?: number;
    status?: string;
    signature?: string;
    orderIdInGateway?: string;
  },
) {
  const paymentId = input.paymentId ?? 'pay_TEST123';
  fetchMock.mockResolvedValueOnce(
    jsonResponse({
      id: paymentId,
      order_id: input.orderIdInGateway ?? input.orderId,
      amount: input.amountPaise ?? 29900,
      currency: 'INR',
      status: input.status ?? 'captured',
      method: 'upi',
      captured: (input.status ?? 'captured') === 'captured',
    }),
  );
  return request(app)
    .post('/api/v1/owner/subscription/razorpay/verify')
    .set('Authorization', token)
    .send({
      razorpayOrderId: input.orderId,
      razorpayPaymentId: paymentId,
      razorpaySignature: input.signature ?? signCheckout(input.orderId, paymentId),
    });
}

beforeEach(() => {
  fetchMock.mockReset();
  jest.spyOn(globalThis, 'fetch').mockImplementation(fetchMock as unknown as typeof fetch);
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe('subscription plans', () => {
  it('lists the two plans with a fixed cycle and one price each', async () => {
    await seedPlan('monthly', { billingCycle: 'MONTHLY', priceMonthly: 299, priceYearly: 299 });
    await seedPlan('yearly', { billingCycle: 'YEARLY', priceMonthly: 3000, priceYearly: 3000 });
    await seedPlan('hidden', { isActive: false });

    const response = await request(app).get('/api/v1/subscription/plans');
    expect(response.status).toBe(200);
    expect(response.body.data).toHaveLength(2);
    expect(response.body.data[0]).toMatchObject({ slug: 'monthly', billingCycle: 'MONTHLY', priceMonthly: 299 });
    expect(response.body.data[1]).toMatchObject({ slug: 'yearly', billingCycle: 'YEARLY', priceYearly: 3000 });
  });

  it('reveals the gateway status to the owner without exposing secrets', async () => {
    const owner = await ownerWithShop('gateway.owner@example.com', 'gateway-shop');
    const response = await request(app).get('/api/v1/owner/subscription').set('Authorization', owner.token);
    expect(response.status).toBe(200);
    expect(response.body.data.gateway).toEqual({ enabled: true });
    expect(JSON.stringify(response.body.data)).not.toContain(KEY_SECRET);
  });
});

describe('Razorpay plan payments', () => {
  it('creates a Razorpay order with the server-side plan price and stores a pending attempt', async () => {
    const owner = await ownerWithShop('order.owner@example.com', 'order-shop');
    const plan = await seedPlan('monthly');

    const sent = await createOrder(owner.token, plan.id);
    expect(sent.status).toBe(200);
    expect(sent.body.data).toMatchObject({
      orderId: 'order_TEST123',
      amount: 29900,
      currency: 'INR',
      keyId: KEY_ID,
      planName: 'Monthly',
      billingCycle: 'MONTHLY',
    });
    expect(sent.body.data.prefill.email).toBe('order.owner@example.com');
    expect(JSON.stringify(sent.body.data)).not.toContain(KEY_SECRET);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://api.razorpay.com/v1/orders');
    expect(init.method).toBe('POST');
    expect((init.headers as Record<string, string>).Authorization).toBe(
      `Basic ${Buffer.from(`${KEY_ID}:${KEY_SECRET}`).toString('base64')}`,
    );
    const body = JSON.parse(String(init.body)) as { amount: number; currency: string; notes: Record<string, string> };
    expect(body.amount).toBe(29900);
    expect(body.currency).toBe('INR');
    expect(body.notes).toMatchObject({ shopId: owner.shop.id, planId: plan.id, billingCycle: 'MONTHLY' });

    const stored = await prisma.subscriptionPayment.findFirstOrThrow({ where: { shopId: owner.shop.id } });
    expect(stored).toMatchObject({
      method: 'RAZORPAY',
      status: 'PENDING',
      gatewayOrderId: 'order_TEST123',
      gatewayPaymentId: null,
    });
    expect(Number(stored.amount)).toBe(299);

    // An unfinished checkout is not shown as a payment in the owner history.
    const mine = await request(app).get('/api/v1/owner/subscription').set('Authorization', owner.token);
    expect(mine.body.data.pendingPayment).toBeNull();
    expect(mine.body.data.payments).toHaveLength(0);
  });

  it('rejects a bad plan, a hidden plan and a second payment while a manual payment is pending', async () => {
    const owner = await ownerWithShop('order2.owner@example.com', 'order2-shop');
    const plan = await seedPlan('monthly');
    const hidden = await seedPlan('old', { isActive: false });

    const unknown = await request(app)
      .post('/api/v1/owner/subscription/razorpay/order')
      .set('Authorization', owner.token)
      .send({ planId: 'missing' });
    expect(unknown.status).toBe(400);

    const inactive = await request(app)
      .post('/api/v1/owner/subscription/razorpay/order')
      .set('Authorization', owner.token)
      .send({ planId: hidden.id });
    expect(inactive.status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();

    // A legacy manual payment still waiting for review blocks a new payment.
    await prisma.subscriptionPayment.create({
      data: {
        shopId: owner.shop.id,
        planId: plan.id,
        amount: 299,
        paymentRef: 'UTR-OLD',
        submittedById: owner.user.id,
        method: 'MANUAL',
        status: 'PENDING',
      },
    });
    const blocked = await request(app)
      .post('/api/v1/owner/subscription/razorpay/order')
      .set('Authorization', owner.token)
      .send({ planId: plan.id });
    expect(blocked.status).toBe(409);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('removes the empty attempt when Razorpay cannot create an order', async () => {
    const owner = await ownerWithShop('failorder.owner@example.com', 'failorder-shop');
    const plan = await seedPlan('monthly');
    fetchMock.mockResolvedValueOnce(jsonResponse({ error: { code: 'BAD_REQUEST_ERROR', description: 'Authentication failed' } }, 401));

    const failed = await request(app)
      .post('/api/v1/owner/subscription/razorpay/order')
      .set('Authorization', owner.token)
      .send({ planId: plan.id });
    expect(failed.status).toBe(502);
    expect(failed.body.error.code).toBe('PAYMENT_GATEWAY_ERROR');
    expect(failed.body.error.message).not.toContain('Authentication failed');
    expect(await prisma.subscriptionPayment.count({ where: { shopId: owner.shop.id } })).toBe(0);
  });

  it('verifies a payment, activates the monthly plan and is safe to call twice', async () => {
    const owner = await ownerWithShop('verify.owner@example.com', 'verify-shop');
    const plan = await seedPlan('monthly');
    const sent = await createOrder(owner.token, plan.id);
    const orderId = sent.body.data.orderId as string;

    const verified = await verifyPayment(owner.token, { orderId });
    expect(verified.status).toBe(200);
    expect(verified.body.data).toMatchObject({
      status: 'APPROVED',
      method: 'RAZORPAY',
      gatewayPaymentId: 'pay_TEST123',
      amount: 299,
      billingCycle: 'MONTHLY',
    });
    expect(verified.body.data.periodStartsAt).toBeTruthy();
    expect(verified.body.data.periodEndsAt).toBeTruthy();

    const sub = await prisma.shopSubscription.findUniqueOrThrow({ where: { shopId: owner.shop.id } });
    expect(sub.status).toBe('ACTIVE');
    expect(sub.planId).toBe(plan.id);
    expect(sub.billingCycle).toBe('MONTHLY');
    expect(Number(sub.amount)).toBe(299);
    expect(sub.paymentRef).toBe('pay_TEST123');
    expect(sub.endsAt!.getTime() - sub.startsAt!.getTime()).toBeGreaterThanOrEqual(28 * DAY);
    expect(sub.graceEndsAt!.getTime() - sub.endsAt!.getTime()).toBe(7 * DAY);

    expect(await prisma.notification.count({ where: { userId: owner.user.id, type: 'subscription.approved' } })).toBe(1);
    const audit = await prisma.auditLog.findFirst({ where: { action: 'subscription.payment.razorpay', entityId: verified.body.data.id } });
    expect(audit?.actorId).toBe(owner.user.id);

    // A repeated verify returns the same row and does not extend the plan again.
    const again = await verifyPayment(owner.token, { orderId });
    expect(again.status).toBe(200);
    expect(again.body.data.periodEndsAt).toBe(verified.body.data.periodEndsAt);
    const unchanged = await prisma.shopSubscription.findUniqueOrThrow({ where: { shopId: owner.shop.id } });
    expect(unchanged.endsAt!.getTime()).toBe(sub.endsAt!.getTime());
    expect(await prisma.notification.count({ where: { userId: owner.user.id, type: 'subscription.approved' } })).toBe(1);

    const mine = await request(app).get('/api/v1/owner/subscription').set('Authorization', owner.token);
    expect(mine.status).toBe(200);
    expect(mine.body.data.subscription.status).toBe('ACTIVE');
    expect(mine.body.data.subscription.plan.slug).toBe('monthly');
    expect(mine.body.data.payments).toHaveLength(1);
    expect(mine.body.data.payments[0].method).toBe('RAZORPAY');
    expect(mine.body.data.gateway.enabled).toBe(true);
  });

  it('gives a yearly plan a twelve month period', async () => {
    const owner = await ownerWithShop('yearly.owner@example.com', 'yearly-shop');
    const plan = await seedPlan('yearly', { billingCycle: 'YEARLY', priceMonthly: 3000, priceYearly: 3000 });

    const sent = await createOrder(owner.token, plan.id, { amountPaise: 300000 });
    expect(sent.status).toBe(200);
    expect(sent.body.data.amount).toBe(300000);
    expect(sent.body.data.billingCycle).toBe('YEARLY');

    const verified = await verifyPayment(owner.token, { orderId: 'order_TEST123', amountPaise: 300000 });
    expect(verified.status).toBe(200);
    expect(verified.body.data.billingCycle).toBe('YEARLY');
    expect(verified.body.data.amount).toBe(3000);

    const sub = await prisma.shopSubscription.findUniqueOrThrow({ where: { shopId: owner.shop.id } });
    expect(sub.billingCycle).toBe('YEARLY');
    const months =
      (sub.endsAt!.getUTCFullYear() - sub.startsAt!.getUTCFullYear()) * 12 +
      sub.endsAt!.getUTCMonth() -
      sub.startsAt!.getUTCMonth();
    expect(months).toBe(12);
  });

  it('rejects a bad signature, a wrong amount, a failed payment and a mismatched order', async () => {
    const owner = await ownerWithShop('bad.owner@example.com', 'bad-shop');
    const plan = await seedPlan('monthly');
    await createOrder(owner.token, plan.id);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const badSignature = await request(app)
      .post('/api/v1/owner/subscription/razorpay/verify')
      .set('Authorization', owner.token)
      .send({
        razorpayOrderId: 'order_TEST123',
        razorpayPaymentId: 'pay_TEST123',
        razorpaySignature: 'a'.repeat(64),
      });
    expect(badSignature.status).toBe(400);
    // Only the order call used the gateway; a bad signature stops before fetching the payment.
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const malformed = await request(app)
      .post('/api/v1/owner/subscription/razorpay/verify')
      .set('Authorization', owner.token)
      .send({ razorpayOrderId: 'order_TEST123', razorpayPaymentId: 'pay_TEST123', razorpaySignature: 'not-hex' });
    expect(malformed.status).toBe(422);

    // Wrong amount from the gateway.
    const wrongAmount = await verifyPayment(owner.token, { orderId: 'order_TEST123', amountPaise: 100 });
    expect(wrongAmount.status).toBe(400);

    // Payment still pending at Razorpay (for example a failed UPI attempt).
    const failed = await verifyPayment(owner.token, { orderId: 'order_TEST123', status: 'failed' });
    expect(failed.status).toBe(400);

    // A payment from a different order.
    const wrongOrder = await verifyPayment(owner.token, { orderId: 'order_TEST123', orderIdInGateway: 'order_OTHER' });
    expect(wrongOrder.status).toBe(400);

    expect(await prisma.shopSubscription.findUnique({ where: { shopId: owner.shop.id } })).toBeNull();
    const stored = await prisma.subscriptionPayment.findFirstOrThrow({ where: { shopId: owner.shop.id } });
    expect(stored.status).toBe('PENDING');
  });

  it('captures an authorized payment before activating the plan', async () => {
    const owner = await ownerWithShop('capture.owner@example.com', 'capture-shop');
    const plan = await seedPlan('monthly');
    await createOrder(owner.token, plan.id);

    fetchMock.mockResolvedValueOnce(
      jsonResponse({ id: 'pay_AUTH1', order_id: 'order_TEST123', amount: 29900, currency: 'INR', status: 'authorized', method: 'upi' }),
    );
    fetchMock.mockResolvedValueOnce(
      jsonResponse({ id: 'pay_AUTH1', order_id: 'order_TEST123', amount: 29900, currency: 'INR', status: 'captured', method: 'upi' }),
    );

    const verified = await request(app)
      .post('/api/v1/owner/subscription/razorpay/verify')
      .set('Authorization', owner.token)
      .send({
        razorpayOrderId: 'order_TEST123',
        razorpayPaymentId: 'pay_AUTH1',
        razorpaySignature: signCheckout('order_TEST123', 'pay_AUTH1'),
      });
    expect(verified.status).toBe(200);
    expect(verified.body.data.status).toBe('APPROVED');
    expect(fetchMock).toHaveBeenCalledTimes(3);
    const [captureUrl, captureInit] = fetchMock.mock.calls[2] as [string, RequestInit];
    expect(captureUrl).toBe('https://api.razorpay.com/v1/payments/pay_AUTH1/capture');
    expect(captureInit.method).toBe('POST');
    expect(JSON.parse(String(captureInit.body))).toEqual({ amount: 29900, currency: 'INR' });
  });

  it('extends a renewal from the current end date instead of today', async () => {
    const owner = await ownerWithShop('renew.owner@example.com', 'renew-shop');
    const plan = await seedPlan('monthly');
    const now = Date.now();
    const currentEnd = new Date(now + 10 * DAY);
    await prisma.shopSubscription.create({
      data: {
        shopId: owner.shop.id,
        planId: plan.id,
        status: 'ACTIVE',
        billingCycle: 'MONTHLY',
        amount: 299,
        startsAt: new Date(now - 20 * DAY),
        endsAt: currentEnd,
        graceEndsAt: new Date(currentEnd.getTime() + 7 * DAY),
      },
    });

    await createOrder(owner.token, plan.id, { orderId: 'order_RENEW' });
    const verified = await verifyPayment(owner.token, { orderId: 'order_RENEW' });
    expect(verified.status).toBe(200);

    const sub = await prisma.shopSubscription.findUniqueOrThrow({ where: { shopId: owner.shop.id } });
    expect(sub.startsAt!.getTime()).toBe(currentEnd.getTime());
    expect(sub.endsAt!.getTime()).toBeGreaterThan(currentEnd.getTime() + 27 * DAY);
    expect(sub.status).toBe('ACTIVE');
  });

  it('keeps one owner out of another shop’s Razorpay order', async () => {
    const ownerA = await ownerWithShop('iso.rzp.a@example.com', 'iso-rzp-a');
    const ownerB = await ownerWithShop('iso.rzp.b@example.com', 'iso-rzp-b');
    const plan = await seedPlan('monthly');
    await createOrder(ownerA.token, plan.id);

    const stolen = await verifyPayment(ownerB.token, { orderId: 'order_TEST123' });
    expect(stolen.status).toBe(404);
    expect(await prisma.shopSubscription.findUnique({ where: { shopId: ownerA.shop.id } })).toBeNull();
    expect(await prisma.shopSubscription.findUnique({ where: { shopId: ownerB.shop.id } })).toBeNull();
  });
});

describe('Razorpay webhook', () => {
  function webhookPayload(orderId: string, overrides: { paymentId?: string; amount?: number; status?: string } = {}) {
    return JSON.stringify({
      event: 'payment.captured',
      payload: {
        payment: {
          entity: {
            id: overrides.paymentId ?? 'pay_HOOK1',
            order_id: orderId,
            amount: overrides.amount ?? 29900,
            currency: 'INR',
            status: overrides.status ?? 'captured',
            method: 'upi',
          },
        },
      },
    });
  }

  async function sendWebhook(raw: string, signature: string) {
    return request(app)
      .post('/api/v1/subscription/razorpay/webhook')
      .set('Content-Type', 'application/json')
      .set('x-razorpay-signature', signature)
      .send(raw);
  }

  it('verifies the raw body signature, activates the plan once and ignores duplicates', async () => {
    const owner = await ownerWithShop('hook.owner@example.com', 'hook-shop');
    const plan = await seedPlan('monthly');
    await createOrder(owner.token, plan.id);
    const raw = webhookPayload('order_TEST123');

    const invalid = await sendWebhook(raw, 'b'.repeat(64));
    expect(invalid.status).toBe(400);
    expect(await prisma.shopSubscription.findUnique({ where: { shopId: owner.shop.id } })).toBeNull();

    const first = await sendWebhook(raw, signWebhook(raw));
    expect(first.status).toBe(200);
    expect(first.body.data).toEqual({ received: true, processed: true });

    const payment = await prisma.subscriptionPayment.findFirstOrThrow({ where: { shopId: owner.shop.id } });
    expect(payment.status).toBe('APPROVED');
    expect(payment.gatewayPaymentId).toBe('pay_HOOK1');
    const sub = await prisma.shopSubscription.findUniqueOrThrow({ where: { shopId: owner.shop.id } });
    expect(sub.status).toBe('ACTIVE');
    expect(sub.paymentRef).toBe('pay_HOOK1');
    expect(sub.endsAt!.getTime() - sub.startsAt!.getTime()).toBeGreaterThanOrEqual(28 * DAY);
    expect(await prisma.notification.count({ where: { userId: owner.user.id, type: 'subscription.approved' } })).toBe(1);

    // Razorpay retries deliveries; the plan must not be extended twice.
    const duplicate = await sendWebhook(raw, signWebhook(raw));
    expect(duplicate.status).toBe(200);
    expect(duplicate.body.data).toEqual({ received: true, processed: true });
    const after = await prisma.shopSubscription.findUniqueOrThrow({ where: { shopId: owner.shop.id } });
    expect(after.endsAt!.getTime()).toBe(sub.endsAt!.getTime());
    expect(await prisma.notification.count({ where: { userId: owner.user.id, type: 'subscription.approved' } })).toBe(1);
  });

  it('does not activate on a wrong amount or an unknown order', async () => {
    const owner = await ownerWithShop('hook2.owner@example.com', 'hook2-shop');
    const plan = await seedPlan('monthly');
    await createOrder(owner.token, plan.id);

    const wrongAmountRaw = webhookPayload('order_TEST123', { amount: 100 });
    const wrongAmount = await sendWebhook(wrongAmountRaw, signWebhook(wrongAmountRaw));
    expect(wrongAmount.status).toBe(400);
    expect(await prisma.shopSubscription.findUnique({ where: { shopId: owner.shop.id } })).toBeNull();

    const unknownRaw = webhookPayload('order_UNKNOWN');
    const unknown = await sendWebhook(unknownRaw, signWebhook(unknownRaw));
    expect(unknown.status).toBe(200);
    expect(unknown.body.data).toEqual({ received: true, processed: false });
    expect(await prisma.shopSubscription.findUnique({ where: { shopId: owner.shop.id } })).toBeNull();
  });
});

describe('legacy manual plan payments', () => {
  async function seedManualPayment(owner: { shop: { id: string }; user: { id: string } }, planId: string) {
    return prisma.subscriptionPayment.create({
      data: {
        shopId: owner.shop.id,
        planId,
        amount: 299,
        paymentRef: 'UTR-MANUAL',
        submittedById: owner.user.id,
        method: 'MANUAL',
        status: 'PENDING',
      },
    });
  }

  it('lets an admin approve or reject a legacy manual payment but not a Razorpay payment', async () => {
    const admin = await seedUser({ email: 'root@dukaanhub.test', roles: ['SUPER_ADMIN'] });
    const owner = await ownerWithShop('manual.owner@example.com', 'manual-shop');
    const plan = await seedPlan('monthly');
    const adminToken = `Bearer ${(await loginAs(app, admin.email)).accessToken}`;

    const pending = await seedManualPayment(owner, plan.id);
    const queue = await request(app).get('/api/v1/admin/subscriptions?status=PENDING').set('Authorization', adminToken);
    expect(queue.status).toBe(200);
    expect(queue.body.data).toHaveLength(1);
    expect(queue.body.data[0]).toMatchObject({ method: 'MANUAL', paymentRef: 'UTR-MANUAL' });

    const approved = await request(app)
      .post(`/api/v1/admin/subscriptions/${pending.id}/approve`)
      .set('Authorization', adminToken);
    expect(approved.status).toBe(200);
    expect(approved.body.data.status).toBe('APPROVED');
    const sub = await prisma.shopSubscription.findUniqueOrThrow({ where: { shopId: owner.shop.id } });
    expect(sub.status).toBe('ACTIVE');
    expect(sub.verifiedById).toBe(admin.id);

    // Manual reject also still works.
    const owner2 = await ownerWithShop('manual2.owner@example.com', 'manual2-shop');
    const second = await seedManualPayment(owner2, plan.id);
    const noReason = await request(app)
      .post(`/api/v1/admin/subscriptions/${second.id}/reject`)
      .set('Authorization', adminToken)
      .send({ reason: '' });
    expect(noReason.status).toBe(422);
    const rejected = await request(app)
      .post(`/api/v1/admin/subscriptions/${second.id}/reject`)
      .set('Authorization', adminToken)
      .send({ reason: 'The UPI reference does not match any payment.' });
    expect(rejected.status).toBe(200);
    expect(rejected.body.data.status).toBe('REJECTED');
    expect(await prisma.shopSubscription.findUnique({ where: { shopId: owner2.shop.id } })).toBeNull();

    // A Razorpay payment is confirmed by the gateway and cannot be approved or rejected by hand.
    const owner3 = await ownerWithShop('manual3.owner@example.com', 'manual3-shop');
    await createOrder(owner3.token, plan.id, { orderId: 'order_ADMIN1' });
    const verified = await verifyPayment(owner3.token, { orderId: 'order_ADMIN1', paymentId: 'pay_ADMIN1' });
    expect(verified.status).toBe(200);
    const razorpayId = verified.body.data.id as string;
    const approveRzp = await request(app)
      .post(`/api/v1/admin/subscriptions/${razorpayId}/approve`)
      .set('Authorization', adminToken);
    expect(approveRzp.status).toBe(409);
    expect(approveRzp.body.error.message).toContain('confirmed automatically');
    const rejectRzp = await request(app)
      .post(`/api/v1/admin/subscriptions/${razorpayId}/reject`)
      .set('Authorization', adminToken)
      .send({ reason: 'Not allowed' });
    expect(rejectRzp.status).toBe(409);

    const missing = await request(app).post('/api/v1/admin/subscriptions/nope/approve').set('Authorization', adminToken);
    expect(missing.status).toBe(404);
  });
});

describe('subscription expiry and grace period', () => {
  it('shows the grace period, then expires the plan and notifies the owner once', async () => {
    const owner = await ownerWithShop('grace.owner@example.com', 'grace-shop');
    const plan = await seedPlan('monthly');
    const now = new Date();
    const endsAt = new Date(now.getTime() - 2 * DAY);
    const graceEndsAt = new Date(now.getTime() + 5 * DAY);
    await prisma.shopSubscription.create({
      data: {
        shopId: owner.shop.id,
        planId: plan.id,
        status: 'ACTIVE',
        billingCycle: 'MONTHLY',
        amount: 299,
        startsAt: new Date(now.getTime() - 32 * DAY),
        endsAt,
        graceEndsAt,
      },
    });

    // Effective status is GRACE as soon as the period ends, even before the sweep.
    const during = await request(app).get('/api/v1/owner/subscription').set('Authorization', owner.token);
    expect(during.status).toBe(200);
    expect(during.body.data.subscription.status).toBe('GRACE');
    expect(during.body.data.graceDays).toBe(7);
    expect(during.body.data.subscription.graceDaysLeft).toBeGreaterThan(0);

    // The read swept the row and sent one grace note.
    const swept = await prisma.shopSubscription.findUniqueOrThrow({ where: { shopId: owner.shop.id } });
    expect(swept.status).toBe('PAST_DUE');
    const graceNotes = await prisma.notification.count({ where: { userId: owner.user.id, type: 'subscription.grace' } });
    expect(graceNotes).toBe(1);

    // A second sweep does not send the same note again.
    await subscriptionService.sweep(now);
    expect(await prisma.notification.count({ where: { userId: owner.user.id, type: 'subscription.grace' } })).toBe(1);

    // Once the grace period is over the plan is expired.
    const afterGrace = new Date(graceEndsAt.getTime() + 1000);
    await subscriptionService.sweep(afterGrace);
    const expired = await prisma.shopSubscription.findUniqueOrThrow({ where: { shopId: owner.shop.id } });
    expect(expired.status).toBe('EXPIRED');
    expect(await prisma.notification.count({ where: { userId: owner.user.id, type: 'subscription.expired' } })).toBe(1);

    const after = await request(app).get('/api/v1/owner/subscription').set('Authorization', owner.token);
    expect(after.body.data.subscription.status).toBe('EXPIRED');
    expect(after.body.data.subscription.daysLeft).toBe(0);
  });

  it('keeps plan limits during grace and blocks new products and staff after expiry', async () => {
    const owner = await ownerWithShop('limits.owner@example.com', 'limits-shop');
    const person = await seedUser({ email: 'limits.staff@example.com' });
    const plan = await seedPlan('monthly', { productLimit: 1, staffLimit: 0 });
    const now = new Date();
    await prisma.shopSubscription.create({
      data: {
        shopId: owner.shop.id,
        planId: plan.id,
        status: 'ACTIVE',
        billingCycle: 'MONTHLY',
        amount: 299,
        startsAt: new Date(now.getTime() - 31 * DAY),
        endsAt: new Date(now.getTime() - 1 * DAY),
        graceEndsAt: new Date(now.getTime() + 2 * DAY),
      },
    });

    // In the grace period the monthly plan limit (1 product, 0 staff) still applies.
    const first = await request(app).post('/api/v1/owner/products').set('Authorization', owner.token).send(productPayload());
    expect(first.status).toBe(201);
    const second = await request(app).post('/api/v1/owner/products').set('Authorization', owner.token).send(productPayload('Second'));
    expect(second.status).toBe(403);
    expect(second.body.error.code).toBe('PLAN_LIMIT_REACHED');

    // After grace, product creation and staff invites need a renewal.
    await prisma.shopSubscription.update({
      where: { shopId: owner.shop.id },
      data: { status: 'PAST_DUE', graceEndsAt: new Date(now.getTime() - 1000) },
    });
    const blocked = await request(app).post('/api/v1/owner/products').set('Authorization', owner.token).send(productPayload('Third'));
    expect(blocked.status).toBe(403);
    expect(blocked.body.error.code).toBe('PLAN_INACTIVE');

    const invite = await request(app)
      .post('/api/v1/owner/staff')
      .set('Authorization', owner.token)
      .send({ email: person.email, role: 'ORDER_MANAGER' });
    expect(invite.status).toBe(403);
    expect(invite.body.error.code).toBe('PLAN_INACTIVE');
  });
});

describe('admin shop management', () => {
  it('returns shop details with subscription, recent payments and counts', async () => {
    const admin = await seedUser({ email: 'root@dukaanhub.test', roles: ['SUPER_ADMIN'] });
    const owner = await ownerWithShop('detail.owner@example.com', 'detail-shop');
    const plan = await seedPlan('monthly');
    await prisma.shopSubscription.create({
      data: {
        shopId: owner.shop.id,
        planId: plan.id,
        status: 'ACTIVE',
        amount: 299,
        startsAt: new Date(),
        endsAt: new Date(Date.now() + 20 * DAY),
      },
    });
    await prisma.subscriptionPayment.create({
      data: { shopId: owner.shop.id, planId: plan.id, amount: 299, paymentRef: 'UTR-1', submittedById: owner.user.id, status: 'APPROVED' },
    });
    await prisma.product.create({ data: { shopId: owner.shop.id, name: 'Kurta', slug: 'kurta', price: 499 } });
    const adminToken = `Bearer ${(await loginAs(app, admin.email)).accessToken}`;

    const detail = await request(app).get(`/api/v1/admin/shops/${owner.shop.id}`).set('Authorization', adminToken);
    expect(detail.status).toBe(200);
    expect(detail.body.data.owner.email).toBe('detail.owner@example.com');
    expect(detail.body.data.subscription.plan.slug).toBe('monthly');
    expect(detail.body.data.subscription.status).toBe('ACTIVE');
    expect(detail.body.data.payments).toHaveLength(1);
    expect(detail.body.data.counts).toEqual({ products: 1, orders: 0, staff: 0 });

    const missing = await request(app).get('/api/v1/admin/shops/does-not-exist').set('Authorization', adminToken);
    expect(missing.status).toBe(404);
  });

  it('lets an admin set the featured and verified flags and writes an audit log', async () => {
    const admin = await seedUser({ email: 'root@dukaanhub.test', roles: ['SUPER_ADMIN'] });
    const owner = await ownerWithShop('flags.owner@example.com', 'flags-shop');
    const adminToken = `Bearer ${(await loginAs(app, admin.email)).accessToken}`;

    const updated = await request(app)
      .patch(`/api/v1/admin/shops/${owner.shop.id}`)
      .set('Authorization', adminToken)
      .send({ isFeatured: true, isVerified: true });
    expect(updated.status).toBe(200);
    expect(updated.body.data.isFeatured).toBe(true);
    expect(updated.body.data.isVerified).toBe(true);

    const stored = await prisma.shop.findUniqueOrThrow({ where: { id: owner.shop.id } });
    expect(stored.isFeatured).toBe(true);
    const audit = await prisma.auditLog.findFirst({ where: { action: 'admin.shop.flags', entityId: owner.shop.id } });
    expect(audit?.actorId).toBe(admin.id);

    const empty = await request(app)
      .patch(`/api/v1/admin/shops/${owner.shop.id}`)
      .set('Authorization', adminToken)
      .send({});
    expect(empty.status).toBe(422);
  });
});

describe('subscription tenant isolation', () => {
  it('ignores a shopId sent in the order body and always uses the session shop', async () => {
    const ownerA = await ownerWithShop('iso.a@example.com', 'iso-shop-a');
    const ownerB = await ownerWithShop('iso.b@example.com', 'iso-shop-b');
    const plan = await seedPlan('monthly');

    fetchMock.mockResolvedValueOnce(jsonResponse({ id: 'order_ISO', amount: 29900, currency: 'INR', receipt: 'x', status: 'created' }));
    const sent = await request(app)
      .post('/api/v1/owner/subscription/razorpay/order')
      .set('Authorization', ownerA.token)
      .send({ planId: plan.id, shopId: ownerB.shop.id });

    expect(sent.status).toBe(200);
    const stored = await prisma.subscriptionPayment.findFirstOrThrow({ where: { gatewayOrderId: 'order_ISO' } });
    expect(stored.shopId).toBe(ownerA.shop.id);
    expect(await prisma.subscriptionPayment.count({ where: { shopId: ownerB.shop.id } })).toBe(0);
  });

  it('keeps one owner out of another shop’s plan data and payments', async () => {
    const ownerA = await ownerWithShop('iso.c@example.com', 'iso-shop-c');
    const ownerB = await ownerWithShop('iso.d@example.com', 'iso-shop-d');
    const plan = await seedPlan('monthly');
    await prisma.subscriptionPayment.create({
      data: { shopId: ownerB.shop.id, planId: plan.id, amount: 299, paymentRef: 'UTR-B', submittedById: ownerB.user.id },
    });

    const mine = await request(app).get('/api/v1/owner/subscription').set('Authorization', ownerA.token);
    expect(mine.status).toBe(200);
    expect(mine.body.data.shopId).toBe(ownerA.shop.id);
    expect(mine.body.data.payments).toHaveLength(0);
    expect(mine.body.data.pendingPayment).toBeNull();

    // No owner route accepts a shop or payment id from another tenant.
    const viaShop = await request(app)
      .get(`/api/v1/owner/subscription?shopId=${ownerB.shop.id}`)
      .set('Authorization', ownerA.token);
    expect(viaShop.body.data.shopId).toBe(ownerA.shop.id);
  });

  it('blocks owners, staff and customers from the admin subscription and shop routes', async () => {
    const admin = await seedUser({ email: 'root@dukaanhub.test', roles: ['SUPER_ADMIN'] });
    await loginAs(app, admin.email);
    const ownerA = await ownerWithShop('iso.e@example.com', 'iso-shop-e');
    const ownerB = await ownerWithShop('iso.f@example.com', 'iso-shop-f');
    const staffUser = await seedUser({ email: 'iso.staff@example.com', roles: ['STAFF'] });
    await prisma.staff.create({ data: { shopId: ownerA.shop.id, userId: staffUser.id, role: 'MANAGER', acceptedAt: new Date() } });
    const customer = await seedUser({ email: 'iso.customer@example.com' });
    const plan = await seedPlan('monthly');
    const payment = await prisma.subscriptionPayment.create({
      data: { shopId: ownerB.shop.id, planId: plan.id, amount: 299, paymentRef: 'UTR-F', submittedById: ownerB.user.id },
    });

    const staffToken = `Bearer ${(await loginAs(app, staffUser.email)).accessToken}`;
    const customerToken = `Bearer ${(await loginAs(app, customer.email)).accessToken}`;

    for (const token of [ownerA.token, staffToken, customerToken]) {
      const list = await request(app).get('/api/v1/admin/subscriptions').set('Authorization', token);
      const approve = await request(app).post(`/api/v1/admin/subscriptions/${payment.id}/approve`).set('Authorization', token);
      const reject = await request(app)
        .post(`/api/v1/admin/subscriptions/${payment.id}/reject`)
        .set('Authorization', token)
        .send({ reason: 'Not allowed' });
      const detail = await request(app).get(`/api/v1/admin/shops/${ownerB.shop.id}`).set('Authorization', token);
      const flags = await request(app)
        .patch(`/api/v1/admin/shops/${ownerB.shop.id}`)
        .set('Authorization', token)
        .send({ isFeatured: true });
      expect([list.status, approve.status, reject.status, detail.status, flags.status]).toEqual([403, 403, 403, 403, 403]);
    }

    // Nothing changed: owner A could not approve owner B's payment or flag owner B's shop.
    const stored = await prisma.subscriptionPayment.findUniqueOrThrow({ where: { id: payment.id } });
    expect(stored.status).toBe('PENDING');
    expect(await prisma.shopSubscription.findUnique({ where: { shopId: ownerB.shop.id } })).toBeNull();
    expect((await prisma.shop.findUniqueOrThrow({ where: { id: ownerB.shop.id } })).isFeatured).toBe(false);
  });

  it('blocks staff and customers from the owner plan routes and finds no shop for an admin', async () => {
    const owner = await ownerWithShop('iso.g@example.com', 'iso-shop-g');
    const staffUser = await seedUser({ email: 'iso.staff2@example.com', roles: ['STAFF'] });
    await prisma.staff.create({ data: { shopId: owner.shop.id, userId: staffUser.id, role: 'MANAGER', acceptedAt: new Date() } });
    const customer = await seedUser({ email: 'iso.customer2@example.com' });
    const admin = await seedUser({ email: 'root@dukaanhub.test', roles: ['SUPER_ADMIN'] });
    const plan = await seedPlan('monthly');

    // Staff and customers stop at the role gate.
    for (const email of [staffUser.email, customer.email]) {
      const token = `Bearer ${(await loginAs(app, email)).accessToken}`;
      const read = await request(app).get('/api/v1/owner/subscription').set('Authorization', token);
      const order = await request(app)
        .post('/api/v1/owner/subscription/razorpay/order')
        .set('Authorization', token)
        .send({ planId: plan.id });
      const verify = await request(app)
        .post('/api/v1/owner/subscription/razorpay/verify')
        .set('Authorization', token)
        .send({ razorpayOrderId: 'order_TEST123', razorpayPaymentId: 'pay_TEST123', razorpaySignature: 'a'.repeat(64) });
      expect([read.status, order.status, verify.status]).toEqual([403, 403, 403]);
    }

    // An admin has no shop of their own, so the owner routes find nothing to act on.
    const adminToken = `Bearer ${(await loginAs(app, admin.email)).accessToken}`;
    const adminRead = await request(app).get('/api/v1/owner/subscription').set('Authorization', adminToken);
    const adminOrder = await request(app)
      .post('/api/v1/owner/subscription/razorpay/order')
      .set('Authorization', adminToken)
      .send({ planId: plan.id });
    expect([adminRead.status, adminOrder.status]).toEqual([404, 404]);
    expect(await prisma.subscriptionPayment.count()).toBe(0);

    const anonymous = await request(app).get('/api/v1/owner/subscription');
    expect(anonymous.status).toBe(401);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
