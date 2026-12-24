import request from 'supertest';
import { app } from '../src/app';
import { buildOpenApiDocument, listApiRoutes } from '../src/docs/openapi';

type Operation = {
  tags: string[];
  summary: string;
  description: string;
  security?: Array<Record<string, unknown>>;
  parameters?: Array<{ name: string; in: string; required: boolean }>;
  responses: Record<string, unknown>;
};

function operationOf(spec: ReturnType<typeof buildOpenApiDocument>, expressPath: string, method: string) {
  const paths = spec.paths as Record<string, Record<string, Operation>>;
  const openApiPath = expressPath.replace(/:([A-Za-z0-9_]+)/g, '{$1}');
  return paths[openApiPath]?.[method];
}

describe('OpenAPI document', () => {
  it('serves the OpenAPI document with info, server, tags and security scheme', async () => {
    const response = await request(app).get('/api/docs/openapi.json');
    expect(response.status).toBe(200);
    expect(response.headers['content-type']).toMatch(/application\/json/);
    expect(response.headers['cache-control']).toBe('no-store');

    expect(response.body.openapi).toMatch(/^3\.0\./);
    expect(response.body.info.title).toBe('DukaanHub API');
    expect(response.body.info.version).toBe('1.0.0');
    expect(response.body.info.description).toMatch(/tenant/i);
    expect(response.body.components.securitySchemes.bearerAuth).toEqual({ type: 'http', scheme: 'bearer', bearerFormat: 'JWT' });
    expect(Array.isArray(response.body.tags)).toBe(true);
    expect(response.body.tags.map((tag: { name: string }) => tag.name)).toEqual(
      expect.arrayContaining(['Auth', 'Marketplace', 'Orders', 'Owner', 'Admin']),
    );
  });

  it('documents every mounted API route and nothing else', async () => {
    const spec = buildOpenApiDocument();
    const routes = listApiRoutes();
    expect(routes.length).toBeGreaterThan(70);

    const specPaths = spec.paths as Record<string, Record<string, Operation>>;
    const documentedKeys = new Set<string>();

    for (const route of routes) {
      const operation = specPaths?.[route.path]?.[route.method];
      expect({ route: `${route.method.toUpperCase()} ${route.path}`, found: Boolean(operation) }).toEqual({
        route: `${route.method.toUpperCase()} ${route.path}`,
        found: true,
      });
      if (!operation) continue;
      documentedKeys.add(`${route.method} ${route.path}`);

      expect(operation.summary.length).toBeGreaterThan(4);
      expect(operation.summary).not.toContain('GET /');
      expect(operation.tags).toHaveLength(1);
      expect(operation.description).toContain('Access:');
      expect(Object.keys(operation.responses).length).toBeGreaterThan(0);
      expect(operation.responses['200'] ?? operation.responses['201']).toBeTruthy();

      for (const param of route.params) {
        const declared = operation.parameters?.some((entry) => entry.name === param && entry.in === 'path' && entry.required);
        expect({ route: route.path, param, declared }).toEqual({ route: route.path, param, declared: true });
      }
    }

    // No path in the document is missing from the mounted routes.
    const routeSet = new Set(routes.map((route) => `${route.method} ${route.path}`));
    for (const [path, methods] of Object.entries(specPaths)) {
      for (const method of Object.keys(methods)) {
        expect({ docOnly: `${method} ${path}`, exists: routeSet.has(`${method} ${path}`) }).toEqual({
          docOnly: `${method} ${path}`,
          exists: true,
        });
      }
    }
    expect(documentedKeys.size).toBe(routes.length);
  });

  it('marks protected routes with bearer security and public routes without it', async () => {
    const spec = buildOpenApiDocument();

    expect(operationOf(spec, '/api/v1/subscription/plans', 'get')?.security).toBeUndefined();
    expect(operationOf(spec, '/api/v1/marketplace/shops', 'get')?.security).toBeUndefined();
    expect(operationOf(spec, '/api/v1/auth/login', 'post')?.security).toBeUndefined();

    expect(operationOf(spec, '/api/v1/owner/orders', 'get')?.security).toEqual([{ bearerAuth: [] }]);
    expect(operationOf(spec, '/api/v1/owner/analytics/overview', 'get')?.security).toEqual([{ bearerAuth: [] }]);
    expect(operationOf(spec, '/api/v1/admin/shops/:shopId', 'patch')?.security).toEqual([{ bearerAuth: [] }]);
    expect(operationOf(spec, '/api/v1/orders/:orderId', 'get')?.security).toEqual([{ bearerAuth: [] }]);
  });

  it('describes who may call each area and lists the common error responses', async () => {
    const spec = buildOpenApiDocument();

    const ownerOrders = operationOf(spec, '/api/v1/owner/orders', 'get');
    expect(ownerOrders?.description).toContain('Shop owner or accepted staff member');
    expect(ownerOrders?.responses['403']).toBeTruthy();
    expect(ownerOrders?.responses['404']).toBeTruthy();

    const adminApprove = operationOf(spec, '/api/v1/admin/subscriptions/:paymentId/approve', 'post');
    expect(adminApprove?.description).toContain('Super admin only');
    expect(adminApprove?.responses['403']).toBeTruthy();

    const plans = operationOf(spec, '/api/v1/subscription/plans', 'get');
    expect(plans?.description).toContain('Access: Public');
  });

  it('serves a self-hosted Swagger UI page with a docs-specific security policy', async () => {
    const response = await request(app).get('/api/docs/');
    expect(response.status).toBe(200);
    expect(response.headers['content-type']).toMatch(/text\/html/);
    expect(response.text).toContain('DukaanHub API docs');
    expect(response.headers['content-security-policy']).toContain("script-src 'self' 'unsafe-inline'");
    expect(response.headers['x-frame-options']).toBe('SAMEORIGIN');
  });
});
