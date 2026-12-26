import request from 'supertest';
import { app } from '../src/app';
import { prisma } from '../src/lib/prisma';
import { loginAs, seedShop, seedUser } from './helpers';

async function ownerWithShop(email: string, slug: string) {
  const user = await seedUser({ email, roles: ['SHOP_OWNER'] });
  const shop = await seedShop(user.id, slug, {}, { plan: true });
  return { user, shop, session: await loginAs(app, email) };
}

describe('storefront tenant isolation', () => {
  it('returns the theme of the signed-in owner only', async () => {
    const a = await ownerWithShop('storefront.a@example.com', 'storefront-a');
    const b = await ownerWithShop('storefront.b@example.com', 'storefront-b');

    await request(app)
      .put('/api/v1/owner/storefront')
      .set('Authorization', `Bearer ${a.session.accessToken}`)
      .send({ accent: 'indigo', announcement: 'Only for shop A' })
      .expect(200);

    const own = await request(app)
      .get('/api/v1/owner/storefront')
      .set('Authorization', `Bearer ${a.session.accessToken}`);
    const other = await request(app)
      .get('/api/v1/owner/storefront')
      .set('Authorization', `Bearer ${b.session.accessToken}`);

    expect(own.status).toBe(200);
    expect(own.body.data.shop.id).toBe(a.shop.id);
    expect(own.body.data.theme.accent).toBe('indigo');
    expect(own.body.data.theme.announcement).toBe('Only for shop A');

    expect(other.status).toBe(200);
    expect(other.body.data.shop.id).toBe(b.shop.id);
    expect(other.body.data.theme.accent).toBe('teal');
    expect(other.body.data.theme.announcement).toBeNull();
    expect(other.body.data.hasUnpublishedChanges).toBe(false);
  });

  it('saves the draft and publishes the revision for the owner’s shop only', async () => {
    const a = await ownerWithShop('publish.a@example.com', 'publish-a');
    const b = await ownerWithShop('publish.b@example.com', 'publish-b');

    await request(app)
      .put('/api/v1/owner/storefront')
      .set('Authorization', `Bearer ${a.session.accessToken}`)
      .send({ accent: 'emerald', hero: { heading: 'Shop A live' } })
      .expect(200);

    const published = await request(app)
      .post('/api/v1/owner/storefront/publish')
      .set('Authorization', `Bearer ${a.session.accessToken}`);
    expect(published.status).toBe(200);
    expect(published.body.data.revision).toBe(1);
    expect(published.body.data.isPublished).toBe(true);
    expect(published.body.data.hasUnpublishedChanges).toBe(false);

    const revisionsA = await prisma.shopThemeRevision.findMany({ where: { shopId: a.shop.id } });
    const revisionsB = await prisma.shopThemeRevision.findMany({ where: { shopId: b.shop.id } });
    expect(revisionsA).toHaveLength(1);
    expect(revisionsB).toHaveLength(0);

    const themeB = await prisma.shopTheme.findUnique({ where: { shopId: b.shop.id } });
    expect(themeB).toBeNull();

    const storefrontB = await request(app).get('/api/v1/marketplace/shops/publish-b');
    expect(storefrontB.body.data.themePublished).toBe(false);
    expect(storefrontB.body.data.theme.accent).toBe('teal');
  });

  it('numbers revisions per shop and keeps earlier revisions intact', async () => {
    const a = await ownerWithShop('revision.a@example.com', 'revision-a');
    const b = await ownerWithShop('revision.b@example.com', 'revision-b');

    for (const [owner, accent] of [
      [a, 'rose'],
      [a, 'amber'],
      [b, 'slate'],
    ] as const) {
      await request(app)
        .put('/api/v1/owner/storefront')
        .set('Authorization', `Bearer ${owner.session.accessToken}`)
        .send({ accent })
        .expect(200);
      await request(app)
        .post('/api/v1/owner/storefront/publish')
        .set('Authorization', `Bearer ${owner.session.accessToken}`)
        .expect(200);
    }

    const revisionsA = await prisma.shopThemeRevision.findMany({
      where: { shopId: a.shop.id },
      orderBy: { revision: 'asc' },
    });
    const revisionsB = await prisma.shopThemeRevision.findMany({ where: { shopId: b.shop.id } });

    expect(revisionsA.map((revision) => revision.revision)).toEqual([1, 2]);
    expect(revisionsA[0]?.config).toMatchObject({ accent: 'rose' });
    expect(revisionsA[1]?.config).toMatchObject({ accent: 'amber' });
    expect(revisionsB.map((revision) => revision.revision)).toEqual([1]);

    const liveA = await request(app).get('/api/v1/marketplace/shops/revision-a');
    const liveB = await request(app).get('/api/v1/marketplace/shops/revision-b');
    expect(liveA.body.data.theme.accent).toBe('amber');
    expect(liveB.body.data.theme.accent).toBe('slate');
  });

  it('ignores a shopId injected in the body', async () => {
    const a = await ownerWithShop('inject.a@example.com', 'inject-a');
    const b = await ownerWithShop('inject.b@example.com', 'inject-b');

    const response = await request(app)
      .put('/api/v1/owner/storefront')
      .set('Authorization', `Bearer ${a.session.accessToken}`)
      .send({ accent: 'rose', shopId: b.shop.id, id: b.shop.id });

    expect(response.status).toBe(200);
    expect(response.body.data.shop.id).toBe(a.shop.id);

    const themeA = await prisma.shopTheme.findUnique({ where: { shopId: a.shop.id } });
    const themeB = await prisma.shopTheme.findUnique({ where: { shopId: b.shop.id } });
    expect(themeA?.config).toMatchObject({ accent: 'rose' });
    expect(themeB).toBeNull();
  });

  it('blocks staff and customers from the owner storefront routes', async () => {
    const owner = await seedUser({ email: 'staff.owner@example.com', roles: ['SHOP_OWNER'] });
    const shop = await seedShop(owner.id, 'staffed-storefront');
    const staff = await seedUser({ email: 'storefront.staff@example.com', roles: ['STAFF'] });
    await prisma.staff.create({ data: { shopId: shop.id, userId: staff.id, role: 'MANAGER' } });
    const customer = await seedUser({ email: 'storefront.customer@example.com' });

    const staffSession = await loginAs(app, staff.email);
    const customerSession = await loginAs(app, customer.email);

    for (const session of [staffSession, customerSession]) {
      const read = await request(app)
        .get('/api/v1/owner/storefront')
        .set('Authorization', `Bearer ${session.accessToken}`);
      const save = await request(app)
        .put('/api/v1/owner/storefront')
        .set('Authorization', `Bearer ${session.accessToken}`)
        .send({ accent: 'rose' });
      const publish = await request(app)
        .post('/api/v1/owner/storefront/publish')
        .set('Authorization', `Bearer ${session.accessToken}`);

      expect(read.status).toBe(403);
      expect(save.status).toBe(403);
      expect(publish.status).toBe(403);
    }

    expect(await prisma.shopTheme.count()).toBe(0);
  });

  it('requires authentication for the owner storefront routes', async () => {
    const response = await request(app).get('/api/v1/owner/storefront');
    expect(response.status).toBe(401);
  });

  it('keeps an unapproved shop storefront private even after publishing', async () => {
    const owner = await seedUser({ email: 'pending.studio@example.com', roles: ['SHOP_OWNER'] });
    await seedShop(owner.id, 'pending-studio', { status: 'PENDING' });
    const session = await loginAs(app, owner.email);

    await request(app)
      .put('/api/v1/owner/storefront')
      .set('Authorization', `Bearer ${session.accessToken}`)
      .send({ accent: 'amber' })
      .expect(200);
    await request(app)
      .post('/api/v1/owner/storefront/publish')
      .set('Authorization', `Bearer ${session.accessToken}`)
      .expect(200);

    const publicStorefront = await request(app).get('/api/v1/marketplace/shops/pending-studio');
    expect(publicStorefront.status).toBe(404);
  });
});
