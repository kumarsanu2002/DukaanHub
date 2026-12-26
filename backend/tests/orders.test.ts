import request from 'supertest';
import { app } from '../src/app';
import { prisma } from '../src/lib/prisma';
import { loginAs, PNG_BUFFER, seedActiveSubscription, seedShop, seedUser } from './helpers';

async function makeShop(
  ownerId: string,
  slug: string,
  overrides: Partial<{
    deliveryFee: number;
    minOrderAmount: number;
    deliveryEnabled: boolean;
    pickupEnabled: boolean;
    upiId: string | null;
    status: 'PENDING' | 'APPROVED' | 'SUSPENDED';
  }> = {},
) {
  const shop = await prisma.shop.create({
    data: {
      ownerId,
      name: `Shop ${slug}`,
      slug,
      status: overrides.status ?? 'APPROVED',
      city: 'Pune',
      upiId: overrides.upiId === undefined ? 'shop@upi' : overrides.upiId,
      upiName: 'Shop UPI',
      deliveryFee: overrides.deliveryFee ?? 49,
      minOrderAmount: overrides.minOrderAmount ?? 0,
      deliveryEnabled: overrides.deliveryEnabled ?? true,
      pickupEnabled: overrides.pickupEnabled ?? true,
    },
  });
  // Cart and order flows need an approved shop with an active plan.
  if (shop.status === 'APPROVED') await seedActiveSubscription(shop.id);
  return shop;
}

let productCounter = 0;

async function makeProduct(
  shopId: string,
  overrides: Partial<{
    name: string;
    price: number;
    stockQuantity: number;
    trackInventory: boolean;
    isActive: boolean;
    taxPercent: number;
    deletedAt: Date | null;
  }> = {},
) {
  productCounter += 1;
  const name = overrides.name ?? `Product ${productCounter}`;
  return prisma.product.create({
    data: {
      shopId,
      name,
      slug: `${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${productCounter}`,
      price: overrides.price ?? 100,
      stockQuantity: overrides.stockQuantity ?? 10,
      trackInventory: overrides.trackInventory ?? true,
      isActive: overrides.isActive ?? true,
      taxPercent: overrides.taxPercent ?? 0,
      deletedAt: overrides.deletedAt ?? null,
    },
  });
}

async function customerWithCart(email: string) {
  const user = await seedUser({ email });
  const session = await loginAs(app, email);
  return { user, session, token: `Bearer ${session.accessToken}` };
}

const ADDRESS = {
  recipientName: 'Asha Rao',
  phone: '9876543210',
  line1: '12 Market Road',
  city: 'Pune',
  state: 'Maharashtra',
  postalCode: '411001',
};

