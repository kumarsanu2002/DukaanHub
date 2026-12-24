import { Prisma } from '@prisma/client';
import { AppError } from '../lib/errors';
import { prisma } from '../lib/prisma';
import { isPlanUsable } from '../lib/shopVisibility';
import type { AddCartItemInput } from '../validators/order.schema';

const round2 = (value: number) => Math.round(value * 100) / 100;

const cartItemInclude = {
  product: {
    select: {
      id: true,
      name: true,
      slug: true,
      price: true,
      compareAtPrice: true,
      stockQuantity: true,
      trackInventory: true,
      isActive: true,
      deletedAt: true,
      taxPercent: true,
      images: { select: { url: true, alt: true }, orderBy: { sortOrder: 'asc' }, take: 1 },
      shop: {
        select: {
          id: true,
          name: true,
          slug: true,
          status: true,
          deletedAt: true,
          subscription: { select: { status: true, endsAt: true, graceEndsAt: true } },
          deliveryFee: true,
          minOrderAmount: true,
          pickupEnabled: true,
          deliveryEnabled: true,
        },
      },
    },
  },
} satisfies Prisma.CartItemInclude;

type CartItemWithProduct = Prisma.CartItemGetPayload<{ include: typeof cartItemInclude }>;

export const cartInclude = {
  items: { include: cartItemInclude, orderBy: { createdAt: 'asc' } },
} satisfies Prisma.CartInclude;

export type CartWithRelations = Prisma.CartGetPayload<{ include: typeof cartInclude }>;

const cartShopSelect = {
  id: true,
  name: true,
  slug: true,
  status: true,
  logoUrl: true,
  deliveryFee: true,
  minOrderAmount: true,
  pickupEnabled: true,
  deliveryEnabled: true,
} satisfies Prisma.ShopSelect;

type CartShop = Prisma.ShopGetPayload<{ select: typeof cartShopSelect }>;

/** A line is orderable only while the shop is approved and the product is live. */
export function lineAvailable(item: CartItemWithProduct) {
  return (
    item.product.deletedAt === null &&
    item.product.isActive &&
    item.product.shop.deletedAt === null &&
    item.product.shop.status === 'APPROVED' &&
    isPlanUsable(item.product.shop.subscription)
  );
}

export function lineTotals(item: CartItemWithProduct) {
  const unitPrice = round2(Number(item.product.price));
  const lineTotal = round2(unitPrice * item.quantity);
  const taxAmount = round2((lineTotal * Number(item.product.taxPercent)) / 100);
  return { unitPrice, lineTotal, taxAmount };
}

export function cartTotals(cart: CartWithRelations) {
  let subtotal = 0;
  let taxTotal = 0;
  let itemCount = 0;
  for (const item of cart.items) {
    if (!lineAvailable(item)) continue;
    const totals = lineTotals(item);
    subtotal = round2(subtotal + totals.lineTotal);
    taxTotal = round2(taxTotal + totals.taxAmount);
    itemCount += item.quantity;
  }
  return { subtotal, taxTotal, itemCount };
}

export function serializeCart(cart: CartWithRelations, shop: CartShop | null) {
  const totals = cartTotals(cart);
  const minOrderAmount = shop ? Number(shop.minOrderAmount) : 0;
  return {
    id: cart.id,
    shop: shop
      ? {
          id: shop.id,
          name: shop.name,
          slug: shop.slug,
          status: shop.status,
          logoUrl: shop.logoUrl,
          deliveryFee: Number(shop.deliveryFee),
          minOrderAmount,
          pickupEnabled: shop.pickupEnabled,
          deliveryEnabled: shop.deliveryEnabled,
        }
      : null,
    items: cart.items.map((item) => {
      const totalsForLine = lineTotals(item);
      return {
        id: item.id,
        productId: item.productId,
        name: item.product.name,
        slug: item.product.slug,
        imageUrl: item.product.images[0]?.url ?? null,
        quantity: item.quantity,
        unitPrice: totalsForLine.unitPrice,
        lineTotal: totalsForLine.lineTotal,
        taxPercent: Number(item.product.taxPercent),
        trackInventory: item.product.trackInventory,
        stockQuantity: item.product.stockQuantity,
        available: lineAvailable(item),
      };
    }),
    totals: {
      ...totals,
      minOrderAmount,
      minOrderShortfall: Math.max(0, round2(minOrderAmount - totals.subtotal)),
      total: round2(totals.subtotal + totals.taxTotal),
    },
    updatedAt: cart.updatedAt,
  };
}

