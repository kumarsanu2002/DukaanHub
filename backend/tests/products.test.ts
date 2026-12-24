import request from 'supertest';
import { app } from '../src/app';
import { prisma } from '../src/lib/prisma';
import { loginAs, seedShop, seedUser } from './helpers';

async function ownerSession(email: string, options: { plan?: boolean } = {}) {
  const user = await seedUser({ email, roles: ['SHOP_OWNER'] });
  const shop = await seedShop(user.id, `shop-${email.split('@')[0]}`, {}, { plan: options.plan ?? true });
  return { user, shop, session: await loginAs(app, email) };
}

function productPayload(overrides: Record<string, unknown> = {}) {
  return {
    name: 'Cotton Kurta',
    price: 899,
    compareAtPrice: 1299,
    stockQuantity: 12,
    taxPercent: 5,
    description: 'Handloom cotton kurta with side slits.',
    ...overrides,
  };
}

describe('product management', () => {
  it('creates a product with an image and a variant', async () => {
    const owner = await seedUser({ email: 'catalog.owner@example.com', roles: ['SHOP_OWNER'] });
    const shop = await seedShop(owner.id, 'catalog-shop', {}, { plan: true });
    const session = await loginAs(app, owner.email);

    const category = await request(app)
      .post('/api/v1/owner/categories')
      .set('Authorization', `Bearer ${session.accessToken}`)
      .send({ name: 'Ethnic wear' });
    expect(category.status).toBe(201);

    const created = await request(app)
      .post('/api/v1/owner/products')
      .set('Authorization', `Bearer ${session.accessToken}`)
      .send(
        productPayload({
          categoryId: category.body.data.id,
          imageUrls: ['/uploads/products/kurta.png'],
          variants: [{ name: 'Size', value: 'M', stockQuantity: 4 }],
        }),
      );

    expect(created.status).toBe(201);
    expect(created.body.data.price).toBe(899);
    expect(created.body.data.images).toHaveLength(1);
    expect(created.body.data.variants).toHaveLength(1);
    expect(created.body.data.category.name).toBe('Ethnic wear');

    const stored = await prisma.product.findUniqueOrThrow({ where: { id: created.body.data.id } });
    expect(stored.shopId).toBe(shop.id);
    expect(stored.slug).toBe('cotton-kurta');
  });

  it('rejects a category that belongs to another shop', async () => {
    const ownerA = await seedUser({ email: 'cat.a@example.com', roles: ['SHOP_OWNER'] });
    const ownerB = await seedUser({ email: 'cat.b@example.com', roles: ['SHOP_OWNER'] });
    await seedShop(ownerA.id, 'cat-shop-a', {}, { plan: true });
    const shopB = await seedShop(ownerB.id, 'cat-shop-b');
    const categoryB = await prisma.productCategory.create({
      data: { shopId: shopB.id, name: 'Other Shop', slug: 'other-shop' },
    });

    const session = await loginAs(app, ownerA.email);
    const response = await request(app)
      .post('/api/v1/owner/products')
      .set('Authorization', `Bearer ${session.accessToken}`)
      .send(productPayload({ categoryId: categoryB.id }));

    expect(response.status).toBe(400);
    expect(await prisma.product.count()).toBe(0);
  });

  it('keeps product reads and writes inside the tenant', async () => {
    const a = await ownerSession('tenant.a@example.com');
    const b = await ownerSession('tenant.b@example.com');

    const created = await request(app)
      .post('/api/v1/owner/products')
      .set('Authorization', `Bearer ${a.session.accessToken}`)
      .send(productPayload());
    expect(created.status).toBe(201);

    const read = await request(app)
      .get(`/api/v1/owner/products/${created.body.data.id}`)
      .set('Authorization', `Bearer ${b.session.accessToken}`);
    const update = await request(app)
      .patch(`/api/v1/owner/products/${created.body.data.id}`)
      .set('Authorization', `Bearer ${b.session.accessToken}`)
      .send({ price: 1 });
    const remove = await request(app)
      .delete(`/api/v1/owner/products/${created.body.data.id}`)
      .set('Authorization', `Bearer ${b.session.accessToken}`);
    const list = await request(app)
      .get('/api/v1/owner/products')
      .set('Authorization', `Bearer ${b.session.accessToken}`);

    expect(read.status).toBe(404);
    expect(update.status).toBe(404);
    expect(remove.status).toBe(404);
    expect(list.body.data).toHaveLength(0);

    const stillThere = await prisma.product.findUniqueOrThrow({ where: { id: created.body.data.id } });
    expect(Number(stillThere.price)).toBe(899);
    expect(stillThere.deletedAt).toBeNull();
  });

  it('updates and soft-deletes a product', async () => {
    const owner = await ownerSession('edit.owner@example.com');
    const created = await request(app)
      .post('/api/v1/owner/products')
      .set('Authorization', `Bearer ${owner.session.accessToken}`)
      .send(productPayload());
    expect(created.status).toBe(201);

    const updated = await request(app)
      .patch(`/api/v1/owner/products/${created.body.data.id}`)
      .set('Authorization', `Bearer ${owner.session.accessToken}`)
      .send({ price: 799, stockQuantity: 5, isActive: false });
    expect(updated.status).toBe(200);
    expect(updated.body.data.price).toBe(799);
    expect(updated.body.data.isActive).toBe(false);

    await request(app)
      .delete(`/api/v1/owner/products/${created.body.data.id}`)
      .set('Authorization', `Bearer ${owner.session.accessToken}`)
      .expect(204);

    const after = await request(app)
      .get(`/api/v1/owner/products/${created.body.data.id}`)
      .set('Authorization', `Bearer ${owner.session.accessToken}`);
    expect(after.status).toBe(404);

    const list = await request(app)
      .get('/api/v1/owner/products')
      .set('Authorization', `Bearer ${owner.session.accessToken}`);
    expect(list.body.data).toHaveLength(0);
  });

  it('rejects a compare-at price below the selling price', async () => {
    const owner = await ownerSession('price.owner@example.com');
    const response = await request(app)
      .post('/api/v1/owner/products')
      .set('Authorization', `Bearer ${owner.session.accessToken}`)
      .send(productPayload({ compareAtPrice: 500 }));

    expect(response.status).toBe(422);
  });

  it('blocks new products until a plan is active', async () => {
    const owner = await ownerSession('noplan.owner@example.com', { plan: false });
    const blocked = await request(app)
      .post('/api/v1/owner/products')
      .set('Authorization', `Bearer ${owner.session.accessToken}`)
      .send(productPayload());
    expect(blocked.status).toBe(403);
    expect(blocked.body.error.code).toBe('PLAN_REQUIRED');
    expect(await prisma.product.count()).toBe(0);

    const plan = await prisma.subscriptionPlan.create({
      data: { name: 'Starter', slug: 'starter-plan', priceMonthly: 199, priceYearly: 1990 },
    });
    await prisma.shopSubscription.create({
      data: {
        shopId: owner.shop.id,
        planId: plan.id,
        status: 'ACTIVE',
        amount: 199,
        startsAt: new Date(),
        endsAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
      },
    });

    const allowed = await request(app)
      .post('/api/v1/owner/products')
      .set('Authorization', `Bearer ${owner.session.accessToken}`)
      .send(productPayload());
    expect(allowed.status).toBe(201);
  });

  it('enforces the active plan product limit', async () => {
    const owner = await ownerSession('limit.owner@example.com', { plan: false });
    const plan = await prisma.subscriptionPlan.create({
      data: { name: 'Tiny', slug: 'tiny-plan', priceMonthly: 99, priceYearly: 999, productLimit: 1 },
    });
    await prisma.shopSubscription.create({
      data: {
        shopId: owner.shop.id,
        planId: plan.id,
        status: 'ACTIVE',
        amount: 99,
        startsAt: new Date(),
        endsAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
      },
    });

    const first = await request(app)
      .post('/api/v1/owner/products')
      .set('Authorization', `Bearer ${owner.session.accessToken}`)
      .send(productPayload({ name: 'First Item' }));
    const second = await request(app)
      .post('/api/v1/owner/products')
      .set('Authorization', `Bearer ${owner.session.accessToken}`)
      .send(productPayload({ name: 'Second Item' }));

    expect(first.status).toBe(201);
    expect(second.status).toBe(403);
    expect(second.body.error.code).toBe('PLAN_LIMIT_REACHED');
  });

  it('keeps product categories inside the tenant', async () => {
    const a = await ownerSession('catowner.a@example.com');
    const b = await ownerSession('catowner.b@example.com');

    const created = await request(app)
      .post('/api/v1/owner/categories')
      .set('Authorization', `Bearer ${a.session.accessToken}`)
      .send({ name: 'Summer' });
    expect(created.status).toBe(201);

    const otherRead = await request(app)
      .get('/api/v1/owner/categories')
      .set('Authorization', `Bearer ${b.session.accessToken}`);
    const otherUpdate = await request(app)
      .patch(`/api/v1/owner/categories/${created.body.data.id}`)
      .set('Authorization', `Bearer ${b.session.accessToken}`)
      .send({ name: 'Hijacked' });
    const otherDelete = await request(app)
      .delete(`/api/v1/owner/categories/${created.body.data.id}`)
      .set('Authorization', `Bearer ${b.session.accessToken}`);

    expect(otherRead.body.data).toHaveLength(0);
    expect(otherUpdate.status).toBe(404);
    expect(otherDelete.status).toBe(404);

    const stored = await prisma.productCategory.findUniqueOrThrow({ where: { id: created.body.data.id } });
    expect(stored.name).toBe('Summer');
  });

  it('blocks customers from the product routes', async () => {
    const customer = await seedUser({ email: 'buyer.only@example.com', roles: ['CUSTOMER'] });
    const session = await loginAs(app, customer.email);

    const response = await request(app)
      .get('/api/v1/owner/products')
      .set('Authorization', `Bearer ${session.accessToken}`);
    expect(response.status).toBe(403);
  });
});