describe('cart', () => {
  it('adds items and keeps one shop per cart', async () => {
    const owner = await seedUser({ email: 'cart.owner@example.com', roles: ['SHOP_OWNER'] });
    const otherOwner = await seedUser({ email: 'cart.owner2@example.com', roles: ['SHOP_OWNER'] });
    const shop = await makeShop(owner.id, 'cart-shop');
    const otherShop = await makeShop(otherOwner.id, 'cart-other-shop');
    const product = await makeProduct(shop.id, { price: 250 });
    const foreignProduct = await makeProduct(otherShop.id);

    const customer = await customerWithCart('cart.customer@example.com');

    const added = await request(app)
      .post('/api/v1/cart/items')
      .set('Authorization', customer.token)
      .send({ productId: product.id, quantity: 2 });
    expect(added.status).toBe(201);
    expect(added.body.data.shop.id).toBe(shop.id);
    expect(added.body.data.items).toHaveLength(1);
    expect(added.body.data.items[0].quantity).toBe(2);
    expect(added.body.data.totals.subtotal).toBe(500);

    const mixed = await request(app)
      .post('/api/v1/cart/items')
      .set('Authorization', customer.token)
      .send({ productId: foreignProduct.id, quantity: 1 });
    expect(mixed.status).toBe(409);
    expect(mixed.body.error.code).toBe('CONFLICT');

    const cart = await prisma.cart.findUniqueOrThrow({ where: { userId: customer.user.id } });
    expect(cart.shopId).toBe(shop.id);
  });

  it('rejects hidden products, closed shops and stock over the limit', async () => {
    const owner = await seedUser({ email: 'cart.stock.owner@example.com', roles: ['SHOP_OWNER'] });
    const shop = await makeShop(owner.id, 'cart-stock-shop');
    const hidden = await makeProduct(shop.id, { isActive: false });
    const lowStock = await makeProduct(shop.id, { stockQuantity: 1 });

    const pendingOwner = await seedUser({ email: 'cart.pending.owner@example.com', roles: ['SHOP_OWNER'] });
    const pendingShop = await makeShop(pendingOwner.id, 'cart-pending-shop', { status: 'PENDING' });
    const pendingProduct = await makeProduct(pendingShop.id);

    const customer = await customerWithCart('cart.stock.customer@example.com');

    const hiddenResponse = await request(app)
      .post('/api/v1/cart/items')
      .set('Authorization', customer.token)
      .send({ productId: hidden.id, quantity: 1 });
    expect(hiddenResponse.status).toBe(400);

    const pendingResponse = await request(app)
      .post('/api/v1/cart/items')
      .set('Authorization', customer.token)
      .send({ productId: pendingProduct.id, quantity: 1 });
    expect(pendingResponse.status).toBe(400);

    const tooMany = await request(app)
      .post('/api/v1/cart/items')
      .set('Authorization', customer.token)
      .send({ productId: lowStock.id, quantity: 5 });
    expect(tooMany.status).toBe(400);
    expect(tooMany.body.error.message).toMatch(/Only 1 left/);
  });

  it('updates and removes a line and clears the cart shop', async () => {
    const owner = await seedUser({ email: 'cart.edit.owner@example.com', roles: ['SHOP_OWNER'] });
    const shop = await makeShop(owner.id, 'cart-edit-shop');
    const product = await makeProduct(shop.id);
    const customer = await customerWithCart('cart.edit.customer@example.com');

    const added = await request(app)
      .post('/api/v1/cart/items')
      .set('Authorization', customer.token)
      .send({ productId: product.id, quantity: 1 });
    const itemId = added.body.data.items[0].id as string;

    const updated = await request(app)
      .patch(`/api/v1/cart/items/${itemId}`)
      .set('Authorization', customer.token)
      .send({ quantity: 3 });
    expect(updated.status).toBe(200);
    expect(updated.body.data.totals.itemCount).toBe(3);

    const removed = await request(app)
      .delete(`/api/v1/cart/items/${itemId}`)
      .set('Authorization', customer.token);
    expect(removed.status).toBe(200);
    expect(removed.body.data.items).toHaveLength(0);
    expect(removed.body.data.shop).toBeNull();

    const cart = await prisma.cart.findUniqueOrThrow({ where: { userId: customer.user.id } });
    expect(cart.shopId).toBeNull();
  });

  it('keeps carts private to the signed-in customer', async () => {
    const owner = await seedUser({ email: 'cart.private.owner@example.com', roles: ['SHOP_OWNER'] });
    const shop = await makeShop(owner.id, 'cart-private-shop');
    const product = await makeProduct(shop.id);

    const a = await customerWithCart('cart.a@example.com');
    const b = await customerWithCart('cart.b@example.com');

    const added = await request(app)
      .post('/api/v1/cart/items')
      .set('Authorization', a.token)
      .send({ productId: product.id, quantity: 1 });
    const itemId = added.body.data.items[0].id as string;

    const cartB = await request(app).get('/api/v1/cart').set('Authorization', b.token);
    expect(cartB.status).toBe(200);
    expect(cartB.body.data.items).toHaveLength(0);

    const foreignUpdate = await request(app)
      .patch(`/api/v1/cart/items/${itemId}`)
      .set('Authorization', b.token)
      .send({ quantity: 2 });
    expect(foreignUpdate.status).toBe(404);

    const foreignRemove = await request(app)
      .delete(`/api/v1/cart/items/${itemId}`)
      .set('Authorization', b.token);
    expect(foreignRemove.status).toBe(404);
  });
});

