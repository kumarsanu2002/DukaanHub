import request from 'supertest';
import { app } from '../src/app';
import { prisma } from '../src/lib/prisma';
import { PNG_BUFFER, loginAs, seedShop, seedUser } from './helpers';

describe('image uploads', () => {
  it('stores a PNG and serves it back from /uploads', async () => {
    const owner = await seedUser({ email: 'upload.owner@example.com', roles: ['SHOP_OWNER'] });
    await seedShop(owner.id, 'upload-shop');
    const session = await loginAs(app, owner.email);

    const upload = await request(app)
      .post('/api/v1/owner/uploads')
      .set('Authorization', `Bearer ${session.accessToken}`)
      .attach('file', PNG_BUFFER, { filename: 'logo.png', contentType: 'image/png' });

    expect(upload.status).toBe(201);
    expect(upload.body.data.url).toMatch(/^\/uploads\/.+\.png$/);

    const served = await request(app).get(upload.body.data.url);
    expect(served.status).toBe(200);
    expect(served.headers['content-type']).toContain('image/png');
  });

  it('rejects non-image files and spoofed content', async () => {
    const owner = await seedUser({ email: 'upload.bad@example.com', roles: ['SHOP_OWNER'] });
    await seedShop(owner.id, 'upload-bad-shop');
    const session = await loginAs(app, owner.email);

    const textFile = await request(app)
      .post('/api/v1/owner/uploads')
      .set('Authorization', `Bearer ${session.accessToken}`)
      .attach('file', Buffer.from('not an image'), { filename: 'note.txt', contentType: 'text/plain' });

    const spoofed = await request(app)
      .post('/api/v1/owner/uploads')
      .set('Authorization', `Bearer ${session.accessToken}`)
      .attach('file', Buffer.from('GIF89a not really'), { filename: 'fake.png', contentType: 'image/png' });

    expect(textFile.status).toBe(400);
    expect(spoofed.status).toBe(400);
  });

  it('blocks customers and unauthenticated uploads', async () => {
    const customer = await seedUser({ email: 'upload.customer@example.com', roles: ['CUSTOMER'] });
    const session = await loginAs(app, customer.email);

    const asCustomer = await request(app)
      .post('/api/v1/owner/uploads')
      .set('Authorization', `Bearer ${session.accessToken}`)
      .attach('file', PNG_BUFFER, { filename: 'logo.png', contentType: 'image/png' });
    const anonymous = await request(app)
      .post('/api/v1/owner/uploads')
      .attach('file', PNG_BUFFER, { filename: 'logo.png', contentType: 'image/png' });

    expect(asCustomer.status).toBe(403);
    expect(anonymous.status).toBe(401);
  });

  it('adds images to an owned product and blocks another tenant', async () => {
    const ownerA = await seedUser({ email: 'images.a@example.com', roles: ['SHOP_OWNER'] });
    const ownerB = await seedUser({ email: 'images.b@example.com', roles: ['SHOP_OWNER'] });
    const shopA = await seedShop(ownerA.id, 'images-shop-a', {}, { plan: true });
    await seedShop(ownerB.id, 'images-shop-b');

    const sessionA = await loginAs(app, ownerA.email);
    const sessionB = await loginAs(app, ownerB.email);

    const product = await request(app)
      .post('/api/v1/owner/products')
      .set('Authorization', `Bearer ${sessionA.accessToken}`)
      .send({ name: 'Photo Test', price: 100 });
    expect(product.status).toBe(201);

    const ownUpload = await request(app)
      .post(`/api/v1/owner/products/${product.body.data.id}/images`)
      .set('Authorization', `Bearer ${sessionA.accessToken}`)
      .attach('images', PNG_BUFFER, { filename: 'one.png', contentType: 'image/png' })
      .attach('images', PNG_BUFFER, { filename: 'two.png', contentType: 'image/png' });

    const foreignUpload = await request(app)
      .post(`/api/v1/owner/products/${product.body.data.id}/images`)
      .set('Authorization', `Bearer ${sessionB.accessToken}`)
      .attach('images', PNG_BUFFER, { filename: 'three.png', contentType: 'image/png' });

    expect(ownUpload.status).toBe(200);
    expect(ownUpload.body.data.images).toHaveLength(2);
    expect(foreignUpload.status).toBe(404);

    const stored = await prisma.product.findUniqueOrThrow({ where: { id: product.body.data.id } });
    expect(stored.shopId).toBe(shopA.id);
    expect(await prisma.productImage.count({ where: { productId: stored.id } })).toBe(2);
  });

  it('rejects an image over 1 MB', async () => {
    const owner = await seedUser({ email: 'upload.big@example.com', roles: ['SHOP_OWNER'] });
    await seedShop(owner.id, 'upload-big-shop');
    const session = await loginAs(app, owner.email);

    const tooBig = await request(app)
      .post('/api/v1/owner/uploads')
      .set('Authorization', `Bearer ${session.accessToken}`)
      .attach('file', Buffer.concat([PNG_BUFFER, Buffer.alloc(1024 * 1024)]), {
        filename: 'big.png',
        contentType: 'image/png',
      });

    expect(tooBig.status).toBe(413);
    expect(tooBig.body.error.message).toContain('1 MB');
  });

  it('caps a product at three images', async () => {
    const owner = await seedUser({ email: 'images.limit@example.com', roles: ['SHOP_OWNER'] });
    await seedShop(owner.id, 'images-limit-shop', {}, { plan: true });
    const session = await loginAs(app, owner.email);

    const product = await request(app)
      .post('/api/v1/owner/products')
      .set('Authorization', `Bearer ${session.accessToken}`)
      .send({ name: 'Image Limit', price: 100 });
    expect(product.status).toBe(201);
    const productId = product.body.data.id as string;

    const tooManyInOneRequest = await request(app)
      .post(`/api/v1/owner/products/${productId}/images`)
      .set('Authorization', `Bearer ${session.accessToken}`)
      .attach('images', PNG_BUFFER, { filename: 'one.png', contentType: 'image/png' })
      .attach('images', PNG_BUFFER, { filename: 'two.png', contentType: 'image/png' })
      .attach('images', PNG_BUFFER, { filename: 'three.png', contentType: 'image/png' })
      .attach('images', PNG_BUFFER, { filename: 'four.png', contentType: 'image/png' });
    expect(tooManyInOneRequest.status).toBe(400);

    const three = await request(app)
      .post(`/api/v1/owner/products/${productId}/images`)
      .set('Authorization', `Bearer ${session.accessToken}`)
      .attach('images', PNG_BUFFER, { filename: 'one.png', contentType: 'image/png' })
      .attach('images', PNG_BUFFER, { filename: 'two.png', contentType: 'image/png' })
      .attach('images', PNG_BUFFER, { filename: 'three.png', contentType: 'image/png' });
    expect(three.status).toBe(200);
    expect(three.body.data.images).toHaveLength(3);

    const fourth = await request(app)
      .post(`/api/v1/owner/products/${productId}/images`)
      .set('Authorization', `Bearer ${session.accessToken}`)
      .attach('images', PNG_BUFFER, { filename: 'four.png', contentType: 'image/png' });
    expect(fourth.status).toBe(400);

    const createWithFour = await request(app)
      .post('/api/v1/owner/products')
      .set('Authorization', `Bearer ${session.accessToken}`)
      .send({
        name: 'Four Images',
        price: 100,
        imageUrls: ['/uploads/a.png', '/uploads/b.png', '/uploads/c.png', '/uploads/d.png'],
      });
    expect(createWithFour.status).toBe(422);
  });
});
