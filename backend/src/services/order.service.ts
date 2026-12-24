import { Prisma, type OrderStatus } from '@prisma/client';
import QRCode from 'qrcode';
import { AppError } from '../lib/errors';
import { buildPaginationMeta } from '../lib/http';
import { prisma } from '../lib/prisma';
import { emitToShop } from '../lib/realtime';
import { notificationService } from './notification.service';
import { cartInclude, cartService, cartTotals, lineAvailable, lineTotals } from './cart.service';
import { couponService } from './coupon.service';
import { emailService } from './email.service';
import { env } from '../config/env';
import { recordAudit } from './audit.service';
import { shopService } from './shop.service';
import type {
  CheckoutInput,
  OrderListQuery,
  PaymentProofInput,
  UpdateOrderStatusInput,
} from '../validators/order.schema';

const round2 = (value: number) => Math.round(value * 100) / 100;

const orderInclude = {
  items: { orderBy: { id: 'asc' as const } },
  shop: {
    select: {
      id: true,
      name: true,
      slug: true,
      logoUrl: true,
      phone: true,
      addressLine1: true,
      city: true,
      upiId: true,
      upiName: true,
      upiQrUrl: true,
    },
  },
  customer: { select: { id: true, fullName: true, email: true, phone: true } },
  payment: true,
  delivery: true,
  history: { orderBy: { createdAt: 'asc' as const } },
  coupon: { select: { code: true } },
  reviews: { take: 1, orderBy: { createdAt: 'desc' as const }, select: { id: true, rating: true, comment: true, ownerReply: true, createdAt: true } },
} satisfies Prisma.OrderInclude;

type OrderWithRelations = Prisma.OrderGetPayload<{ include: typeof orderInclude }>;

/** Allowed status moves. Terminal states cannot change again. */
const transitions: Record<OrderStatus, OrderStatus[]> = {
  PENDING: ['ACCEPTED', 'REJECTED', 'CANCELLED'],
  ACCEPTED: ['PREPARING', 'READY_FOR_PICKUP', 'OUT_FOR_DELIVERY', 'CANCELLED'],
  PREPARING: ['READY_FOR_PICKUP', 'OUT_FOR_DELIVERY', 'CANCELLED'],
  READY_FOR_PICKUP: ['DELIVERED', 'CANCELLED'],
  OUT_FOR_DELIVERY: ['DELIVERED', 'CANCELLED'],
  DELIVERED: [],
  REJECTED: [],
  CANCELLED: [],
};

const terminalStatuses: OrderStatus[] = ['REJECTED', 'CANCELLED'];

async function nextOrderNumber(tx: Prisma.TransactionClient) {
  const now = new Date();
  const stamp = [
    now.getFullYear().toString().slice(2),
    String(now.getMonth() + 1).padStart(2, '0'),
    String(now.getDate()).padStart(2, '0'),
  ].join('');

  for (let attempt = 0; attempt < 8; attempt += 1) {
    const candidate = `DH-${stamp}-${Math.floor(1000 + Math.random() * 9000)}`;
    const clash = await tx.order.findUnique({ where: { orderNumber: candidate }, select: { id: true } });
    if (!clash) return candidate;
  }
  throw AppError.conflict('Could not create an order number. Please try again.');
}

/** UPI payment details for the customer. Amount and shop come from the database. */
async function upiDetails(order: OrderWithRelations) {
  if (order.payment?.status === 'PAID') return null;
  const upiId = order.shop.upiId;
  const shopUpiQrUrl = order.shop.upiQrUrl;
  if (!upiId && !shopUpiQrUrl) return null;

  const amount = Number(order.total).toFixed(2);
  const note = `Order ${order.orderNumber}`;
  const name = order.shop.upiName ?? order.shop.name;
  let uri: string | null = null;
  let qrDataUrl: string | null = null;
  if (upiId) {
    uri = `upi://pay?pa=${encodeURIComponent(upiId)}&pn=${encodeURIComponent(name)}&am=${amount}&cu=INR&tn=${encodeURIComponent(note)}`;
    qrDataUrl = await QRCode.toDataURL(uri, { margin: 1, width: 320, errorCorrectionLevel: 'M' });
  }

  return {
    shopUpiId: upiId,
    shopUpiName: name,
    shopUpiQrUrl,
    amount: Number(order.total),
    note,
    uri,
    qrDataUrl,
  };
}

