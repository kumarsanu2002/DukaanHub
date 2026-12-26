import request from 'supertest';
import { app } from '../src/app';
import { listApiRoutes } from '../src/docs/openapi';
import { prisma } from '../src/lib/prisma';
import { PNG_BUFFER, loginAs, seedShop, seedUser } from './helpers';

type Method = 'get' | 'post' | 'put' | 'patch' | 'delete';

function call(method: Method, path: string, token?: string) {
  const test = request(app)[method](path);
  return token ? test.set('Authorization', `Bearer ${token}`) : test;
}

const fillIds = (path: string) => path.replace(/:[A-Za-z0-9_]+/g, 'missing-id');

async function buildTenantFixture() {
  const admin = await seedUser({ email: 'root@dukaanhub.test', roles: ['SUPER_ADMIN'] });
  const ownerA = await seedUser({ email: 'matrix.owner.a@example.com', roles: ['SHOP_OWNER'] });
  const ownerB = await seedUser({ email: 'matrix.owner.b@example.com', roles: ['SHOP_OWNER'] });
  const shopA = await seedShop(ownerA.id, 'matrix-shop-a', { name: 'Matrix Shop A' });
  const shopB = await seedShop(ownerB.id, 'matrix-shop-b', { name: 'Matrix Shop B' });

  const customerA = await seedUser({ email: 'matrix.customer.a@example.com' });
  const customerB = await seedUser({ email: 'matrix.customer.b@example.com' });
  const plainCustomer = await seedUser({ email: 'matrix.customer@example.com' });
  const staffUserA = await seedUser({ email: 'matrix.staff.a@example.com', roles: ['STAFF'] });
  const invitee = await seedUser({ email: 'matrix.invitee@example.com', roles: ['STAFF'] });

  const categoryA = await prisma.productCategory.create({ data: { shopId: shopA.id, name: 'Ethnic', slug: 'ethnic' } });
  const productA = await prisma.product.create({
    data: { shopId: shopA.id, categoryId: categoryA.id, name: 'Kurta A', slug: 'kurta-a', price: 500, images: { create: [{ url: '/uploads/x.png' }] } },
    include: { images: true },
  });

  const orderA = await prisma.order.create({
    data: {
      orderNumber: 'MTX-A-1',
      shopId: shopA.id,
      customerId: customerA.id,
      status: 'PENDING',
      paymentStatus: 'UNPAID',
      subtotal: 500,
      total: 500,
      payment: { create: { shopId: shopA.id, amount: 500, method: 'UPI', status: 'UNPAID' } },
      delivery: { create: { shopId: shopA.id, method: 'DELIVERY', status: 'PENDING' } },
    },
    include: { payment: true, delivery: true },
  });
  await prisma.order.create({
    data: { orderNumber: 'MTX-B-1', shopId: shopB.id, customerId: customerB.id, subtotal: 700, total: 700 },
  });

  const staffRowA = await prisma.staff.create({
    data: { shopId: shopA.id, userId: staffUserA.id, role: 'MANAGER', acceptedAt: new Date() },
  });
  // An invite that was never accepted. The row is active, but access must stay closed.
  const pendingInvite = await prisma.staff.create({
    data: { shopId: shopA.id, userId: invitee.id, role: 'ORDER_MANAGER', acceptedAt: null },
  });

  const [adminSession, ownerASession, ownerBSession, customerSession, inviteeSession] = await Promise.all([
    loginAs(app, admin.email),
    loginAs(app, ownerA.email),
    loginAs(app, ownerB.email),
    loginAs(app, plainCustomer.email),
    loginAs(app, invitee.email),
  ]);

  return {
    admin, ownerA, ownerB, shopA, shopB, customerA, customerB, staffRowA, pendingInvite,
    categoryA, productA, orderA,
    adminToken: adminSession.accessToken,
    ownerAToken: ownerASession.accessToken,
    ownerBToken: ownerBSession.accessToken,
    customerToken: customerSession.accessToken,
    inviteeToken: inviteeSession.accessToken,
  };
}

