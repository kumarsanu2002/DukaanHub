import request from 'supertest';
import { app } from '../src/app';
import { prisma } from '../src/lib/prisma';
import { PASSWORD, loginAs, seedUser } from './helpers';

describe('POST /api/v1/auth/register', () => {
  const payload = {
    fullName: 'New Customer',
    email: 'new.customer@example.com',
    phone: '+919800000001',
    password: 'Secret123',
    accountType: 'CUSTOMER',
  };

  it('creates a customer account and returns a working access token', async () => {
    const response = await request(app).post('/api/v1/auth/register').send(payload);

    expect(response.status).toBe(201);
    expect(response.body.success).toBe(true);
    expect(response.body.data.user.email).toBe(payload.email);
    expect(response.body.data.user.roles).toEqual(['CUSTOMER']);
    expect(response.body.data.user).not.toHaveProperty('passwordHash');
    expect(response.headers['set-cookie']?.[0]).toMatch(/dh_refresh=/);

    const me = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${response.body.data.accessToken}`);
    expect(me.status).toBe(200);
    expect(me.body.data.email).toBe(payload.email);
  });

  it('gives shop owners both the customer and shop-owner roles', async () => {
    const response = await request(app)
      .post('/api/v1/auth/register')
      .send({ ...payload, email: 'shop@example.com', phone: undefined, accountType: 'SHOP_OWNER' });

    expect(response.status).toBe(201);
    expect(response.body.data.user.roles.sort()).toEqual(['CUSTOMER', 'SHOP_OWNER']);
  });

  it('rejects a duplicate email', async () => {
    await request(app).post('/api/v1/auth/register').send(payload);
    const second = await request(app)
      .post('/api/v1/auth/register')
      .send({ ...payload, phone: '+919800000002' });

    expect(second.status).toBe(409);
    expect(second.body.error.code).toBe('CONFLICT');
  });

  it('rejects a weak password with field details', async () => {
    const response = await request(app)
      .post('/api/v1/auth/register')
      .send({ ...payload, email: 'weak@example.com', password: 'short' });

    expect(response.status).toBe(422);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
    expect(response.body.error.details.password.length).toBeGreaterThan(0);
  });

  it('stores only a password hash', async () => {
    await request(app).post('/api/v1/auth/register').send(payload);
    const user = await prisma.user.findUniqueOrThrow({ where: { email: payload.email } });
    expect(user.passwordHash).not.toBe(payload.password);
    expect(user.passwordHash.startsWith('$2')).toBe(true);
  });
});

describe('POST /api/v1/auth/login', () => {
  it('signs in with valid credentials', async () => {
    await seedUser({ email: 'login@example.com' });
    const response = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'login@example.com', password: PASSWORD });

    expect(response.status).toBe(200);
    expect(response.body.data.accessToken).toEqual(expect.any(String));
    expect(response.headers['set-cookie']?.[0]).toMatch(/HttpOnly/i);
  });

  it('uses the same error for a wrong password and an unknown email', async () => {
    await seedUser({ email: 'login@example.com' });
    const wrongPassword = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'login@example.com', password: 'WrongPass123' });
    const unknownEmail = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'nobody@example.com', password: PASSWORD });

    expect(wrongPassword.status).toBe(401);
    expect(unknownEmail.status).toBe(401);
    expect(wrongPassword.body.error.message).toBe(unknownEmail.body.error.message);
  });

  it('rejects a suspended account', async () => {
    await seedUser({ email: 'suspended@example.com', isActive: false });
    const response = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'suspended@example.com', password: PASSWORD });
    expect(response.status).toBe(401);
  });

  it('blocks protected routes without a token', async () => {
    const response = await request(app).get('/api/v1/auth/me');
    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('UNAUTHORIZED');
  });
});

describe('refresh token rotation', () => {
  it('rotates the refresh token and rejects reuse', async () => {
    await seedUser({ email: 'rotate@example.com' });
    const login = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'rotate@example.com', password: PASSWORD });
    const firstCookie = (login.headers['set-cookie'] as unknown as string[])[0] ?? '';

    const refreshed = await request(app).post('/api/v1/auth/refresh').set('Cookie', firstCookie);
    expect(refreshed.status).toBe(200);
    expect(refreshed.body.data.accessToken).toEqual(expect.any(String));

    // Reusing the old (revoked) token must fail and revoke the family.
    const reused = await request(app).post('/api/v1/auth/refresh').set('Cookie', firstCookie);
    expect(reused.status).toBe(401);

    const newCookie = (refreshed.headers['set-cookie'] as unknown as string[])[0] ?? '';
    const afterFamilyRevoke = await request(app).post('/api/v1/auth/refresh').set('Cookie', newCookie);
    expect(afterFamilyRevoke.status).toBe(401);
  });

  it('revokes the refresh token on logout', async () => {
    await seedUser({ email: 'logout@example.com' });
    const login = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'logout@example.com', password: PASSWORD });
    const cookie = (login.headers['set-cookie'] as unknown as string[])[0] ?? '';

    await request(app).post('/api/v1/auth/logout').set('Cookie', cookie).expect(204);
    const afterLogout = await request(app).post('/api/v1/auth/refresh').set('Cookie', cookie);
    expect(afterLogout.status).toBe(401);
  });

  it('returns the signed-in user profile with shops', async () => {
    await seedUser({ email: 'profile@example.com' });
    const session = await loginAs(app, 'profile@example.com');
    const me = await request(app).get('/api/v1/auth/me').set('Authorization', `Bearer ${session.accessToken}`);
    expect(me.status).toBe(200);
    expect(me.body.data.roles).toEqual(['CUSTOMER']);
    expect(me.body.data.shops).toEqual([]);
  });
});
