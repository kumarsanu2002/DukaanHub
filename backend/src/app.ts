import express from 'express';
import helmet from 'helmet';
import swaggerUi from 'swagger-ui-express';
import { buildOpenApiDocument } from './docs/openapi';
import cors from 'cors';
import compression from 'compression';
import cookieParser from 'cookie-parser';
import { env } from './config/env';
import { errorHandler, notFoundHandler } from './lib/errors';
import { globalRateLimit } from './middleware/rateLimit';
import { requestContext } from './middleware/requestContext';
import { seoRoutes } from './routes/seo.routes';
import { v1Router } from './routes/v1';
import { UPLOAD_ROOT } from './services/storage.service';

export function createApp() {
  const app = express();

  app.set('trust proxy', env.TRUST_PROXY);
  app.disable('x-powered-by');

  // Helmet's default headers, including a strict Content-Security-Policy for API responses.
  // The docs page below sets its own, slightly looser policy for the Swagger UI script.
  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    }),
  );
  app.use(
    cors({
      origin(origin, callback) {
        // In development any origin is allowed so preview hosts and tunnels work.
        // Production only allows the configured list.
        if (!origin || !env.isProd || env.corsOrigins.includes(origin)) return callback(null, true);
        return callback(null, false);
      },
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    }),
  );
  app.use(compression());
  app.use(
    express.json({
      limit: '1mb',
      // Razorpay webhook signatures cover the exact raw body, not the parsed JSON.
      verify: (req, _res, buf) => {
        (req as unknown as { rawBody?: Buffer }).rawBody = buf;
      },
    }),
  );
  app.use(express.urlencoded({ extended: false, limit: '1mb' }));
  app.use(cookieParser());
  app.use(requestContext);

  // Locally stored uploads (development default). MinIO and Supabase URLs are absolute.
  app.use('/uploads', express.static(UPLOAD_ROOT, { maxAge: '7d', index: false, dotfiles: 'deny' }));

  // Crawlable storefront pages, sitemap and robots live at the web root so
  // search engines and link previews get complete HTML without running JS.
  app.use(seoRoutes);

  app.use('/api/v1', globalRateLimit, v1Router);

  app.get('/health', (_req, res) => {
    res.json({ success: true, data: { status: 'ok' } });
  });

  // API reference: raw OpenAPI document plus a self-hosted Swagger UI.
  if (env.apiDocsEnabled) {
    const docsCsp =
      "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:; connect-src 'self'; frame-ancestors 'none'";
    app.get('/api/docs/openapi.json', (_req, res) => {
      res.setHeader('Cache-Control', 'no-store');
      res.json(buildOpenApiDocument());
    });
    app.use(
      '/api/docs',
      (_req: express.Request, res: express.Response, next: express.NextFunction) => {
        res.setHeader('Content-Security-Policy', docsCsp);
        next();
      },
      swaggerUi.serve,
      swaggerUi.setup(undefined, { swaggerOptions: { url: '/api/docs/openapi.json' }, customSiteTitle: 'DukaanHub API docs' }),
    );
  }

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

export const app = createApp();
