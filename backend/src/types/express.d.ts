import type { Role, Shop } from '@prisma/client';

declare global {
  namespace Express {
    interface Request {
      auth?: {
        userId: string;
        roles: Role[];
      };
      shop?: Shop;
      requestId?: string;
    }
  }
}

export {};