describe('route access matrix', () => {
  it('rejects unauthenticated calls to every private route', async () => {
    const privatePrefixes = ['/api/v1/owner', '/api/v1/admin', '/api/v1/staff', '/api/v1/notifications', '/api/v1/cart', '/api/v1/orders', '/api/v1/bookings'];
    // GET /api/v1/clinics and GET /api/v1/clinics/:slug are public; POST /api/v1/clinics is private.
    const routes = listApiRoutes().filter(
      (route) =>
        (route.expressPath === '/api/v1/clinics' && route.method === 'post') ||
        privatePrefixes.some((prefix) => route.expressPath.startsWith(prefix)),
    );
    expect(routes.length).toBeGreaterThan(50);

    for (const route of routes) {
      const response = await call(route.method, fillIds(route.expressPath));
      expect({ route: `${route.method.toUpperCase()} ${route.expressPath}`, status: response.status }).toEqual({
        route: `${route.method.toUpperCase()} ${route.expressPath}`,
        status: 401,
      });
    }

    const shopRegister = await call('post', '/api/v1/shops');
    expect(shopRegister.status).toBe(401);
  });

  it('blocks customers from every owner and admin route', async () => {
    const fx = await buildTenantFixture();
    const routes = listApiRoutes().filter(
      (route) => route.expressPath.startsWith('/api/v1/owner') || route.expressPath.startsWith('/api/v1/admin'),
    );

    for (const route of routes) {
      const response = await call(route.method, fillIds(route.expressPath), fx.customerToken);
      expect({ route: `${route.method.toUpperCase()} ${route.expressPath}`, status: response.status }).toEqual({
        route: `${route.method.toUpperCase()} ${route.expressPath}`,
        status: 403,
      });
    }
  });

  it('blocks shop owners from every admin route', async () => {
    const fx = await buildTenantFixture();
    const routes = listApiRoutes().filter((route) => route.expressPath.startsWith('/api/v1/admin'));

    for (const route of routes) {
      const response = await call(route.method, fillIds(route.expressPath), fx.ownerBToken);
      expect({ route: `${route.method.toUpperCase()} ${route.expressPath}`, status: response.status }).toEqual({
        route: `${route.method.toUpperCase()} ${route.expressPath}`,
        status: 403,
      });
    }
  });

  it('answers 4xx and never 2xx or 5xx for the owner’s own routes with unknown IDs', async () => {
    const fx = await buildTenantFixture();
    const routes = listApiRoutes().filter(
      (route) => route.expressPath.startsWith('/api/v1/owner/') && route.params.length > 0,
    );
    expect(routes.length).toBeGreaterThanOrEqual(10);

    for (const route of routes) {
      const response = await call(route.method, fillIds(route.expressPath), fx.ownerAToken);
      expect({ route: `${route.method.toUpperCase()} ${route.expressPath}`, ok: [400, 404, 409, 422].includes(response.status) }).toEqual({
        route: `${route.method.toUpperCase()} ${route.expressPath}`,
        ok: true,
      });
    }
  });
});

