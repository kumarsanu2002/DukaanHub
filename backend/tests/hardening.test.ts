import request from 'supertest';
import { app } from '../src/app';
import { productionConfigIssues } from '../src/config/envRules';

describe('security headers', () => {
  it('sends the standard hardening headers and hides the server name', async () => {
    const health = await request(app).get('/health');
    expect(health.status).toBe(200);
    expect(health.headers['x-content-type-options']).toBe('nosniff');
    expect(health.headers['x-frame-options']).toBe('SAMEORIGIN');
    expect(health.headers['referrer-policy']).toBe('no-referrer');
    expect(health.headers['content-security-policy']).toContain("default-src 'self'");
    expect(health.headers['content-security-policy']).toContain("frame-ancestors 'self'");
    expect(health.headers['cross-origin-resource-policy']).toBe('cross-origin');
    expect(health.headers['x-powered-by']).toBeUndefined();
    expect(health.headers['x-dns-prefetch-control']).toBe('off');
  });

  it('keeps the same headers on error responses', async () => {
    const missing = await request(app).get('/api/v1/does-not-exist');
    expect(missing.status).toBe(404);
    expect(missing.headers['x-content-type-options']).toBe('nosniff');
    expect(missing.headers['content-security-policy']).toContain("default-src 'self'");
    expect(missing.headers['x-powered-by']).toBeUndefined();
    expect(missing.body).toEqual({
      success: false,
      error: { code: 'NOT_FOUND', message: expect.stringContaining('does not exist') },
    });
    expect(JSON.stringify(missing.body)).not.toContain('stack');
  });
});

describe('request body limits', () => {
  it('rejects a JSON body over 1 MB with 413', async () => {
    const large = JSON.stringify({ email: 'big@example.com', password: 'x'.repeat(1_200_000) });
    const response = await request(app).post('/api/v1/auth/login').set('Content-Type', 'application/json').send(large);
    expect(response.status).toBe(413);
    expect(response.body).toEqual({
      success: false,
      error: { code: 'PAYLOAD_TOO_LARGE', message: 'The request body is larger than 1 MB' },
    });
  });

  it('rejects broken JSON with 400 and a stable code', async () => {
    const response = await request(app).post('/api/v1/auth/login').set('Content-Type', 'application/json').send('{"email":');
    expect(response.status).toBe(400);
    expect(response.body).toEqual({
      success: false,
      error: { code: 'BAD_JSON', message: 'The request body is not valid JSON' },
    });
  });
});

describe('production environment rules', () => {
  const valid = {
    NODE_ENV: 'production',
    COOKIE_SECURE: true,
    CORS_ORIGINS: 'https://dukaanhub.com,https://www.dukaanhub.com',
    JWT_ACCESS_SECRET: 'a9f3c1e7b52d48a6f0c3e8b1d7a4f6c2e9b0d3a5',
    VAPID_PUBLIC_KEY: 'public-key',
    VAPID_PRIVATE_KEY: 'private-key',
  };

  it('does not apply outside production', () => {
    expect(productionConfigIssues({ ...valid, NODE_ENV: 'development', COOKIE_SECURE: false, CORS_ORIGINS: '*' })).toEqual([]);
    expect(productionConfigIssues({ ...valid, NODE_ENV: 'test', JWT_ACCESS_SECRET: 'change-me' })).toEqual([]);
  });

  it('accepts a complete production configuration', () => {
    expect(productionConfigIssues(valid)).toEqual([]);
    expect(productionConfigIssues({ ...valid, CORS_ORIGINS: 'https://dukaanhub.com,http://localhost:8080' })).toEqual([]);
    expect(productionConfigIssues({ ...valid, VAPID_PUBLIC_KEY: '', VAPID_PRIVATE_KEY: '' })).toEqual([]);
  });

  it('rejects insecure cookies, wildcard or plain-http origins and placeholder secrets', () => {
    expect(productionConfigIssues({ ...valid, COOKIE_SECURE: false })).toContain('COOKIE_SECURE must not be false in production');

    const wildcard = productionConfigIssues({ ...valid, CORS_ORIGINS: '*' });
    expect(wildcard).toContain('CORS_ORIGINS must not contain * in production');

    const plainHttp = productionConfigIssues({ ...valid, CORS_ORIGINS: 'http://dukaanhub.com' });
    expect(plainHttp).toContain('CORS_ORIGINS entry http://dukaanhub.com must use https in production');

    const empty = productionConfigIssues({ ...valid, CORS_ORIGINS: '' });
    expect(empty).toContain('CORS_ORIGINS must list the public web origin in production');

    const placeholder = productionConfigIssues({ ...valid, JWT_ACCESS_SECRET: 'please-change-me-super-secret-value-123' });
    expect(placeholder).toContain('JWT_ACCESS_SECRET looks like a placeholder; use a long random value');
  });

  it('requires both VAPID keys or neither', () => {
    expect(productionConfigIssues({ ...valid, VAPID_PRIVATE_KEY: '' })).toContain(
      'Set both VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY, or neither',
    );
    expect(productionConfigIssues({ ...valid, VAPID_PUBLIC_KEY: '', VAPID_PRIVATE_KEY: 'only-private' })).toContain(
      'Set both VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY, or neither',
    );
  });

  it('reports every problem at once so one start shows the full list', () => {
    const issues = productionConfigIssues({
      NODE_ENV: 'production',
      COOKIE_SECURE: false,
      CORS_ORIGINS: 'http://shop.example.com,*',
      JWT_ACCESS_SECRET: 'changeme-changeme-changeme-changeme',
      VAPID_PUBLIC_KEY: 'only-public',
    });
    expect(issues.length).toBeGreaterThanOrEqual(4);
  });
});
