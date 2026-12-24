import request from 'supertest';
import { app } from '../src/app';
import { prisma } from '../src/lib/prisma';
import { loginAs, seedActiveSubscription, seedMarketplaceCategory, seedShop, seedUser } from './helpers';

async function seedApprovedShop(input: {
  email: string;
  slug: string;
  name?: string;
  city?: string;
  latitude?: number;
  longitude?: number;
  featured?: boolean;
  status?: 'PENDING' | 'APPROVED' | 'REJECTED' | 'SUSPENDED';
  categoryId?: string;
  description?: string;
  plan?: boolean;
}) {
  const owner = await seedUser({ email: input.email, roles: ['SHOP_OWNER'] });
  const shop = await prisma.shop.create({
    data: {
      ownerId: owner.id,
      name: input.name ?? `Shop ${input.slug}`,
      slug: input.slug,
      description: input.description ?? null,
      status: input.status ?? 'APPROVED',
      city: input.city ?? 'Pune',
      latitude: input.latitude ?? 18.5204,
      longitude: input.longitude ?? 73.8567,
      isFeatured: input.featured ?? false,
      ...(input.categoryId ? { categories: { create: [{ categoryId: input.categoryId }] } } : {}),
    },
  });
  // Public shops need an active plan under the current rules.
  if (shop.status === 'APPROVED' && input.plan !== false) await seedActiveSubscription(shop.id);
  return { owner, shop };
}

async function seedProduct(shopId: string, name: string, overrides: Record<string, unknown> = {}) {
  return prisma.product.create({
    data: {
      shopId,
      name,
      slug: name.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
      price: 100,
      stockQuantity: 5,
      isActive: true,
      ...overrides,
    },
  });
}