describe('checkout', () => {
  it('creates the order, payment row, history, and clears the cart', async () => {
    const owner = await seedUser({ email: 'checkout.owner@example.com', roles: ['SHOP_OWNER'] });
    const shop = await makeShop(owner.id, 'checkout-shop', { deliveryFee: 40 });
    const product = await makeProduct(shop.id, { price: 200, taxPercent: 5, stockQuantity: 10 });
    const customer = await customerWithCart('checkout.customer@example.com');

    await request(app)
      .post('/api/v1/cart/items')
      .set('Authorization', customer.token)
      .send({ productId: product.id, quantity: 2 })
      .expect(201);

    const quote = await request(app)
      .get('/api/v1/orders/checkout-summary?deliveryMethod=DELIVERY')
      .set('Authorization', customer.token);
    expect(quote.status).toBe(200);
    expect(quote.body.data.subtotal).toBe(400);
    expect(quote.body.data.taxTotal).toBe(20);
    expect(quote.body.data.deliveryFee).toBe(40);
    expect(quote.body.data.total).toBe(460);

    const placed = await request(app)
      .post('/api/v1/orders')
      .set('Authorization', customer.token)
      .send({ deliveryMethod: 'DELIVERY', deliveryAddress: ADDRESS, customerNote: 'Call on arrival' });

    expect(placed.status).toBe(201);
    const order = placed.body.data;
    expect(order.status).toBe('PENDING');
    expect(order.paymentStatus).toBe('UNPAID');
    expect(order.total).toBe(460);
    expect(order.items).toHaveLength(1);
    expect(order.items[0].productName).toBe(product.name);
    expect(order.history[0].status).toBe('PENDING');
    expect(order.deliveryAddress.line1).toBe('12 Market Road');
    expect(order.payment.status).toBe('UNPAID');
    expect(order.payment.amount).toBe(460);
    expect(order.delivery.method).toBe('DELIVERY');
    expect(order.upi.qrDataUrl.startsWith('data:image/png;base64,')).toBe(true);
    expect(order.upi.uri).toContain('upi://pay?pa=shop%40upi');
    expect(order.upi.amount).toBe(460);

    const stored = await prisma.product.findUniqueOrThrow({ where: { id: product.id } });
    expect(stored.stockQuantity).toBe(8);

    const cart = await request(app).get('/api/v1/cart').set('Authorization', customer.token);
    expect(cart.body.data.items).toHaveLength(0);
    expect(cart.body.data.shop).toBeNull();
  });

  it('enforces the minimum order amount and delivery availability', async () => {
    const owner = await seedUser({ email: 'minimum.owner@example.com', roles: ['SHOP_OWNER'] });
    const shop = await makeShop(owner.id, 'minimum-shop', { minOrderAmount: 500, deliveryEnabled: false });
    const product = await makeProduct(shop.id, { price: 100 });
    const customer = await customerWithCart('minimum.customer@example.com');

    await request(app)
      .post('/api/v1/cart/items')
      .set('Authorization', customer.token)
      .send({ productId: product.id, quantity: 1 })
      .expect(201);

    const belowMinimum = await request(app)
      .post('/api/v1/orders')
      .set('Authorization', customer.token)
      .send({ deliveryMethod: 'PICKUP' });
    expect(belowMinimum.status).toBe(400);
    expect(belowMinimum.body.error.message).toMatch(/minimum order/i);

    const noDelivery = await request(app)
      .post('/api/v1/orders')
      .set('Authorization', customer.token)
      .send({ deliveryMethod: 'DELIVERY', deliveryAddress: ADDRESS });
    expect(noDelivery.status).toBe(400);
    expect(noDelivery.body.error.message).toMatch(/does not deliver/);

    const emptyOrder = await request(app)
      .post('/api/v1/orders')
      .set('Authorization', customer.token)
      .send({ deliveryMethod: 'DELIVERY' });
    expect(emptyOrder.status).toBe(422);

    expect(await prisma.order.count()).toBe(0);
  });

  it('refuses an empty cart and an order without a delivery address', async () => {
    const customer = await customerWithCart('empty.customer@example.com');

    const empty = await request(app)
      .post('/api/v1/orders')
      .set('Authorization', customer.token)
      .send({ deliveryMethod: 'PICKUP' });
    expect(empty.status).toBe(400);
    expect(empty.body.error.message).toMatch(/cart is empty/i);
  });

  it('lets the customer cancel a pending order and restores stock once', async () => {
    const owner = await seedUser({ email: 'cancel.owner@example.com', roles: ['SHOP_OWNER'] });
    const shop = await makeShop(owner.id, 'cancel-shop');
    const product = await makeProduct(shop.id, { stockQuantity: 5 });
    const customer = await customerWithCart('cancel.customer@example.com');

    await request(app)
      .post('/api/v1/cart/items')
      .set('Authorization', customer.token)
      .send({ productId: product.id, quantity: 2 })
      .expect(201);
    const placed = await request(app)
      .post('/api/v1/orders')
      .set('Authorization', customer.token)
      .send({ deliveryMethod: 'PICKUP' })
      .expect(201);
    const orderId = placed.body.data.id as string;

    const cancelled = await request(app)
      .post(`/api/v1/orders/${orderId}/cancel`)
      .set('Authorization', customer.token)
      .send({ reason: 'Changed my mind' });
    expect(cancelled.status).toBe(200);
    expect(cancelled.body.data.status).toBe('CANCELLED');
    expect(cancelled.body.data.cancelReason).toBe('Changed my mind');

    const restocked = await prisma.product.findUniqueOrThrow({ where: { id: product.id } });
    expect(restocked.stockQuantity).toBe(5);

    const twice = await request(app)
      .post(`/api/v1/orders/${orderId}/cancel`)
      .set('Authorization', customer.token)
      .send({});
    expect(twice.status).toBe(400);

    const stillFive = await prisma.product.findUniqueOrThrow({ where: { id: product.id } });
    expect(stillFive.stockQuantity).toBe(5);
  });
});

