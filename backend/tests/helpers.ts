import request from 'supertest';
import type { Application } from 'express';
import { prisma } from '../src/lib/prisma';
import { hashPassword } from '../src/lib/password';

export const PASSWORD = 'TestPass123';

export async function loginAs(app: Application, email: string, password = PASSWORD) {
  const response = await request(app).post('/api/v1/auth/login').send({ email, password });
  if (response.status !== 200) throw new Error(`Login failed for ${email}: ${response.status}`);
  return {
    accessToken: response.body.data.accessToken as string,
    cookies: response.headers['set-cookie'] as unknown as string[],
    user: response.body.data.user,
  };
}

export async function seedUser(input: {
  email: string;
  fullName?: string;
  roles?: Array<'CUSTOMER' | 'SHOP_OWNER' | 'STAFF' | 'SUPER_ADMIN'>;
  isActive?: boolean;
}) {
  return prisma.user.create({
    data: {
      email: input.email,
      fullName: input.fullName ?? input.email.split('@')[0] ?? 'Test User',
      passwordHash: await hashPassword(PASSWORD),
      isActive: input.isActive ?? true,
      roles: { create: (input.roles ?? ['CUSTOMER']).map((role) => ({ role })) },
      cart: { create: {} },
    },
  });
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** Adds an active 30-day plan to a shop. One shared test plan is reused per test. */
export async function seedActiveSubscription(
  shopId: string,
  planOverrides: { productLimit?: number | null; staffLimit?: number | null } = {},
) {
  const plan = await prisma.subscriptionPlan.upsert({
    where: { slug: 'test-plan' },
    update: {},
    create: {
      name: 'Test Plan',
      slug: 'test-plan',
      billingCycle: 'MONTHLY',
      priceMonthly: 299,
      priceYearly: 3000,
      productLimit: planOverrides.productLimit ?? null,
      staffLimit: planOverrides.staffLimit ?? null,
      features: ['Feature one'],
    },
  });
  return prisma.shopSubscription.upsert({
    where: { shopId },
    update: {
      planId: plan.id,
      status: 'ACTIVE',
      startsAt: new Date(),
      endsAt: new Date(Date.now() + 30 * DAY_MS),
      graceEndsAt: null,
    },
    create: {
      shopId,
      planId: plan.id,
      status: 'ACTIVE',
      billingCycle: 'MONTHLY',
      amount: 299,
      startsAt: new Date(),
      endsAt: new Date(Date.now() + 30 * DAY_MS),
    },
  });
}

export async function seedShop(
  ownerId: string,
  slug = `shop-${Math.random().toString(36).slice(2, 8)}`,
  overrides: Partial<{ name: string; status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'SUSPENDED'; city: string }> = {},
  options: { plan?: boolean } = {},
) {
  const shop = await prisma.shop.create({
    data: {
      ownerId,
      name: overrides.name ?? `Shop ${slug}`,
      slug,
      status: overrides.status ?? 'APPROVED',
      city: overrides.city ?? 'Pune',
      latitude: 18.5204,
      longitude: 73.8567,
    },
  });
  // Public shops need an active plan under the current rules.
  if (options.plan && shop.status === 'APPROVED') await seedActiveSubscription(shop.id);
  return shop;
}

export async function seedMarketplaceCategory(slug = 'fashion') {
  return prisma.shopCategory.upsert({
    where: { slug },
    update: {},
    create: { name: slug.charAt(0).toUpperCase() + slug.slice(1), slug, icon: 'shirt' },
  });
}

/** 1x1 transparent PNG, valid magic bytes for upload tests. */
export const PNG_BUFFER = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);