async function serializeOrder(order: OrderWithRelations) {
  return {
    id: order.id,
    orderNumber: order.orderNumber,
    status: order.status,
    paymentStatus: order.paymentStatus,
    deliveryMethod: order.deliveryMethod,
    subtotal: Number(order.subtotal),
    taxTotal: Number(order.taxTotal),
    deliveryFee: Number(order.deliveryFee),
    discountTotal: Number(order.discountTotal),
    couponCode: order.coupon?.code ?? null,
    review: order.reviews[0] ?? null,
    total: Number(order.total),
    customerNote: order.customerNote,
    shopNote: order.shopNote,
    deliveryAddress: order.deliveryAddress,
    placedAt: order.placedAt,
    acceptedAt: order.acceptedAt,
    completedAt: order.completedAt,
    cancelledAt: order.cancelledAt,
    cancelReason: order.cancelReason,
    createdAt: order.createdAt,
    updatedAt: order.updatedAt,
    shop: {
      id: order.shop.id,
      name: order.shop.name,
      slug: order.shop.slug,
      logoUrl: order.shop.logoUrl,
      phone: order.shop.phone,
      addressLine1: order.shop.addressLine1,
      city: order.shop.city,
    },
    customer: order.customer,
    items: order.items.map((item) => ({
      id: item.id,
      productId: item.productId,
      productName: item.productName,
      productSku: item.productSku,
      variantLabel: item.variantLabel,
      imageUrl: item.imageUrl,
      unitPrice: Number(item.unitPrice),
      quantity: item.quantity,
      taxPercent: Number(item.taxPercent),
      taxAmount: Number(item.taxAmount),
      lineTotal: Number(item.lineTotal),
    })),
    payment: order.payment
      ? {
          id: order.payment.id,
          status: order.payment.status,
          method: order.payment.method,
          amount: Number(order.payment.amount),
          upiTransactionRef: order.payment.upiTransactionRef,
          proofUrl: order.payment.proofUrl,
          submittedAt: order.payment.submittedAt,
          verifiedAt: order.payment.verifiedAt,
          rejectionReason: order.payment.rejectionReason,
        }
      : null,
    delivery: order.delivery
      ? {
          id: order.delivery.id,
          method: order.delivery.method,
          status: order.delivery.status,
          trackingNote: order.delivery.trackingNote,
          deliveredAt: order.delivery.deliveredAt,
        }
      : null,
    history: order.history.map((entry) => ({
      id: entry.id,
      status: entry.status,
      note: entry.note,
      createdAt: entry.createdAt,
    })),
    upi: await upiDetails(order),
  };
}

type CheckoutLine = {
  productId: string;
  product: { id: string; name: string; sku: string | null; trackInventory: boolean; imageUrl: string | null };
  quantity: number;
  unitPrice: number;
  taxPercent: number;
  taxAmount: number;
  lineTotal: number;
};