async function findCart(userId: string) {
  return prisma.cart.findUnique({ where: { userId }, include: cartInclude });
}

async function loadShop(shopId: string | null) {
  if (!shopId) return null;
  return prisma.shop.findUnique({ where: { id: shopId }, select: cartShopSelect });
}

async function ensureCart(userId: string) {
  const existing = await findCart(userId);
  if (existing) return existing;
  await prisma.cart.upsert({ where: { userId }, update: {}, create: { userId } });
  const cart = await findCart(userId);
  if (!cart) throw AppError.notFound('Cart not found');
  return cart;
}

async function present(userId: string) {
  const cart = await ensureCart(userId);
  return serializeCart(cart, await loadShop(cart.shopId));
}

export const cartService = {
  async get(userId: string) {
    return present(userId);
  },

  async addItem(userId: string, input: AddCartItemInput) {
    const product = await prisma.product.findFirst({
      where: { id: input.productId, deletedAt: null },
      select: {
        id: true,
        isActive: true,
        trackInventory: true,
        stockQuantity: true,
        shopId: true,
        shop: {
          select: {
            status: true,
            deletedAt: true,
            name: true,
            subscription: { select: { status: true, endsAt: true, graceEndsAt: true } },
          },
        },
      },
    });
    if (!product) throw AppError.notFound('Product not found');
    if (product.shop.deletedAt !== null || product.shop.status !== 'APPROVED' || !isPlanUsable(product.shop.subscription)) {
      throw AppError.badRequest('This shop is not open for orders');
    }
    if (!product.isActive) throw AppError.badRequest('This product is not available');

    const cart = await ensureCart(userId);
    if (cart.shopId && cart.shopId !== product.shopId) {
      const currentShop = await loadShop(cart.shopId);
      throw AppError.conflict(
        `Your cart has items from ${currentShop?.name ?? 'another shop'}. Clear the cart before you add items from ${product.shop.name}.`,
        { currentShopSlug: currentShop?.slug ?? null },
      );
    }

    const existing = cart.items.find((item) => item.productId === product.id);
    const quantity = (existing?.quantity ?? 0) + input.quantity;

    if (product.trackInventory && quantity > product.stockQuantity) {
      throw AppError.badRequest(
        product.stockQuantity === 0
          ? 'This product is out of stock'
          : `Only ${product.stockQuantity} left in stock`,
      );
    }

    await prisma.$transaction(async (tx) => {
      await tx.cart.update({ where: { userId }, data: { shopId: product.shopId } });
      if (existing) {
        await tx.cartItem.update({ where: { id: existing.id }, data: { quantity } });
      } else {
        await tx.cartItem.create({ data: { cartId: cart.id, productId: product.id, quantity } });
      }
    });

    return present(userId);
  },

  async updateItem(userId: string, itemId: string, quantity: number) {
    const cart = await ensureCart(userId);
    const item = cart.items.find((entry) => entry.id === itemId);
    if (!item) throw AppError.notFound('Cart item not found');

    if (quantity === 0) {
      await prisma.cartItem.delete({ where: { id: item.id } });
      await this.resetShopIfEmpty(userId);
      return present(userId);
    }

    if (item.product.trackInventory && quantity > item.product.stockQuantity) {
      throw AppError.badRequest(
        item.product.stockQuantity === 0
          ? 'This product is out of stock'
          : `Only ${item.product.stockQuantity} left in stock`,
      );
    }

    await prisma.cartItem.update({ where: { id: item.id }, data: { quantity } });
    return present(userId);
  },

  async removeItem(userId: string, itemId: string) {
    const cart = await ensureCart(userId);
    const item = cart.items.find((entry) => entry.id === itemId);
    if (!item) throw AppError.notFound('Cart item not found');
    await prisma.cartItem.delete({ where: { id: item.id } });
    await this.resetShopIfEmpty(userId);
    return present(userId);
  },

  async clear(userId: string) {
    await prisma.cart.updateMany({ where: { userId }, data: { shopId: null } });
    await prisma.cartItem.deleteMany({ where: { cart: { userId } } });
    return present(userId);
  },

  async resetShopIfEmpty(userId: string) {
    const count = await prisma.cartItem.count({ where: { cart: { userId } } });
    if (count === 0) await prisma.cart.updateMany({ where: { userId }, data: { shopId: null } });
  },
};
