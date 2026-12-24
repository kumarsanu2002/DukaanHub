import request from 'supertest';
import { app } from '../src/app';
import { prisma } from '../src/lib/prisma';
import { seedActiveSubscription, seedShop, seedUser } from './helpers';

describe('storefront SEO pages, sitemap and robots', () => {
  it('renders a crawlable storefront page with meta, share tags and JSON-LD', async () => {
    const owner = await seedUser({ email: 'seo.owner@example.com', roles: ['SHOP_OWNER'] });
    const shop = await prisma.shop.create({
      data: {
        ownerId: owner.id,
        name: 'Chai & Snacks <Corner>',
        slug: 'chai-corner',
        status: 'APPROVED',
        description: 'Fresh chai & <snacks> "best" in town',
        city: 'Pune',
        state: 'Maharashtra',
        addressLine1: '12 Market Road',
        postalCode: '411001',
        phone: '9876543210',
        logoUrl: '/uploads/logo.png',
        bannerUrl: 'https://cdn.example.com/banner.jpg',
        openingHours: { monday: { open: '09:00', close: '21:00' }, sunday: null },
        latitude: 18.5204,
        longitude: 73.8567,
        ratingAvg: 4.5,
        ratingCount: 12,
        products: {
          create: {
            name: 'Masala Chai',
            slug: 'masala-chai',
            price: 40,
            stockQuantity: 20,
            trackInventory: true,
            isActive: true,
          },
        },
      },
    });
    await seedActiveSubscription(shop.id);

    const response = await request(app).get('/store/chai-corner');
    expect(response.status).toBe(200);
    expect(response.headers['content-type']).toMatch(/text\/html/);
    expect(response.headers['x-robots-tag']).toBe('index, follow');
    expect(response.headers['content-security-policy']).toContain("script-src 'none'");

    const html = response.text;
    expect(html).toContain('<title>Chai &amp; Snacks &lt;Corner&gt; in Pune | DukaanHub</title>');
    expect(html).toContain('<link rel="canonical" href="http://localhost:3001/store/chai-corner" />');
    expect(html).toContain('<meta name="description" content="Fresh chai &amp; &lt;snacks&gt; &quot;best&quot; in town" />');
    expect(html).toContain('<meta property="og:title"');
    expect(html).toContain('<meta property="og:description"');
    expect(html).toContain('<meta property="og:url" content="http://localhost:3001/store/chai-corner" />');
    expect(html).toContain('<meta property="og:image" content="https://cdn.example.com/banner.jpg" />');
    expect(html).toContain('<meta name="twitter:card" content="summary_large_image" />');
    expect(html).toContain('Masala Chai');
    expect(html).toContain('₹40.00');
    expect(html).not.toContain('<snacks>');

    const jsonLdMatch = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
    expect(jsonLdMatch).toBeTruthy();
    const jsonLd = JSON.parse(jsonLdMatch![1]!) as Record<string, unknown>;
    expect(jsonLd['@type']).toBe('Store');
    expect(jsonLd.name).toBe('Chai & Snacks <Corner>');
    expect(jsonLd.url).toBe('http://localhost:3001/store/chai-corner');
    expect(jsonLd.telephone).toBe('9876543210');
    expect((jsonLd.address as Record<string, unknown>).addressLocality).toBe('Pune');
    expect(jsonLd.makesOffer).toEqual(
      expect.arrayContaining([expect.objectContaining({ price: '40.00', priceCurrency: 'INR' })]),
    );
    const offers = jsonLd.makesOffer as Array<{ itemOffered: { name: string } }>;
    expect(offers[0]?.itemOffered.name).toBe('Masala Chai');

    const dbShop = await prisma.shop.findUniqueOrThrow({ where: { id: shop.id } });
    expect(dbShop.slug).toBe('chai-corner');
  });

  it('renders an approved clinic page as MedicalClinic', async () => {
    const owner = await seedUser({ email: 'seo.clinic@example.com', roles: ['SHOP_OWNER'] });
    const clinicShop = await prisma.shop.create({
      data: {
        ownerId: owner.id,
        kind: 'CLINIC',
        name: 'Sunrise Clinic',
        slug: 'sunrise-seo',
        status: 'APPROVED',
        city: 'Pune',
        description: 'Family clinic',
        clinicProfile: {
          create: {
            doctorName: 'Dr. Meera Joshi',
            specialty: 'General Physician',
            qualification: 'MBBS',
            consultationFee: 500,
          },
        },
      },
    });
    await seedActiveSubscription(clinicShop.id);

    const response = await request(app).get('/store/sunrise-seo');
    expect(response.status).toBe(200);
    expect(response.text).toContain('<link rel="canonical" href="http://localhost:3001/store/sunrise-seo" />');
    expect(response.text).toContain('Book an appointment at Sunrise Clinic');
    const jsonLd = JSON.parse(
      response.text.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)![1]!,
    ) as Record<string, unknown>;
    expect(jsonLd['@type']).toBe('MedicalClinic');
    expect(jsonLd.medicalSpecialty).toBe('General Physician');
  });

  it('renders a crawlable product page with share tags and Product JSON-LD', async () => {
    const owner = await seedUser({ email: 'seo.product@example.com', roles: ['SHOP_OWNER'] });
    const productShop = await prisma.shop.create({
      data: {
        ownerId: owner.id,
        name: 'Chai & Snacks <Corner>',
        slug: 'chai-products',
        status: 'APPROVED',
        city: 'Pune',
        products: {
          create: {
            name: 'Masala <Chai>',
            slug: 'masala-chai',
            description: 'Hot tea & spices',
            price: 40,
            compareAtPrice: 50,
            stockQuantity: 20,
            trackInventory: true,
            isActive: true,
            images: { create: [{ url: '/uploads/chai.png', sortOrder: 0 }] },
          },
        },
      },
    });
    await seedActiveSubscription(productShop.id);

    const response = await request(app).get('/store/chai-products/product/masala-chai');
    expect(response.status).toBe(200);
    expect(response.headers['x-robots-tag']).toBe('index, follow');
    expect(response.headers['content-security-policy']).toContain("script-src 'none'");

    const html = response.text;
    expect(html).toContain('<title>Masala &lt;Chai&gt; at Chai &amp; Snacks &lt;Corner&gt; in Pune | DukaanHub</title>');
    expect(html).toContain(
      '<link rel="canonical" href="http://localhost:3001/store/chai-products/product/masala-chai" />',
    );
    expect(html).toContain('<meta property="og:type" content="product" />');
    expect(html).toContain('<meta property="og:image" content="http://localhost:3001/uploads/chai.png" />');
    expect(html).toContain('<meta property="product:price:amount" content="40.00" />');
    expect(html).toContain('<meta name="twitter:card" content="summary_large_image" />');
    expect(html).toContain('₹40.00');
    expect(html).not.toContain('<Chai>');

    const jsonLd = JSON.parse(
      html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)![1]!,
    ) as Record<string, unknown>;
    expect(jsonLd['@type']).toBe('Product');
    expect(jsonLd.name).toBe('Masala <Chai>');
    const offers = jsonLd.offers as Record<string, unknown>;
    expect(offers.price).toBe('40.00');
    expect(offers.availability).toBe('https://schema.org/InStock');

    const sitemap = await request(app).get('/sitemap.xml');
    expect(sitemap.text).toContain('<loc>http://localhost:3001/store/chai-products/product/masala-chai</loc>');
  });

  it('returns 404 with noindex for inactive products or unapproved shops', async () => {
    const owner = await seedUser({ email: 'seo.product.hidden@example.com', roles: ['SHOP_OWNER'] });
    const shop = await seedShop(owner.id, 'hidden-product-shop', { status: 'APPROVED' }, { plan: true });
    await prisma.product.create({
      data: { shopId: shop.id, name: 'Inactive', slug: 'inactive-item', price: 10, isActive: false },
    });
    const pendingOwner = await seedUser({ email: 'seo.product.pending@example.com', roles: ['SHOP_OWNER'] });
    const pending = await seedShop(pendingOwner.id, 'pending-product-shop', { status: 'PENDING' });
    await prisma.product.create({
      data: { shopId: pending.id, name: 'Pending', slug: 'pending-item', price: 10, isActive: true },
    });

    for (const path of [
      '/store/hidden-product-shop/product/inactive-item',
      '/store/hidden-product-shop/product/no-such-item',
      '/store/pending-product-shop/product/pending-item',
    ]) {
      const response = await request(app).get(path);
      expect(response.status).toBe(404);
      expect(response.headers['x-robots-tag']).toBe('noindex');
      expect(response.text).toContain('Product not found');
    }
  });

  it('returns 404 with noindex for unknown or unapproved shops', async () => {
    const owner = await seedUser({ email: 'seo.hidden@example.com', roles: ['SHOP_OWNER'] });
    await seedShop(owner.id, 'pending-seo', { status: 'PENDING', name: 'Pending Shop' });

    for (const path of ['/store/pending-seo', '/store/does-not-exist']) {
      const response = await request(app).get(path);
      expect(response.status).toBe(404);
      expect(response.headers['x-robots-tag']).toBe('noindex');
      expect(response.headers['content-type']).toMatch(/text\/html/);
      expect(response.text).toContain('Shop not found');
      expect(response.text).toContain('<meta name="robots" content="noindex" />');
    }
  });

  it('lists only approved storefronts in sitemap.xml and points robots.txt to it', async () => {
    const owner = await seedUser({ email: 'seo.list@example.com', roles: ['SHOP_OWNER'] });
    await seedShop(owner.id, 'seo-open-shop', { status: 'APPROVED' }, { plan: true });
    await seedShop(owner.id, 'seo-closed-shop', { status: 'SUSPENDED' });
    await seedShop(owner.id, 'seo-pending-shop', { status: 'REJECTED' });

    const sitemap = await request(app).get('/sitemap.xml');
    expect(sitemap.status).toBe(200);
    expect(sitemap.headers['content-type']).toMatch(/application\/xml/);
    expect(sitemap.text).toContain('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">');
    expect(sitemap.text).toContain('<loc>http://localhost:3001/</loc>');
    expect(sitemap.text).toContain('<loc>http://localhost:3001/marketplace</loc>');
    expect(sitemap.text).toContain('<loc>http://localhost:3001/clinics</loc>');
    expect(sitemap.text).toContain('<loc>http://localhost:3001/store/seo-open-shop</loc>');
    expect(sitemap.text).not.toContain('seo-closed-shop');
    expect(sitemap.text).not.toContain('seo-pending-shop');

    const robots = await request(app).get('/robots.txt');
    expect(robots.status).toBe(200);
    expect(robots.headers['content-type']).toMatch(/text\/plain/);
    expect(robots.text).toContain('User-agent: *');
    expect(robots.text).toContain('Disallow: /dashboard');
    expect(robots.text).toContain('Disallow: /api/');
    expect(robots.text).toContain('Sitemap: http://localhost:3001/sitemap.xml');
  });
});
