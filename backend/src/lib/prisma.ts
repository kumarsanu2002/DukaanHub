import { PrismaClient } from '@prisma/client';
import { env } from '../config/env';

// One Prisma client per process. Reused by services and tests.
export const prisma = new PrismaClient({
  log: env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
});

export type Db = typeof prisma;
