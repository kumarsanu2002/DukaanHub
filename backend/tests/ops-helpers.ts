import { prisma } from '../src/lib/prisma';
import { seedActiveSubscription } from './helpers';

let counter = 0;

export async function makeShop(
  ownerId: string,
  slug: string,
  overrides: Partial<{
    status: 'PENDING' | 'APPROVED' | 'SUSPENDED';
    deliveryFee: number;
    city: string;
    plan?: boolean;
  }> = {},
) {
  const shop = await prisma.shop.create({
    data: {
      ownerId,
      name: `Shop ${slug}`,
      slug,
      status: overrides.status ?? 'APPROVED',
      city: overrides.city ?? 'Pune',
      latitude: 18.5204,
      longitude: 73.8567,
      upiId: 'shop@upi',
      deliveryFee: overrides.deliveryFee ?? 0,
    },
  });
  // Shops used by cart, order and staff flows need an active plan by default.
  if (overrides.plan !== false && shop.status === 'APPROVED') await seedActiveSubscription(shop.id);
  return shop;
}

export async function makeProduct(shopId: string, overrides: Partial<{ price: number; stockQuantity: number }> = {}) {
  counter += 1;
  return prisma.product.create({
    data: {
      shopId,
      name: `Item ${counter}`,
      slug: `item-${counter}`,
      price: overrides.price ?? 100,
      stockQuantity: overrides.stockQuantity ?? 20,
    },
  });
}

export async function makeOrder(input: {
  shopId: string;
  customerId: string;
  status?: 'PENDING' | 'ACCEPTED' | 'PREPARING' | 'READY_FOR_PICKUP' | 'OUT_FOR_DELIVERY';
  deliveryMethod?: 'DELIVERY' | 'PICKUP';
  total?: number;
}) {
  counter += 1;
  const total = input.total ?? 500;
  const deliveryMethod = input.deliveryMethod ?? 'DELIVERY';
  const product = await makeProduct(input.shopId);

  return prisma.order.create({
    data: {
      orderNumber: `DH-P5-${counter}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`,
      customerId: input.customerId,
      shopId: input.shopId,
      status: input.status ?? 'PENDING',
      paymentStatus: 'UNPAID',
      deliveryMethod,
      subtotal: total,
      total,
      items: {
        create: {
          productId: product.id,
          productName: product.name,
          unitPrice: total,
          quantity: 1,
          lineTotal: total,
        },
      },
      payment: { create: { shopId: input.shopId, amount: total, status: 'UNPAID' } },
      ...(deliveryMethod === 'DELIVERY'
        ? { delivery: { create: { shopId: input.shopId, method: 'DELIVERY', status: 'PENDING' } } }
        : {}),
    },
    include: { delivery: true },
  });
}

export async function addStaff(shopId: string, userId: string, role: 'MANAGER' | 'ORDER_MANAGER' | 'DELIVERY') {
  await prisma.userRole.upsert({
    where: { userId_role: { userId, role: 'STAFF' } },
    update: {},
    create: { userId, role: 'STAFF' },
  });
  return prisma.staff.create({
    data: { shopId, userId, role, acceptedAt: new Date() },
  });
}
