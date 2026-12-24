import { config as loadDotenv } from 'dotenv';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { z } from 'zod';
import { productionConfigIssues } from './envRules';

// Load backend/.env first, then a monorepo root .env if present.
for (const candidate of [resolve(__dirname, '../../.env'), resolve(__dirname, '../../../.env')]) {
  if (existsSync(candidate)) loadDotenv({ path: candidate, override: false });
}

const booleanish = z
  .enum(['true', 'false'])
  .transform((value) => value === 'true');

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  JWT_ACCESS_SECRET: z.string().min(32, 'JWT_ACCESS_SECRET must be at least 32 characters'),
  JWT_ACCESS_TTL: z.string().default('15m'),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().positive().default(30),
  CORS_ORIGINS: z.string().default('http://localhost:3001'),
  COOKIE_SECURE: booleanish.optional(),
  TRUST_PROXY: z.coerce.number().int().min(0).default(1),
  RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(15 * 60 * 1000),
  RATE_LIMIT_MAX: z.coerce.number().int().positive().default(400),
  AUTH_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(30),
  LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
  LOG_PRETTY: booleanish.optional(),

  // File storage. Local disk is the default so development needs no services.
  STORAGE_DRIVER: z.enum(['local', 'minio', 'supabase']).default('local'),
  UPLOAD_DIR: z.string().optional(),
  MINIO_ENDPOINT: z.string().default('localhost'),
  MINIO_PORT: z.coerce.number().int().positive().default(9000),
  MINIO_USE_SSL: booleanish.optional(),
  MINIO_BUCKET: z.string().default('dukaanhub-uploads'),
  MINIO_ROOT_USER: z.string().optional(),
  MINIO_ROOT_PASSWORD: z.string().optional(),
  MINIO_PUBLIC_URL: z.string().url().optional(),

  // Supabase Storage (free tier) for uploads. Used when STORAGE_DRIVER=supabase.
  // An empty value counts as unset, so .env files can leave these blank.
  SUPABASE_URL: z.preprocess(
    (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
    z.string().trim().url().optional(),
  ),
  SUPABASE_SERVICE_ROLE_KEY: z.string().trim().optional(),
  SUPABASE_STORAGE_BUCKET: z.preprocess(
    (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
    z.string().trim().min(1).default('dukaanhub-uploads'),
  ),

  // Browser push. Optional: without keys the in-app notification centre and
  // sockets still work, and /push/public-key reports enabled: false.
  VAPID_PUBLIC_KEY: z.string().optional(),
  VAPID_PRIVATE_KEY: z.string().optional(),
  VAPID_SUBJECT: z.string().default('mailto:hello@dukaanhub.com'),

  // Days a shop keeps its plan after the paid period ends, before it expires.
  SUBSCRIPTION_GRACE_DAYS: z.coerce.number().int().min(0).max(60).default(7),

  // Swagger UI and openapi.json at /api/docs. Off by default in production.
  API_DOCS_ENABLED: booleanish.optional(),

  // Razorpay (UPI only) for subscription plan payments. Optional so local work
  // can start without keys; plan checkout returns 503 until both keys are set.
  // Shop order payments stay manual UPI. Plan payments are not affected by the
  // free-hosting setup (Neon + Supabase Storage + Cloudflare Pages).
  RAZORPAY_KEY_ID: z.string().trim().optional(),
  RAZORPAY_KEY_SECRET: z.string().trim().optional(),
  RAZORPAY_WEBHOOK_SECRET: z.string().trim().optional(),

  // Public web origin used in sitemap, canonical links and share previews.
  // Set to the real https domain in production.
  PUBLIC_WEB_URL: z.string().trim().url().default('http://localhost:3001'),

  // Transactional email. 'console' logs messages; 'resend' sends with Resend.
  EMAIL_PROVIDER: z.enum(['console', 'resend']).default('console'),
  RESEND_API_KEY: z.string().trim().optional(),
  EMAIL_FROM: z.string().trim().default('DukaanHub <onboarding@resend.dev>'),
  SUPPORT_EMAIL: z.string().trim().email().default('support@dukaanhub.com'),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  const issues = parsed.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`).join('\n');
  // Do not print secret values.
  console.error(`[env] Invalid environment configuration:\n${issues}`);
  process.exit(1);
}

const productionIssues = productionConfigIssues(parsed.data);
if (productionIssues.length > 0) {
  console.error(`[env] Unsafe production configuration:\n${productionIssues.join('\n')}`);
  process.exit(1);
}

export const env = {
  ...parsed.data,
  isProd: parsed.data.NODE_ENV === 'production',
  isTest: parsed.data.NODE_ENV === 'test',
  corsOrigins: parsed.data.CORS_ORIGINS.split(',')
    .map((origin) => origin.trim())
    .filter(Boolean),
  cookieSecure: parsed.data.COOKIE_SECURE ?? parsed.data.NODE_ENV === 'production',
  logPretty: parsed.data.LOG_PRETTY ?? parsed.data.NODE_ENV !== 'production',
  apiDocsEnabled: parsed.data.API_DOCS_ENABLED ?? parsed.data.NODE_ENV !== 'production',
};

export type Env = typeof env;
