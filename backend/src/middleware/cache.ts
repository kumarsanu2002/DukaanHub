import type { RequestHandler } from 'express';

/**
 * Marks a public GET response as cacheable for a short time. Used only on
 * routes that return public catalogue data and never read a session.
 */
export function publicCache(seconds: number): RequestHandler {
  return (_req, res, next) => {
    res.setHeader('Cache-Control', `public, max-age=${seconds}, stale-while-revalidate=${seconds * 2}`);
    next();
  };
}