describe('cross-tenant resource access', () => {
  it('does not let one shop read or change another shop’s products, categories, orders, deliveries and staff', async () => {
    const fx = await buildTenantFixture();
    const token = fx.ownerBToken;
    const productId = fx.productA.id;
    const imageId = fx.productA.images[0]!.id;
    const orderId = fx.orderA.id;
    const deliveryId = fx.orderA.delivery!.id;
    const staffId = fx.staffRowA.id;
    const catId = fx.categoryA.id;

    const attempts: Array<{ label: string; run: () => request.Test; expected: number }> = [
      { label: 'read product', run: () => call('get', `/api/v1/owner/products/${productId}`, token), expected: 404 },
      { label: 'change product', run: () => call('patch', `/api/v1/owner/products/${productId}`, token).send({ name: 'Hacked' }), expected: 404 },
      { label: 'delete product', run: () => call('delete', `/api/v1/owner/products/${productId}`, token), expected: 404 },
      { label: 'add product image', run: () => call('post', `/api/v1/owner/products/${productId}/images`, token).attach('images', PNG_BUFFER, 'x.png'), expected: 404 },
      { label: 'remove product image', run: () => call('delete', `/api/v1/owner/products/${productId}/images/${imageId}`, token), expected: 404 },
      { label: 'change category', run: () => call('patch', `/api/v1/owner/categories/${catId}`, token).send({ name: 'Hacked' }), expected: 404 },
      { label: 'delete category', run: () => call('delete', `/api/v1/owner/categories/${catId}`, token), expected: 404 },
      { label: 'read order', run: () => call('get', `/api/v1/owner/orders/${orderId}`, token), expected: 404 },
      { label: 'change order status', run: () => call('patch', `/api/v1/owner/orders/${orderId}/status`, token).send({ status: 'ACCEPTED' }), expected: 404 },
      { label: 'verify payment', run: () => call('post', `/api/v1/owner/orders/${orderId}/payment/verify`, token).send({}), expected: 404 },
      { label: 'reject payment', run: () => call('post', `/api/v1/owner/orders/${orderId}/payment/reject`, token).send({ reason: 'Not received' }), expected: 404 },
      { label: 'read delivery', run: () => call('get', `/api/v1/owner/deliveries/${deliveryId}`, token), expected: 404 },
      { label: 'assign delivery', run: () => call('patch', `/api/v1/owner/deliveries/${deliveryId}/assign`, token).send({ assigneeName: 'Outside Rider', assigneePhone: '+919800000000' }), expected: 404 },
      { label: 'update delivery', run: () => call('patch', `/api/v1/owner/deliveries/${deliveryId}`, token).send({ status: 'OUT_FOR_DELIVERY' }), expected: 404 },
      { label: 'change staff role', run: () => call('patch', `/api/v1/owner/staff/${staffId}`, token).send({ role: 'DELIVERY' }), expected: 404 },
      { label: 'pause staff member', run: () => call('delete', `/api/v1/owner/staff/${staffId}`, token), expected: 404 },
      { label: 'read shop by ID', run: () => call('get', `/api/v1/owner/shops/${fx.shopA.id}`, token), expected: 403 },
    ];

    for (const attempt of attempts) {
      const response = await attempt.run();
      expect({ attempt: attempt.label, status: response.status }).toEqual({ attempt: attempt.label, status: attempt.expected });
    }

    // Nothing in shop A changed.
    const product = await prisma.product.findUniqueOrThrow({ where: { id: productId }, include: { images: true } });
    expect(product.name).toBe('Kurta A');
    expect(product.deletedAt).toBeNull();
    expect(product.images).toHaveLength(1);

    const category = await prisma.productCategory.findUniqueOrThrow({ where: { id: catId } });
    expect(category.name).toBe('Ethnic');

    const order = await prisma.order.findUniqueOrThrow({ where: { id: orderId }, include: { payment: true, delivery: true } });
    expect(order.status).toBe('PENDING');
    expect(order.payment?.status).toBe('UNPAID');
    expect(order.delivery?.status).toBe('PENDING');
    expect(order.delivery?.assigneeName).toBeNull();
    expect(order.delivery?.assigneeStaffId).toBeNull();

    const staff = await prisma.staff.findUniqueOrThrow({ where: { id: staffId } });
    expect(staff.role).toBe('MANAGER');
    expect(staff.isActive).toBe(true);
  });

  it('keeps each owner’s context, shop, orders and analytics on their own shop', async () => {
    const fx = await buildTenantFixture();

    const contextA = await call('get', '/api/v1/owner/context', fx.ownerAToken);
    expect(contextA.body.data.owned.map((shop: { slug: string }) => shop.slug)).toEqual(['matrix-shop-a']);
    expect(contextA.body.data.staff).toEqual([]);

    const shopB = await call('get', '/api/v1/owner/shop', fx.ownerBToken);
    expect(shopB.body.data.shop.slug).toBe('matrix-shop-b');

    const ordersA = await call('get', '/api/v1/owner/orders', fx.ownerAToken);
    expect(ordersA.body.data.items.map((order: { orderNumber: string }) => order.orderNumber)).toEqual(['MTX-A-1']);

    const ordersB = await call('get', '/api/v1/owner/orders', fx.ownerBToken);
    expect(ordersB.body.data.items.map((order: { orderNumber: string }) => order.orderNumber)).toEqual(['MTX-B-1']);

    const analyticsA = await call('get', `/api/v1/owner/analytics/overview?days=30&shopId=${fx.shopB.id}`, fx.ownerAToken);
    expect(analyticsA.body.data.customers.totalCustomers).toBe(1);
    expect(analyticsA.body.data.orders.placed).toBe(1);
  });

  it('blocks admin shop and payment actions from another shop owner', async () => {
    const fx = await buildTenantFixture();
    const payment = await prisma.subscriptionPayment.create({
      data: {
        shopId: fx.shopA.id,
        planId: (await prisma.subscriptionPlan.create({ data: { name: 'Starter', slug: 'starter', priceMonthly: 199, priceYearly: 1990 } })).id,
        amount: 199,
        paymentRef: 'UTR-MTX',
        submittedById: fx.ownerA.id,
        status: 'PENDING',
      },
    });

    const status = await call('patch', `/api/v1/admin/shops/${fx.shopA.id}/status`, fx.ownerBToken).send({ status: 'SUSPENDED' });
    const approve = await call('post', `/api/v1/admin/subscriptions/${payment.id}/approve`, fx.ownerBToken);
    const detail = await call('get', `/api/v1/admin/shops/${fx.shopA.id}`, fx.ownerBToken);
    expect([status.status, approve.status, detail.status]).toEqual([403, 403, 403]);

    expect((await prisma.shop.findUniqueOrThrow({ where: { id: fx.shopA.id } })).status).toBe('APPROVED');
    expect((await prisma.subscriptionPayment.findUniqueOrThrow({ where: { id: payment.id } })).status).toBe('PENDING');
    expect(await prisma.shopSubscription.findUnique({ where: { shopId: fx.shopA.id } })).toBeNull();
  });
});

