import { createHash, randomBytes } from 'node:crypto';
import jwt, { type SignOptions } from 'jsonwebtoken';
import { env } from '../config/env';
import type { Role } from '@prisma/client';

export type AccessTokenPayload = {
  sub: string;
  roles: Role[];
  type: 'access';
};

export function signAccessToken(userId: string, roles: Role[]): string {
  const payload: AccessTokenPayload = { sub: userId, roles, type: 'access' };
  return jwt.sign(payload, env.JWT_ACCESS_SECRET, {
    expiresIn: env.JWT_ACCESS_TTL,
    issuer: 'dukaanhub',
    audience: 'dukaanhub-web',
  } as SignOptions);
}

export function verifyAccessToken(token: string): AccessTokenPayload {
  const decoded = jwt.verify(token, env.JWT_ACCESS_SECRET, {
    issuer: 'dukaanhub',
    audience: 'dukaanhub-web',
  });
  if (typeof decoded === 'string' || decoded.type !== 'access' || typeof decoded.sub !== 'string') {
    throw new Error('Invalid access token');
  }
  return { sub: decoded.sub, roles: (decoded.roles as Role[]) ?? [], type: 'access' };
}

/** Opaque refresh token: stored as a SHA-256 hash, never in plain text. */
export function generateRefreshToken() {
  const token = randomBytes(48).toString('base64url');
  return { token, hash: hashToken(token) };
}

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}
