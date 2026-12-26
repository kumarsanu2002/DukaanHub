import type { RequestHandler } from 'express';
import { prisma } from '../lib/prisma';
import { AppError } from '../lib/errors';
import { verifyAccessToken } from '../lib/tokens';
import { asyncHandler } from '../lib/asyncHandler';

// Verifies the bearer access token and loads current roles from the database.
// Roles in the token are never trusted on their own.
export const requireAuth: RequestHandler = asyncHandler(async (req, res, next) => {
  const header = req.header('authorization');
  if (!header?.startsWith('Bearer ')) throw AppError.unauthorized('Missing access token');

  const token = header.slice('Bearer '.length).trim();
  if (!token) throw AppError.unauthorized('Missing access token');

  let userId: string;
  try {
    userId = verifyAccessToken(token).sub;
  } catch {
    throw AppError.unauthorized('Access token is invalid or expired');
  }

  const user = await prisma.user.findFirst({
    where: { id: userId, isActive: true, deletedAt: null },
    select: { id: true, roles: { select: { role: true } } },
  });
  if (!user) throw AppError.unauthorized('Account is not active');

  req.auth = { userId: user.id, roles: user.roles.map((entry) => entry.role) };
  // Signed-in responses hold private data. Browsers and proxies must not store them.
  res.setHeader('Cache-Control', 'private, no-store');
  next();
});

/** Attaches auth when a token is present; lets public routes stay public. */
export const optionalAuth: RequestHandler = asyncHandler(async (req, res, next) => {
  const header = req.header('authorization');
  if (!header?.startsWith('Bearer ')) return next();
  try {
    const { sub } = verifyAccessToken(header.slice('Bearer '.length).trim());
    const user = await prisma.user.findFirst({
      where: { id: sub, isActive: true, deletedAt: null },
      select: { id: true, roles: { select: { role: true } } },
    });
    if (user) {
      req.auth = { userId: user.id, roles: user.roles.map((entry) => entry.role) };
      res.setHeader('Cache-Control', 'private, no-store');
    }
  } catch {
    // Ignore invalid optional tokens.
  }
  next();
});