describe('unaccepted staff invites', () => {
  it('gives an invited person no shop data until they accept', async () => {
    const fx = await buildTenantFixture();
    const token = fx.inviteeToken;

    const shopById = await call('get', `/api/v1/owner/shops/${fx.shopA.id}`, token);
    expect(shopById.status).toBe(403);

    const context = await call('get', '/api/v1/owner/context', token);
    expect(context.status).toBe(403);

    const orders = await call('get', '/api/v1/owner/orders', token);
    expect(orders.status).toBe(404);

    const deliveries = await call('get', '/api/v1/owner/deliveries', token);
    expect(deliveries.status).toBe(404);

    const analytics = await call('get', '/api/v1/owner/analytics/overview', token);
    expect(analytics.status).toBe(403);

    // The invite is listed for the invitee while it is open.
    const invites = await call('get', '/api/v1/staff/invites', token);
    expect(invites.status).toBe(200);
    expect(invites.body.data.map((invite: { id: string }) => invite.id)).toContain(fx.pendingInvite.id);

    // After accepting the invite, the same account can work in the shop.
    await prisma.staff.update({ where: { id: fx.pendingInvite.id }, data: { acceptedAt: new Date() } });

    const shopAfter = await call('get', `/api/v1/owner/shops/${fx.shopA.id}`, token);
    expect(shopAfter.status).toBe(200);

    const ordersAfter = await call('get', '/api/v1/owner/orders', token);
    expect(ordersAfter.status).toBe(200);
    expect(ordersAfter.body.data.items.map((order: { orderNumber: string }) => order.orderNumber)).toEqual(['MTX-A-1']);
  });

  it('keeps an order manager out of owner-only tools', async () => {
    const fx = await buildTenantFixture();
    await prisma.staff.update({ where: { id: fx.pendingInvite.id }, data: { acceptedAt: new Date() } });
    const token = fx.inviteeToken;

    const staffList = await call('get', '/api/v1/owner/staff', token);
    const products = await call('get', '/api/v1/owner/products', token);
    const categories = await call('get', '/api/v1/owner/categories', token);
    const subscription = await call('get', '/api/v1/owner/subscription', token);
    const context = await call('get', '/api/v1/owner/context', token);
    expect([staffList.status, products.status, categories.status, subscription.status, context.status]).toEqual([403, 403, 403, 403, 403]);

    // An order manager may read and move shop orders.
    const order = await call('get', `/api/v1/owner/orders/${fx.orderA.id}`, token);
    expect(order.status).toBe(200);
    const moved = await call('patch', `/api/v1/owner/orders/${fx.orderA.id}/status`, token).send({ status: 'ACCEPTED' });
    expect(moved.status).toBe(200);
  });
});