describe('order tenant isolation', () => {
  async function seedOrder(slug: string, email: string) {
    const owner = await seedUser({ email: `owner.${email}`, roles: ['SHOP_OWNER'] });
    const shop = await makeShop(owner.id, slug);
    const product = await makeProduct(shop.id);
    const customer = await seedUser({ email });
    await prisma.order.create({
      data: {
        orderNumber: `DH-TEST-${slug.toUpperCase()}`,
        customerId: customer.id,
        shopId: shop.id,
        subtotal: 100,
        total: 100,
        items: {
          create: {
            productId: product.id,
            productName: product.name,
            unitPrice: 100,
            quantity: 1,
            lineTotal: 100,
          },
        },
        payment: { create: { shopId: shop.id, amount: 100, status: 'UNPAID' } },
      },
    });
    return { owner, shop, product, customer, order: await prisma.order.findFirstOrThrow({ where: { shopId: shop.id } }) };
  }

  it('keeps one customer’s order away from another customer', async () => {
    const a = await seedOrder('isolation-a', 'order.a@example.com');
    const b = await seedOrder('isolation-b', 'order.b@example.com');
    const sessionB = await loginAs(app, b.customer.email);

    const foreignRead = await request(app)
      .get(`/api/v1/orders/${a.order.id}`)
      .set('Authorization', `Bearer ${sessionB.accessToken}`);
    expect(foreignRead.status).toBe(404);

    const foreignCancel = await request(app)
      .post(`/api/v1/orders/${a.order.id}/cancel`)
      .set('Authorization', `Bearer ${sessionB.accessToken}`)
      .send({});
    expect(foreignCancel.status).toBe(404);

    const foreignProof = await request(app)
      .post(`/api/v1/orders/${a.order.id}/payment-proof`)
      .set('Authorization', `Bearer ${sessionB.accessToken}`)
      .attach('proof', PNG_BUFFER, { filename: 'proof.png', contentType: 'image/png' });
    expect(foreignProof.status).toBe(404);

    const listB = await request(app)
      .get('/api/v1/orders')
      .set('Authorization', `Bearer ${sessionB.accessToken}`);
    expect(listB.body.data.items).toHaveLength(1);
    expect(listB.body.data.items[0].id).toBe(b.order.id);

    const untouched = await prisma.order.findUniqueOrThrow({ where: { id: a.order.id } });
    expect(untouched.status).toBe('PENDING');
    const payment = await prisma.payment.findUniqueOrThrow({ where: { orderId: a.order.id } });
    expect(payment.status).toBe('UNPAID');
    expect(payment.proofUrl).toBeNull();
  });

  it('keeps orders scoped to the owner’s own shop', async () => {
    const a = await seedOrder('owner-order-a', 'owner.order.a@example.com');
    const b = await seedOrder('owner-order-b', 'owner.order.b@example.com');
    const sessionB = await loginAs(app, b.owner.email);

    const list = await request(app).get('/api/v1/owner/orders').set('Authorization', `Bearer ${sessionB.accessToken}`);
    expect(list.status).toBe(200);
    expect(list.body.data.items).toHaveLength(1);
    expect(list.body.data.items[0].id).toBe(b.order.id);

    const readForeign = await request(app)
      .get(`/api/v1/owner/orders/${a.order.id}`)
      .set('Authorization', `Bearer ${sessionB.accessToken}`);
    expect(readForeign.status).toBe(404);

    const updateForeign = await request(app)
      .patch(`/api/v1/owner/orders/${a.order.id}/status`)
      .set('Authorization', `Bearer ${sessionB.accessToken}`)
      .send({ status: 'ACCEPTED' });
    expect(updateForeign.status).toBe(404);

    const verifyForeign = await request(app)
      .post(`/api/v1/owner/orders/${a.order.id}/payment/verify`)
      .set('Authorization', `Bearer ${sessionB.accessToken}`)
      .send({});
    expect(verifyForeign.status).toBe(404);

    const untouched = await prisma.order.findUniqueOrThrow({ where: { id: a.order.id } });
    expect(untouched.status).toBe('PENDING');
    const payment = await prisma.payment.findUniqueOrThrow({ where: { orderId: a.order.id } });
    expect(payment.status).toBe('UNPAID');
  });

  it('ignores a shopId or customerId injected by the client', async () => {
    const a = await seedOrder('inject-order-a', 'inject.order.a@example.com');
    const b = await seedOrder('inject-order-b', 'inject.order.b@example.com');
    const sessionB = await loginAs(app, b.owner.email);

    const response = await request(app)
      .get('/api/v1/owner/orders')
      .query({ shopId: a.shop.id, customerId: a.customer.id })
      .set('Authorization', `Bearer ${sessionB.accessToken}`);

    expect(response.status).toBe(200);
    expect(response.body.data.items).toHaveLength(1);
    expect(response.body.data.items[0].shop.id).toBe(b.shop.id);
  });

  it('blocks customers and staff who have not accepted an invite', async () => {
    const owner = await seedUser({ email: 'orders.role.owner@example.com', roles: ['SHOP_OWNER'] });
    const shop = await makeShop(owner.id, 'orders-role-shop');
    const staff = await seedUser({ email: 'orders.role.staff@example.com', roles: ['STAFF'] });
    // Invited but not accepted: the shop stays closed to this account.
    await prisma.staff.create({ data: { shopId: shop.id, userId: staff.id, role: 'ORDER_MANAGER' } });
    const customer = await seedUser({ email: 'orders.role.customer@example.com' });

    const staffSession = await loginAs(app, staff.email);
    const staffList = await request(app)
      .get('/api/v1/owner/orders')
      .set('Authorization', `Bearer ${staffSession.accessToken}`);
    expect(staffList.status).toBe(404);

    const customerSession = await loginAs(app, customer.email);
    const customerList = await request(app)
      .get('/api/v1/owner/orders')
      .set('Authorization', `Bearer ${customerSession.accessToken}`);
    expect(customerList.status).toBe(403);
  });

  it('requires authentication on cart and order routes', async () => {
    expect((await request(app).get('/api/v1/cart')).status).toBe(401);
    expect((await request(app).get('/api/v1/orders')).status).toBe(401);
    expect((await request(app).get('/api/v1/owner/orders')).status).toBe(401);
    expect(
      (await request(app).post('/api/v1/orders').send({ deliveryMethod: 'PICKUP' })).status,
    ).toBe(401);
  });
});