/** Builds the priced order from the cart. Prices and fees always come from the database. */
async function buildCheckout(userId: string, deliveryMethod: 'DELIVERY' | 'PICKUP', couponCode?: string | null) {
  const cart = await prisma.cart.findUnique({ where: { userId }, include: cartInclude });
  if (!cart || cart.items.length === 0) throw AppError.badRequest('Your cart is empty');

  const available = cart.items.filter((item) => lineAvailable(item));
  if (available.length !== cart.items.length) {
    throw AppError.badRequest('Some items are no longer available. Remove them from the cart to continue.');
  }
  const unavailable = available.find(
    (item) => item.product.trackInventory && item.quantity > item.product.stockQuantity,
  );
  if (unavailable) {
    throw AppError.badRequest(
      `Only ${unavailable.product.stockQuantity} of ${unavailable.product.name} left in stock`,
    );
  }

  const shop = available[0]!.product.shop;
  if (deliveryMethod === 'DELIVERY' && !shop.deliveryEnabled) {
    throw AppError.badRequest('This shop does not deliver. Choose pickup.');
  }
  if (deliveryMethod === 'PICKUP' && !shop.pickupEnabled) {
    throw AppError.badRequest('This shop does not offer pickup. Choose delivery.');
  }

  const lines: CheckoutLine[] = available.map((item) => {
    const totals = lineTotals(item);
    return {
      productId: item.product.id,
      product: {
        id: item.product.id,
        name: item.product.name,
        sku: null,
        trackInventory: item.product.trackInventory,
        imageUrl: item.product.images[0]?.url ?? null,
      },
      quantity: item.quantity,
      unitPrice: totals.unitPrice,
      taxPercent: Number(item.product.taxPercent),
      taxAmount: totals.taxAmount,
      lineTotal: totals.lineTotal,
    };
  });

  const totals = cartTotals(cart);
  const couponResult = couponCode ? await couponService.resolve(shop.id, couponCode, totals.subtotal) : null;
  const discountTotal = couponResult?.discount ?? 0;
  const deliveryFee = deliveryMethod === 'DELIVERY' ? round2(Number(shop.deliveryFee)) : 0;
  const total = round2(totals.subtotal + totals.taxTotal - discountTotal + deliveryFee);
  const minOrderAmount = Number(shop.minOrderAmount);

  return {
    cart,
    shop,
    lines,
    deliveryMethod,
    subtotal: totals.subtotal,
    taxTotal: totals.taxTotal,
    discountTotal,
    coupon: couponResult
      ? { id: couponResult.coupon.id, code: couponResult.coupon.code, maxUses: couponResult.coupon.maxUses }
      : null,
    deliveryFee,
    total,
    minOrderAmount,
    minOrderShortfall: Math.max(0, round2(minOrderAmount - totals.subtotal)),
  };
}

async function restoreStock(tx: Prisma.TransactionClient, orderId: string) {
  const items = await tx.orderItem.findMany({
    where: { orderId, productId: { not: null } },
    select: { productId: true, quantity: true },
  });
  for (const item of items) {
    if (!item.productId) continue;
    const product = await tx.product.findUnique({
      where: { id: item.productId },
      select: { trackInventory: true },
    });
    if (product?.trackInventory) {
      await tx.product.update({
        where: { id: item.productId },
        data: { stockQuantity: { increment: item.quantity } },
      });
    }
  }
}

async function findCustomerOrder(userId: string, orderId: string) {
  const order = await prisma.order.findFirst({
    where: { id: orderId, customerId: userId },
    include: orderInclude,
  });
  if (!order) throw AppError.notFound('Order not found');
  return order;
}

async function findOwnerOrder(userId: string, orderId: string) {
  // Owners pass; staff need an accepted MANAGER or ORDER_MANAGER membership.
  const access = await shopService.requireShopRole(userId, ['MANAGER', 'ORDER_MANAGER']);
  const order = await prisma.order.findFirst({
    where: { id: orderId, shopId: access.shop.id },
    include: orderInclude,
  });
  if (!order) throw AppError.notFound('Order not found');
  return order;
}

