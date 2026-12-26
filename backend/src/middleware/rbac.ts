import type { RequestHandler } from 'express';
import type { Role } from '@prisma/client';
import { AppError } from '../lib/errors';

/** Server-side role check. Never rely on the frontend for authorization. */
export function requireRole(...roles: Role[]): RequestHandler {
  return (req, _res, next) => {
    if (!req.auth) return next(AppError.unauthorized());
    const allowed = req.auth.roles.some((role) => roles.includes(role));
    if (!allowed) return next(AppError.forbidden('This action needs a different account role'));
    next();
  };
}

export const requireAdmin = requireRole('SUPER_ADMIN');
export const requireShopOwner = requireRole('SHOP_OWNER', 'SUPER_ADMIN');
export const requireCustomer = requireRole('CUSTOMER', 'SHOP_OWNER', 'SUPER_ADMIN');
