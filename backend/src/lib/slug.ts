import { prisma } from './prisma';
import { AppError } from './errors';

const RESERVED_SLUGS = new Set([
  'admin',
  'api',
  'account',
  'dashboard',
  'login',
  'register',
  'logout',
  'shop',
  'shops',
  'clinic',
  'clinics',
  'salon',
  'salons',
  'register-salon',
  'bookings',
  'booking',
  'register-clinic',
  'marketplace',
  'plans',
  'pricing',
  'help',
  'support',
  'terms',
  'privacy',
  'settings',
  'products',
  'orders',
]);

export function slugify(value: string): string {
  return value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
}

/** Builds a unique, URL-safe shop slug. Reserved platform paths are avoided. */
export async function uniqueShopSlug(name: string): Promise<string> {
  const base = slugify(name) || 'shop';
  let candidate = RESERVED_SLUGS.has(base) ? `${base}-shop` : base;

  for (let attempt = 1; attempt <= 50; attempt += 1) {
    const slug = attempt === 1 ? candidate : `${candidate}-${attempt}`;
    const existing = await prisma.shop.findUnique({ where: { slug }, select: { id: true } });
    if (!existing) return slug;
  }

  throw AppError.conflict('Could not create a unique shop address. Try a different shop name.');
}

export { RESERVED_SLUGS };