export const orderService = {
  async getCart(userId: string) {
    return cartService.get(userId);
  },

  /** Quote for the checkout page. The client never sends prices. */
  async checkoutSummary(userId: string, deliveryMethod: 'DELIVERY' | 'PICKUP', couponCode?: string | null) {
    const quote = await buildCheckout(userId, deliveryMethod, couponCode);
    return {
      shop: {
        id: quote.shop.id,
        name: quote.shop.name,
        slug: quote.shop.slug,
        deliveryEnabled: quote.shop.deliveryEnabled,
        pickupEnabled: quote.shop.pickupEnabled,
        deliveryFee: Number(quote.shop.deliveryFee),
        minOrderAmount: quote.minOrderAmount,
      },
      items: quote.lines.map((line) => ({
        productId: line.productId,
        name: line.product.name,
        imageUrl: line.product.imageUrl,
        quantity: line.quantity,
        unitPrice: line.unitPrice,
        lineTotal: line.lineTotal,
      })),
      deliveryMethod,
      subtotal: quote.subtotal,
      taxTotal: quote.taxTotal,
      discountTotal: quote.discountTotal,
      couponCode: quote.coupon?.code ?? null,
      deliveryFee: quote.deliveryFee,
      total: quote.total,
      minOrderAmount: quote.minOrderAmount,
      minOrderShortfall: quote.minOrderShortfall,
    };
  },

  /** Creates the order, its items, payment row and delivery row in one transaction. */
  async checkout(userId: string, input: CheckoutInput, context: { ip?: string; userAgent?: string }) {
    const quote = await buildCheckout(userId, input.deliveryMethod, input.couponCode);

    if (quote.minOrderShortfall > 0) {
      throw AppError.badRequest(`This shop needs a minimum order of ${quote.minOrderAmount.toFixed(2)}`);
    }

    const orderId = await prisma.$transaction(async (tx) => {
      const orderNumber = await nextOrderNumber(tx);

      if (quote.coupon) {
        const claimed = await tx.coupon.updateMany({
          where: { id: quote.coupon.id, isActive: true, ...(quote.coupon.maxUses !== null ? { usedCount: { lt: quote.coupon.maxUses } } : {}) },
          data: { usedCount: { increment: 1 } },
        });
        if (claimed.count === 0) throw AppError.conflict('This coupon is no longer valid');
      }

      for (const line of quote.lines) {
        if (!line.product.trackInventory) continue;
        const updated = await tx.product.updateMany({
          where: { id: line.productId, stockQuantity: { gte: line.quantity } },
          data: { stockQuantity: { decrement: line.quantity } },
        });
        if (updated.count === 0) {
          throw AppError.conflict(`${line.product.name} sold out while you were checking out. Try again.`);
        }
      }

      const created = await tx.order.create({
        data: {
          orderNumber,
          customerId: userId,
          shopId: quote.shop.id,
          status: 'PENDING',
          paymentStatus: 'UNPAID',
          deliveryMethod: quote.deliveryMethod,
          subtotal: quote.subtotal,
          taxTotal: quote.taxTotal,
          discountTotal: quote.discountTotal,
          couponId: quote.coupon?.id ?? null,
          deliveryFee: quote.deliveryFee,
          total: quote.total,
          customerNote: input.customerNote ?? null,
          deliveryAddress:
            quote.deliveryMethod === 'DELIVERY' && input.deliveryAddress
              ? (input.deliveryAddress as Prisma.InputJsonValue)
              : Prisma.DbNull,
          items: {
            create: quote.lines.map((line) => ({
              productId: line.productId,
              productName: line.product.name,
              productSku: line.product.sku,
              imageUrl: line.product.imageUrl,
              unitPrice: line.unitPrice,
              quantity: line.quantity,
              taxPercent: line.taxPercent,
              taxAmount: line.taxAmount,
              lineTotal: line.lineTotal,
            })),
          },
          history: {
            create: { status: 'PENDING', note: 'Order placed', changedById: userId },
          },
          payment: {
            create: { shopId: quote.shop.id, amount: quote.total, method: 'UPI', status: 'UNPAID' },
          },
          ...(quote.deliveryMethod === 'DELIVERY'
            ? { delivery: { create: { shopId: quote.shop.id, method: 'DELIVERY', status: 'PENDING' } } }
            : {}),
        },
        select: { id: true },
      });

      await tx.cartItem.deleteMany({ where: { cart: { userId } } });
      await tx.cart.updateMany({ where: { userId }, data: { shopId: null } });

      return created.id;
    });

    await recordAudit({
      actorId: userId,
      shopId: quote.shop.id,
      action: 'order.create',
      entityType: 'Order',
      entityId: orderId,
      metadata: { total: quote.total, deliveryMethod: quote.deliveryMethod },
      ip: context.ip,
      userAgent: context.userAgent,
    });

    const created = await findCustomerOrder(userId, orderId);
    await notificationService.notify({
      userIds: await notificationService.shopRecipients(quote.shop.id),
      type: 'order.new',
      title: 'New order',
      body: `${created.orderNumber} · ₹${Number(created.total).toFixed(2)} from ${created.customer.fullName}`,
      data: { orderId: created.id, shopId: quote.shop.id },
      push: {
        title: 'New order',
        body: `${created.orderNumber} · ₹${Number(created.total).toFixed(2)}`,
        url: `/dashboard/orders/${created.id}`,
      },
    });
    emitToShop(quote.shop.id, 'order:update', { orderId: created.id, status: 'PENDING' });

    // Email the owner so a new order is not missed when the dashboard is closed.
    const owner = await prisma.shop.findUnique({
      where: { id: quote.shop.id },
      select: { name: true, owner: { select: { email: true, fullName: true } } },
    });
    if (owner?.owner.email) {
      const base = env.PUBLIC_WEB_URL.replace(/\/+$/, '');
      await emailService.sendSafe({
        to: owner.owner.email,
        subject: `New order ${created.orderNumber} at ${owner.name}`,
        text: `Hi ${owner.owner.fullName},\n\n${created.customer.fullName} placed a new order.\nOrder: ${created.orderNumber}\nTotal: \u20b9${Number(created.total).toFixed(2)}\nItems: ${created.items.length}\n\nOpen the order: ${base}/dashboard/orders/${created.id}\n\nKeep the DukaanHub dashboard open to hear the new-order sound and get browser alerts.`,
      });
    }

    return serializeOrder(created);
  },

  async listCustomerOrders(userId: string, query: OrderListQuery) {
    const where: Prisma.OrderWhereInput = {
      customerId: userId,
      ...(query.status ? { status: query.status } : {}),
      ...(query.paymentStatus ? { paymentStatus: query.paymentStatus } : {}),
    };

    const [total, orders] = await Promise.all([
      prisma.order.count({ where }),
      prisma.order.findMany({
        where,
        include: orderInclude,
        orderBy: { createdAt: 'desc' },
        skip: (query.page - 1) * query.perPage,
        take: query.perPage,
      }),
    ]);

    return {
      items: await Promise.all(orders.map((order) => serializeOrder(order))),
      pagination: buildPaginationMeta(query.page, query.perPage, total),
    };
  },

  async getCustomerOrder(userId: string, orderId: string) {
    return serializeOrder(await findCustomerOrder(userId, orderId));
  },

  /** A customer may cancel only before the shop accepts the order. */
  async cancelByCustomer(
    userId: string,
    orderId: string,
    reason: string | null | undefined,
    context: { ip?: string; userAgent?: string },
  ) {
    const order = await findCustomerOrder(userId, orderId);
    if (order.status !== 'PENDING') {
      throw AppError.badRequest('This order is already in progress. Contact the shop to cancel it.');
    }

    await prisma.$transaction(async (tx) => {
      await restoreStock(tx, order.id);
      await tx.order.update({
        where: { id: order.id },
        data: {
          status: 'CANCELLED',
          cancelledAt: new Date(),
          cancelReason: reason?.slice(0, 300) ?? 'Cancelled by the customer',
        },
      });
      await tx.orderStatusHistory.create({
        data: { orderId: order.id, status: 'CANCELLED', note: reason ?? 'Cancelled by the customer', changedById: userId },
      });
    });

    await recordAudit({
      actorId: userId,
      shopId: order.shopId,
      action: 'order.cancel.customer',
      entityType: 'Order',
      entityId: order.id,
      ip: context.ip,
      userAgent: context.userAgent,
    });

    await notificationService.notify({
      userIds: await notificationService.shopRecipients(order.shopId),
      type: 'order.cancelled',
      title: 'Order cancelled by the customer',
      body: `${order.orderNumber} · ${order.customer.fullName}`,
      data: { orderId: order.id, shopId: order.shopId },
      push: { title: 'Order cancelled', body: order.orderNumber, url: `/dashboard/orders/${order.id}` },
    });
    emitToShop(order.shopId, 'order:update', { orderId: order.id, status: 'CANCELLED' });

    return serializeOrder(await findCustomerOrder(userId, orderId));
  },

  /** Ownership and payment state are checked before the proof file is stored. */
  async preparePaymentProof(userId: string, orderId: string) {
    const order = await findCustomerOrder(userId, orderId);
    if (!order.payment) throw AppError.badRequest('This order has no payment record');
    if (terminalStatuses.includes(order.status)) throw AppError.badRequest('This order is closed');
    if (order.payment.status === 'PAID') throw AppError.conflict('This order is already paid');
    if (order.payment.status === 'VERIFICATION_PENDING') {
      throw AppError.conflict('The shop is already checking your payment');
    }
    return order;
  },

  async attachPaymentProof(
    userId: string,
    orderId: string,
    proofUrl: string,
    input: PaymentProofInput,
    context: { ip?: string; userAgent?: string },
  ) {
    const order = await this.preparePaymentProof(userId, orderId);

    await prisma.$transaction(async (tx) => {
      await tx.payment.update({
        where: { orderId: order.id },
        data: {
          proofUrl,
          upiTransactionRef: input.upiTransactionRef ?? null,
          status: 'VERIFICATION_PENDING',
          submittedAt: new Date(),
          rejectionReason: null,
        },
      });
      await tx.order.update({ where: { id: order.id }, data: { paymentStatus: 'VERIFICATION_PENDING' } });
      await tx.orderStatusHistory.create({
        data: {
          orderId: order.id,
          status: order.status,
          note: 'Payment proof uploaded. Waiting for the shop to check it.',
          changedById: userId,
        },
      });
    });

    await recordAudit({
      actorId: userId,
      shopId: order.shopId,
      action: 'order.payment.submit',
      entityType: 'Payment',
      entityId: order.payment?.id,
      metadata: { transactionRef: input.upiTransactionRef ?? null },
      ip: context.ip,
      userAgent: context.userAgent,
    });

    await notificationService.notify({
      userIds: await notificationService.shopRecipients(order.shopId),
      type: 'order.payment.proof',
      title: 'Payment proof to check',
      body: `${order.customer.fullName} sent a payment proof for ${order.orderNumber}.`,
      data: { orderId: order.id, shopId: order.shopId },
      push: { title: 'Payment proof to check', body: order.orderNumber, url: `/dashboard/orders/${order.id}` },
    });
    emitToShop(order.shopId, 'order:update', { orderId: order.id, status: order.status });

    return serializeOrder(await findCustomerOrder(userId, orderId));
  },

  async listOwnerOrders(userId: string, query: OrderListQuery) {
    const access = await shopService.requireShopRole(userId, ['MANAGER', 'ORDER_MANAGER']);
    const shopId = access.shop.id;
    const where: Prisma.OrderWhereInput = {
      shopId,
      ...(query.status ? { status: query.status } : {}),
      ...(query.paymentStatus ? { paymentStatus: query.paymentStatus } : {}),
    };

    const [total, orders] = await Promise.all([
      prisma.order.count({ where }),
      prisma.order.findMany({
        where,
        include: orderInclude,
        orderBy: { createdAt: 'desc' },
        skip: (query.page - 1) * query.perPage,
        take: query.perPage,
      }),
    ]);

    return {
      items: await Promise.all(orders.map((order) => serializeOrder(order))),
      pagination: buildPaginationMeta(query.page, query.perPage, total),
    };
  },

  async getOwnerOrder(userId: string, orderId: string) {
    return serializeOrder(await findOwnerOrder(userId, orderId));
  },

  async updateStatus(
    userId: string,
    orderId: string,
    input: UpdateOrderStatusInput,
    context: { ip?: string; userAgent?: string },
  ) {
    const order = await findOwnerOrder(userId, orderId);
    const next = input.status;

    if (!transitions[order.status].includes(next)) {
      throw AppError.badRequest(`An order that is ${order.status.toLowerCase().replace(/_/g, ' ')} cannot change to ${next.toLowerCase().replace(/_/g, ' ')}`);
    }
    if (next === 'OUT_FOR_DELIVERY' && order.deliveryMethod !== 'DELIVERY') {
      throw AppError.badRequest('This is a pickup order');
    }
    if (next === 'READY_FOR_PICKUP' && order.deliveryMethod !== 'PICKUP') {
      throw AppError.badRequest('This is a delivery order');
    }
    if (next === 'REJECTED' && !input.reason) {
      throw AppError.badRequest('Say why you cannot accept this order');
    }

    await prisma.$transaction(async (tx) => {
      if (terminalStatuses.includes(next)) await restoreStock(tx, order.id);

      await tx.order.update({
        where: { id: order.id },
        data: {
          status: next,
          ...(next === 'ACCEPTED' ? { acceptedAt: new Date() } : {}),
          ...(next === 'DELIVERED' ? { completedAt: new Date() } : {}),
          ...(next === 'CANCELLED' || next === 'REJECTED'
            ? { cancelledAt: new Date(), cancelReason: input.reason ?? input.note ?? null }
            : {}),
        },
      });

      if (order.delivery) {
        if (next === 'OUT_FOR_DELIVERY') {
          await tx.delivery.update({ where: { orderId: order.id }, data: { status: 'OUT_FOR_DELIVERY' } });
        }
        if (next === 'DELIVERED') {
          await tx.delivery.update({
            where: { orderId: order.id },
            data: { status: 'DELIVERED', deliveredAt: new Date() },
          });
        }
        if (terminalStatuses.includes(next)) {
          await tx.delivery.update({ where: { orderId: order.id }, data: { status: 'FAILED' } });
        }
      }

      await tx.orderStatusHistory.create({
        data: {
          orderId: order.id,
          status: next,
          note: input.note ?? input.reason ?? null,
          changedById: userId,
        },
      });
    });

    await recordAudit({
      actorId: userId,
      shopId: order.shopId,
      action: 'order.status',
      entityType: 'Order',
      entityId: order.id,
      metadata: { from: order.status, to: next },
      ip: context.ip,
      userAgent: context.userAgent,
    });

    await notificationService.notify({
      userIds: [order.customerId],
      type: 'order.status',
      title: `Order ${next.toLowerCase().replace(/_/g, ' ')}`,
      body: `${order.orderNumber} at ${order.shop.name}.`,
      data: { orderId: order.id },
      push: {
        title: 'Order update',
        body: `${order.orderNumber} is ${next.toLowerCase().replace(/_/g, ' ')}`,
        url: `/orders/${order.id}`,
      },
    });
    emitToShop(order.shopId, 'order:update', { orderId: order.id, status: next });

    return serializeOrder(await findOwnerOrder(userId, orderId));
  },

  async verifyPayment(
    userId: string,
    orderId: string,
    note: string | null | undefined,
    context: { ip?: string; userAgent?: string },
  ) {
    const order = await findOwnerOrder(userId, orderId);
    if (!order.payment) throw AppError.badRequest('This order has no payment record');
    if (order.payment.status !== 'VERIFICATION_PENDING') {
      throw AppError.badRequest('There is no payment waiting for a check');
    }

    await prisma.$transaction(async (tx) => {
      await tx.payment.update({
        where: { orderId: order.id },
        data: { status: 'PAID', verifiedAt: new Date(), verifiedById: userId, rejectionReason: null },
      });
      await tx.order.update({ where: { id: order.id }, data: { paymentStatus: 'PAID' } });
      await tx.orderStatusHistory.create({
        data: { orderId: order.id, status: order.status, note: note ?? 'Payment checked and marked paid', changedById: userId },
      });
    });

    await recordAudit({
      actorId: userId,
      shopId: order.shopId,
      action: 'order.payment.verify',
      entityType: 'Payment',
      entityId: order.payment.id,
      ip: context.ip,
      userAgent: context.userAgent,
    });

    await notificationService.notify({
      userIds: [order.customerId],
      type: 'order.payment.paid',
      title: 'Payment confirmed',
      body: `${order.shop.name} confirmed your payment for ${order.orderNumber}.`,
      data: { orderId: order.id },
      push: { title: 'Payment confirmed', body: order.orderNumber, url: `/orders/${order.id}` },
    });

    return serializeOrder(await findOwnerOrder(userId, orderId));
  },

  async rejectPayment(
    userId: string,
    orderId: string,
    reason: string,
    context: { ip?: string; userAgent?: string },
  ) {
    const order = await findOwnerOrder(userId, orderId);
    if (!order.payment) throw AppError.badRequest('This order has no payment record');
    if (order.payment.status !== 'VERIFICATION_PENDING') {
      throw AppError.badRequest('There is no payment waiting for a check');
    }

    await prisma.$transaction(async (tx) => {
      await tx.payment.update({
        where: { orderId: order.id },
        data: { status: 'REJECTED', rejectionReason: reason, verifiedAt: new Date(), verifiedById: userId },
      });
      await tx.order.update({ where: { id: order.id }, data: { paymentStatus: 'REJECTED' } });
      await tx.orderStatusHistory.create({
        data: { orderId: order.id, status: order.status, note: `Payment not accepted: ${reason}`, changedById: userId },
      });
    });

    await recordAudit({
      actorId: userId,
      shopId: order.shopId,
      action: 'order.payment.reject',
      entityType: 'Payment',
      entityId: order.payment.id,
      metadata: { reason },
      ip: context.ip,
      userAgent: context.userAgent,
    });

    await notificationService.notify({
      userIds: [order.customerId],
      type: 'order.payment.rejected',
      title: 'Payment not accepted',
      body: `${order.shop.name}: ${reason}`,
      data: { orderId: order.id },
      push: { title: 'Payment not accepted', body: reason, url: `/orders/${order.id}` },
    });

    return serializeOrder(await findOwnerOrder(userId, orderId));
  },

};