describe('marketplace discovery', () => {
  it('hides an approved shop until it has an active plan', async () => {
    await seedApprovedShop({ email: 'noplan@example.com', slug: 'noplan-shop', plan: false });

    const listing = await request(app).get('/api/v1/marketplace/shops');
    expect(listing.body.data.map((shop: { slug: string }) => shop.slug)).not.toContain('noplan-shop');
    expect((await request(app).get('/api/v1/marketplace/shops/noplan-shop')).status).toBe(404);
    expect((await request(app).get('/store/noplan-shop')).status).toBe(404);
  });

  it('lists only approved shops and never pending, rejected or suspended shops', async () => {
    await seedApprovedShop({ email: 'approved@example.com', slug: 'approved-shop' });
    await seedApprovedShop({ email: 'pending@example.com', slug: 'pending-shop', status: 'PENDING' });
    await seedApprovedShop({ email: 'rejected@example.com', slug: 'rejected-shop', status: 'REJECTED' });
    await seedApprovedShop({ email: 'suspended@example.com', slug: 'suspended-shop', status: 'SUSPENDED' });

    const response = await request(app).get('/api/v1/marketplace/shops');
    expect(response.status).toBe(200);
    expect(response.body.data.map((shop: { slug: string }) => shop.slug)).toEqual(['approved-shop']);
    expect(response.body.meta.total).toBe(1);
  });

  it('excludes soft-deleted shops', async () => {
    const { shop } = await seedApprovedShop({ email: 'deleted@example.com', slug: 'deleted-shop' });
    await prisma.shop.update({ where: { id: shop.id }, data: { deletedAt: new Date() } });

    const response = await request(app).get('/api/v1/marketplace/shops');
    expect(response.body.data).toHaveLength(0);
  });

  it('filters by category, city and search text', async () => {
    const fashion = await seedMarketplaceCategory('fashion');
    const grocery = await seedMarketplaceCategory('grocery');
    await seedApprovedShop({
      email: 'pune.fashion@example.com',
      slug: 'pune-fashion',
      name: 'Threads Pune',
      city: 'Pune',
      categoryId: fashion.id,
    });
    await seedApprovedShop({
      email: 'mumbai.grocery@example.com',
      slug: 'mumbai-grocery',
      name: 'Fresh Basket',
      city: 'Mumbai',
      categoryId: grocery.id,
    });

    const byCategory = await request(app).get('/api/v1/marketplace/shops?category=fashion');
    expect(byCategory.body.data.map((shop: { slug: string }) => shop.slug)).toEqual(['pune-fashion']);

    const byCity = await request(app).get('/api/v1/marketplace/shops?city=mumbai');
    expect(byCity.body.data.map((shop: { slug: string }) => shop.slug)).toEqual(['mumbai-grocery']);

    const bySearch = await request(app).get('/api/v1/marketplace/shops?q=threads');
    expect(bySearch.body.data.map((shop: { slug: string }) => shop.slug)).toEqual(['pune-fashion']);
  });

  it('finds shops within a radius and returns distances in order', async () => {
    await seedApprovedShop({
      email: 'near@example.com',
      slug: 'near-shop',
      latitude: 18.521,
      longitude: 73.857,
    });
    await seedApprovedShop({
      email: 'mid@example.com',
      slug: 'mid-shop',
      latitude: 18.6,
      longitude: 73.9,
    });
    await seedApprovedShop({
      email: 'far@example.com',
      slug: 'far-shop',
      latitude: 19.076,
      longitude: 72.8777,
    });

    const response = await request(app).get(
      '/api/v1/marketplace/shops?lat=18.5204&lng=73.8567&radiusKm=15&sort=recommended',
    );
    expect(response.status).toBe(200);
    expect(response.body.data.map((shop: { slug: string }) => shop.slug)).toEqual(['near-shop', 'mid-shop']);
    expect(response.body.data[0].distanceKm).toBeLessThan(response.body.data[1].distanceKm);
    // PostGIS is optional in local development; the fallback is real Haversine.
    expect(['postgis', 'coordinates']).toContain(response.body.meta.mode);
  });

  it('rejects a half-specified coordinate pair', async () => {
    const response = await request(app).get('/api/v1/marketplace/shops?lat=18.52');
    expect(response.status).toBe(422);
  });

  it('reports cities with approved shops only', async () => {
    await seedApprovedShop({ email: 'city.a@example.com', slug: 'city-a', city: 'Pune' });
    await seedApprovedShop({ email: 'city.b@example.com', slug: 'city-b', city: 'Pune' });
    await seedApprovedShop({ email: 'city.c@example.com', slug: 'city-c', city: 'Nashik', status: 'PENDING' });

    const response = await request(app).get('/api/v1/marketplace/cities');
    expect(response.status).toBe(200);
    expect(response.body.data).toEqual([{ city: 'Pune', shopCount: 2 }]);
  });
});