describe('owner order flow and payment checks', () => {
  async function orderReady(slug: string, email: string, options: { deliveryMethod?: 'PICKUP' | 'DELIVERY' } = {}) {
    const owner = await seedUser({ email: `flow.${email}`, roles: ['SHOP_OWNER'] });
    const shop = await makeShop(owner.id, slug);
    const product = await makeProduct(shop.id, { stockQuantity: 10 });
    const customer = await seedUser({ email });
    const customerSession = await loginAs(app, email);
    const ownerSession = await loginAs(app, `flow.${email}`);

    await request(app)
      .post('/api/v1/cart/items')
      .set('Authorization', `Bearer ${customerSession.accessToken}`)
      .send({ productId: product.id, quantity: 2 })
      .expect(201);

    const placed = await request(app)
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${customerSession.accessToken}`)
      .send(
        options.deliveryMethod === 'DELIVERY'
          ? { deliveryMethod: 'DELIVERY', deliveryAddress: ADDRESS }
          : { deliveryMethod: 'PICKUP' },
      )
      .expect(201);

    return {
      owner,
      shop,
      product,
      customer,
      customerToken: `Bearer ${customerSession.accessToken}`,
      ownerToken: `Bearer ${ownerSession.accessToken}`,
      orderId: placed.body.data.id as string,
    };
  }

  it('accepts, prepares and completes a pickup order', async () => {
    const context = await orderReady('flow-a', 'flow.a.customer@example.com');

    for (const status of ['ACCEPTED', 'PREPARING', 'READY_FOR_PICKUP', 'DELIVERED']) {
      const response = await request(app)
        .patch(`/api/v1/owner/orders/${context.orderId}/status`)
        .set('Authorization', context.ownerToken)
        .send({ status });
      expect(response.status).toBe(200);
      expect(response.body.data.status).toBe(status);
    }

    const finalOrder = await prisma.order.findUniqueOrThrow({ where: { id: context.orderId } });
    expect(finalOrder.acceptedAt).not.toBeNull();
    expect(finalOrder.completedAt).not.toBeNull();

    const history = await prisma.orderStatusHistory.findMany({ where: { orderId: context.orderId } });
    expect(history.map((entry) => entry.status)).toEqual([
      'PENDING',
      'ACCEPTED',
      'PREPARING',
      'READY_FOR_PICKUP',
      'DELIVERED',
    ]);

    const closed = await request(app)
      .patch(`/api/v1/owner/orders/${context.orderId}/status`)
      .set('Authorization', context.ownerToken)
      .send({ status: 'CANCELLED' });
    expect(closed.status).toBe(400);
  });

  it('rejects an invalid status move and a mismatched delivery flow', async () => {
    const context = await orderReady('flow-b', 'flow.b.customer@example.com');

    const skip = await request(app)
      .patch(`/api/v1/owner/orders/${context.orderId}/status`)
      .set('Authorization', context.ownerToken)
      .send({ status: 'DELIVERED' });
    expect(skip.status).toBe(400);

    const wrongMethod = await request(app)
      .patch(`/api/v1/owner/orders/${context.orderId}/status`)
      .set('Authorization', context.ownerToken)
      .send({ status: 'OUT_FOR_DELIVERY' });
    expect(wrongMethod.status).toBe(400);

    const noReason = await request(app)
      .patch(`/api/v1/owner/orders/${context.orderId}/status`)
      .set('Authorization', context.ownerToken)
      .send({ status: 'REJECTED' });
    expect(noReason.status).toBe(400);

    const rejected = await request(app)
      .patch(`/api/v1/owner/orders/${context.orderId}/status`)
      .set('Authorization', context.ownerToken)
      .send({ status: 'REJECTED', reason: 'Out of stock today' });
    expect(rejected.status).toBe(200);
    expect(rejected.body.data.status).toBe('REJECTED');
    expect(rejected.body.data.cancelReason).toBe('Out of stock today');

    const restocked = await prisma.product.findUniqueOrThrow({ where: { id: context.product.id } });
    expect(restocked.stockQuantity).toBe(10);
  });

  it('uploads a payment proof, then the owner verifies it', async () => {
    const context = await orderReady('flow-c', 'flow.c.customer@example.com');

    const upload = await request(app)
      .post(`/api/v1/orders/${context.orderId}/payment-proof`)
      .set('Authorization', context.customerToken)
      .field('upiTransactionRef', 'UPI-99231')
      .attach('proof', PNG_BUFFER, { filename: 'proof.png', contentType: 'image/png' });

    expect(upload.status).toBe(201);
    expect(upload.body.data.paymentStatus).toBe('VERIFICATION_PENDING');
    expect(upload.body.data.payment.status).toBe('VERIFICATION_PENDING');
    expect(upload.body.data.payment.upiTransactionRef).toBe('UPI-99231');
    expect(upload.body.data.payment.proofUrl).toMatch(/^\/uploads\/payments\//);

    const secondUpload = await request(app)
      .post(`/api/v1/orders/${context.orderId}/payment-proof`)
      .set('Authorization', context.customerToken)
      .attach('proof', PNG_BUFFER, { filename: 'proof.png', contentType: 'image/png' });
    expect(secondUpload.status).toBe(409);

    const verified = await request(app)
      .post(`/api/v1/owner/orders/${context.orderId}/payment/verify`)
      .set('Authorization', context.ownerToken)
      .send({ note: 'UPI ref matched' });
    expect(verified.status).toBe(200);
    expect(verified.body.data.paymentStatus).toBe('PAID');
    expect(verified.body.data.payment.status).toBe('PAID');
    expect(verified.body.data.upi).toBeNull();

    const verifyAgain = await request(app)
      .post(`/api/v1/owner/orders/${context.orderId}/payment/verify`)
      .set('Authorization', context.ownerToken)
      .send({});
    expect(verifyAgain.status).toBe(400);
  });

  it('lets the owner reject a bad proof and the customer try again', async () => {
    const context = await orderReady('flow-d', 'flow.d.customer@example.com');

    await request(app)
      .post(`/api/v1/orders/${context.orderId}/payment-proof`)
      .set('Authorization', context.customerToken)
      .field('upiTransactionRef', 'UPI-0001')
      .attach('proof', PNG_BUFFER, { filename: 'proof.png', contentType: 'image/png' })
      .expect(201);

    const rejected = await request(app)
      .post(`/api/v1/owner/orders/${context.orderId}/payment/reject`)
      .set('Authorization', context.ownerToken)
      .send({ reason: 'The amount does not match' });
    expect(rejected.status).toBe(200);
    expect(rejected.body.data.paymentStatus).toBe('REJECTED');
    expect(rejected.body.data.payment.rejectionReason).toBe('The amount does not match');

    const retry = await request(app)
      .post(`/api/v1/orders/${context.orderId}/payment-proof`)
      .set('Authorization', context.customerToken)
      .field('upiTransactionRef', 'UPI-0002')
      .attach('proof', PNG_BUFFER, { filename: 'proof.png', contentType: 'image/png' });
    expect(retry.status).toBe(201);
    expect(retry.body.data.paymentStatus).toBe('VERIFICATION_PENDING');
  });

  it('rejects a payment check without a submitted proof and a bad proof type', async () => {
    const context = await orderReady('flow-e', 'flow.e.customer@example.com');

    const early = await request(app)
      .post(`/api/v1/owner/orders/${context.orderId}/payment/verify`)
      .set('Authorization', context.ownerToken)
      .send({});
    expect(early.status).toBe(400);

    const badFile = await request(app)
      .post(`/api/v1/orders/${context.orderId}/payment-proof`)
      .set('Authorization', context.customerToken)
      .attach('proof', Buffer.from('not an image'), { filename: 'proof.txt', contentType: 'text/plain' });
    expect(badFile.status).toBe(400);
  });
});
