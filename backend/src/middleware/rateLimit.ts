import rateLimit from 'express-rate-limit';
import { env } from '../config/env';

function buildLimiter(max: number) {
  return rateLimit({
    windowMs: env.RATE_LIMIT_WINDOW_MS,
    limit: max,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    skip: () => env.isTest,
    handler: (_req, res) => {
      res.status(429).json({
        success: false,
        error: { code: 'RATE_LIMITED', message: 'Too many requests. Please slow down.' },
      });
    },
  });
}

export const globalRateLimit = buildLimiter(env.RATE_LIMIT_MAX);
export const authRateLimit = buildLimiter(env.AUTH_RATE_LIMIT_MAX);