describe('public storefront', () => {
  it('returns 404 for shops that are not approved', async () => {
    await seedApprovedShop({ email: 'hidden@example.com', slug: 'hidden-shop', status: 'PENDING' });

    const pending = await request(app).get('/api/v1/marketplace/shops/hidden-shop');
    const missing = await request(app).get('/api/v1/marketplace/shops/no-such-shop');

    expect(pending.status).toBe(404);
    expect(missing.status).toBe(404);
  });

  it('serves only active, non-deleted products of that shop', async () => {
    const a = await seedApprovedShop({ email: 'store.a@example.com', slug: 'store-a' });
    const b = await seedApprovedShop({ email: 'store.b@example.com', slug: 'store-b' });

    await seedProduct(a.shop.id, 'Live Shirt');
    await seedProduct(a.shop.id, 'Hidden Shirt', { isActive: false });
    await seedProduct(a.shop.id, 'Deleted Shirt', { deletedAt: new Date(), isActive: false });
    await seedProduct(b.shop.id, 'Other Shop Shirt');

    const response = await request(app).get('/api/v1/marketplace/shops/store-a');
    expect(response.status).toBe(200);
    expect(response.body.data.shop.slug).toBe('store-a');
    expect(response.body.data.products.map((product: { name: string }) => product.name)).toEqual(['Live Shirt']);
    expect(response.body.data.pagination.total).toBe(1);
  });

  it('serves one public product for an approved shop only', async () => {
    const a = await seedApprovedShop({ email: 'product.a@example.com', slug: 'product-shop-a' });
    const b = await seedApprovedShop({ email: 'product.b@example.com', slug: 'product-shop-b', status: 'PENDING' });
    const live = await seedProduct(a.shop.id, 'Live Shirt', { description: 'Cotton shirt' });
    await seedProduct(a.shop.id, 'Hidden Shirt', { slug: 'hidden-shirt', isActive: false });
    await seedProduct(b.shop.id, 'Pending Shirt', { slug: 'pending-shirt' });

    const response = await request(app).get('/api/v1/marketplace/shops/product-shop-a/products/live-shirt');
    expect(response.status).toBe(200);
    expect(response.body.data.product.id).toBe(live.id);
    expect(response.body.data.product.name).toBe('Live Shirt');
    expect(response.body.data.product.price).toBe(100);
    expect(response.body.data.shop.slug).toBe('product-shop-a');
    expect(response.body.data.theme.accent).toBe('teal');

    const inactive = await request(app).get('/api/v1/marketplace/shops/product-shop-a/products/hidden-shirt');
    const pending = await request(app).get('/api/v1/marketplace/shops/product-shop-b/products/pending-shirt');
    const wrongShop = await request(app).get('/api/v1/marketplace/shops/product-shop-a/products/pending-shirt');
    expect(inactive.status).toBe(404);
    expect(pending.status).toBe(404);
    expect(wrongShop.status).toBe(404);
  });

  it('keeps same-slug product categories inside one shop', async () => {
    const a = await seedApprovedShop({ email: 'cat.store.a@example.com', slug: 'cat-store-a' });
    const b = await seedApprovedShop({ email: 'cat.store.b@example.com', slug: 'cat-store-b' });

    const categoryA = await prisma.productCategory.create({
      data: { shopId: a.shop.id, name: 'Summer', slug: 'summer' },
    });
    const categoryB = await prisma.productCategory.create({
      data: { shopId: b.shop.id, name: 'Summer', slug: 'summer' },
    });

    await seedProduct(a.shop.id, 'Cotton Top', { categoryId: categoryA.id });
    await seedProduct(b.shop.id, 'Other Top', { categoryId: categoryB.id });

    const response = await request(app).get('/api/v1/marketplace/shops/cat-store-a?category=summer');
    expect(response.status).toBe(200);
    expect(response.body.data.products).toHaveLength(1);
    expect(response.body.data.products[0].name).toBe('Cotton Top');
    expect(response.body.data.categories).toEqual([
      { id: categoryA.id, name: 'Summer', slug: 'summer', productCount: 1 },
    ]);
  });

  it('uses the default theme until the owner publishes one', async () => {
    const owner = await seedUser({ email: 'theme.owner@example.com', roles: ['SHOP_OWNER'] });
    const shop = await seedShop(owner.id, 'theme-shop', {}, { plan: true });
    const session = await loginAs(app, owner.email);

    const before = await request(app).get('/api/v1/marketplace/shops/theme-shop');
    expect(before.body.data.themePublished).toBe(false);
    expect(before.body.data.theme.accent).toBe('teal');

    await request(app)
      .put('/api/v1/owner/storefront')
      .set('Authorization', `Bearer ${session.accessToken}`)
      .send({ accent: 'rose', layout: 'showcase', hero: { heading: 'New season' } })
      .expect(200);

    const draft = await request(app).get('/api/v1/marketplace/shops/theme-shop');
    expect(draft.body.data.themePublished).toBe(false);
    expect(draft.body.data.theme.accent).toBe('teal');

    await request(app)
      .post('/api/v1/owner/storefront/publish')
      .set('Authorization', `Bearer ${session.accessToken}`)
      .expect(200);

    const live = await request(app).get('/api/v1/marketplace/shops/theme-shop');
    expect(live.body.data.themePublished).toBe(true);
    expect(live.body.data.theme.accent).toBe('rose');
    expect(live.body.data.theme.layout).toBe('showcase');
    expect(live.body.data.theme.hero.heading).toBe('New season');
  });
});
