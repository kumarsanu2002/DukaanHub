import { Prisma, type DeliveryStatus } from '@prisma/client';
import { AppError } from '../lib/errors';
import { buildPaginationMeta } from '../lib/http';
import { prisma } from '../lib/prisma';
import { emitToShop } from '../lib/realtime';
import { recordAudit } from './audit.service';
import { notificationService } from './notification.service';
import { shopService } from './shop.service';
import type { AssignDeliveryInput, UpdateDeliveryInput } from '../validators/delivery.schema';

const deliveryInclude = {
  order: {
    select: {
      id: true,
      orderNumber: true,
      status: true,
      paymentStatus: true,
      total: true,
      deliveryMethod: true,
      deliveryAddress: true,
      customerNote: true,
      customer: { select: { id: true, fullName: true, phone: true, email: true } },
      items: { select: { productName: true, quantity: true } },
    },
  },
  assignee: {
    select: { id: true, userId: true, user: { select: { fullName: true, phone: true } } },
  },
} satisfies Prisma.DeliveryInclude;

type DeliveryWithRelations = Prisma.DeliveryGetPayload<{ include: typeof deliveryInclude }>;

function serializeDelivery(delivery: DeliveryWithRelations) {
  return {
    id: delivery.id,
    orderId: delivery.orderId,
    method: delivery.method,
    status: delivery.status,
    assigneeStaffId: delivery.assigneeStaffId,
    assigneeName: delivery.assigneeName,
    assigneePhone: delivery.assigneePhone,
    trackingNote: delivery.trackingNote,
    deliveredAt: delivery.deliveredAt,
    createdAt: delivery.createdAt,
    updatedAt: delivery.updatedAt,
    shopId: delivery.shopId,
    order: {
      id: delivery.order.id,
      orderNumber: delivery.order.orderNumber,
      status: delivery.order.status,
      paymentStatus: delivery.order.paymentStatus,
      total: Number(delivery.order.total),
      deliveryMethod: delivery.order.deliveryMethod,
      deliveryAddress: delivery.order.deliveryAddress,
      customerNote: delivery.order.customerNote,
      customer: delivery.order.customer,
      itemSummary: delivery.order.items.map((item) => `${item.productName} × ${item.quantity}`).join(', '),
    },
  };
}

const allowedMoves: Record<DeliveryStatus, DeliveryStatus[]> = {
  PENDING: ['OUT_FOR_DELIVERY', 'FAILED'],
  ASSIGNED: ['OUT_FOR_DELIVERY', 'FAILED'],
  OUT_FOR_DELIVERY: ['DELIVERED', 'FAILED'],
  DELIVERED: [],
  FAILED: [],
};

async function findDelivery(userId: string, deliveryId: string) {
  const access = await shopService.getAccessibleShop(userId);
  const delivery = await prisma.delivery.findFirst({
    where: {
      id: deliveryId,
      shopId: access.shop.id,
      ...(access.staffRole === 'DELIVERY' ? { assigneeStaffId: access.staffId } : {}),
    },
    include: deliveryInclude,
  });
  if (!delivery) throw AppError.notFound('Delivery not found');
  return { access, delivery };
}

export const deliveryService = {
  async list(
    userId: string,
    query: { page: number; perPage: number; status?: DeliveryStatus },
  ) {
    const access = await shopService.getAccessibleShop(userId);
    const where: Prisma.DeliveryWhereInput = {
      shopId: access.shop.id,
      ...(query.status ? { status: query.status } : {}),
      // A delivery rider sees only the deliveries assigned to them.
      ...(access.staffRole === 'DELIVERY' ? { assigneeStaffId: access.staffId } : {}),
    };

    const [total, rows] = await Promise.all([
      prisma.delivery.count({ where }),
      prisma.delivery.findMany({
        where,
        include: deliveryInclude,
        orderBy: { createdAt: 'desc' },
        skip: (query.page - 1) * query.perPage,
        take: query.perPage,
      }),
    ]);

    return {
      items: rows.map(serializeDelivery),
      pagination: buildPaginationMeta(query.page, query.perPage, total),
    };
  },

  async get(userId: string, deliveryId: string) {
    const { delivery } = await findDelivery(userId, deliveryId);
    return serializeDelivery(delivery);
  },

  async assign(
    userId: string,
    deliveryId: string,
    input: AssignDeliveryInput,
    context: { ip?: string; userAgent?: string },
  ) {
    const { access, delivery } = await findDelivery(userId, deliveryId);
    if (access.staffRole === 'DELIVERY') {
      throw AppError.forbidden('Delivery staff cannot assign deliveries');
    }
    if (delivery.status === 'DELIVERED' || delivery.status === 'FAILED') {
      throw AppError.badRequest('This delivery is closed');
    }

    let assigneeName = input.assigneeName?.trim() ?? null;
    let assigneePhone = input.assigneePhone?.trim() ?? null;
    let assigneeStaffId: string | null = null;
    let assigneeUserId: string | null = null;

    if (input.staffId) {
      const staff = await prisma.staff.findFirst({
        where: { id: input.staffId, shopId: access.shop.id, isActive: true, acceptedAt: { not: null } },
        include: { user: { select: { id: true, fullName: true, phone: true } } },
      });
      if (!staff) throw AppError.badRequest('This person is not active staff in your shop');
      assigneeStaffId = staff.id;
      assigneeUserId = staff.user.id;
      assigneeName = staff.user.fullName;
      assigneePhone = input.assigneePhone?.trim() || staff.user.phone;
    }

    const updated = await prisma.$transaction(async (tx) => {
      const result = await tx.delivery.update({
        where: { id: delivery.id },
        data: {
          assigneeStaffId,
          assigneeName,
          assigneePhone,
          trackingNote: input.trackingNote ?? delivery.trackingNote,
          ...(delivery.status === 'PENDING' ? { status: 'ASSIGNED' } : {}),
        },
        include: deliveryInclude,
      });
      await tx.orderStatusHistory.create({
        data: {
          orderId: delivery.orderId,
          status: delivery.order.status,
          note: `Delivery assigned to ${assigneeName ?? 'a rider'}`,
          changedById: userId,
        },
      });
      return result;
    });

    if (assigneeUserId) {
      await notificationService.notify({
        userIds: [assigneeUserId],
        type: 'delivery.assigned',
        title: 'New delivery for you',
        body: `Order ${delivery.order.orderNumber} to ${delivery.order.customer.fullName} is assigned to you.`,
        data: { orderId: delivery.orderId, deliveryId: delivery.id, shopId: access.shop.id },
        push: { title: 'New delivery', body: `Order ${delivery.order.orderNumber}`, url: '/staff/deliveries' },
      });
    }

    emitToShop(access.shop.id, 'delivery:update', { deliveryId: delivery.id, orderId: delivery.orderId });

    await recordAudit({
      actorId: userId,
      shopId: access.shop.id,
      action: 'delivery.assign',
      entityType: 'Delivery',
      entityId: delivery.id,
      metadata: { assigneeStaffId, assigneeName },
      ip: context.ip,
      userAgent: context.userAgent,
    });

    return serializeDelivery(updated);
  },

  async updateStatus(
    userId: string,
    deliveryId: string,
    input: UpdateDeliveryInput,
    context: { ip?: string; userAgent?: string },
  ) {
    const { access, delivery } = await findDelivery(userId, deliveryId);
    if (delivery.status === 'DELIVERED' || delivery.status === 'FAILED') {
      throw AppError.badRequest('This delivery is closed');
    }

    const next = input.status;
    if (next) {
      if (!allowedMoves[delivery.status].includes(next)) {
        throw AppError.badRequest(`A delivery that is ${delivery.status.toLowerCase().replace(/_/g, ' ')} cannot change to ${next.toLowerCase().replace(/_/g, ' ')}`);
      }
      if (next === 'DELIVERED' && delivery.order.status !== 'OUT_FOR_DELIVERY') {
        throw AppError.badRequest('Move the order to out for delivery first, then mark it delivered');
      }
      if (!delivery.assigneeStaffId && !delivery.assigneeName && next !== 'FAILED') {
        throw AppError.badRequest('Assign this delivery before you start it');
      }
    }

    const updated = await prisma.$transaction(async (tx) => {
      const result = await tx.delivery.update({
        where: { id: delivery.id },
        data: {
          ...(next ? { status: next } : {}),
          ...(input.trackingNote !== undefined ? { trackingNote: input.trackingNote } : {}),
          ...(next === 'DELIVERED' ? { deliveredAt: new Date() } : {}),
        },
        include: deliveryInclude,
      });

      // Keep the order in step with the delivery.
      if (next === 'OUT_FOR_DELIVERY' && delivery.order.status !== 'OUT_FOR_DELIVERY') {
        if (['ACCEPTED', 'PREPARING', 'READY_FOR_PICKUP'].includes(delivery.order.status)) {
          await tx.order.update({
            where: { id: delivery.orderId },
            data: { status: 'OUT_FOR_DELIVERY' },
          });
          await tx.orderStatusHistory.create({
            data: { orderId: delivery.orderId, status: 'OUT_FOR_DELIVERY', note: 'Delivery started', changedById: userId },
          });
        }
      }
      if (next === 'DELIVERED') {
        await tx.order.update({
          where: { id: delivery.orderId },
          data: { status: 'DELIVERED', completedAt: new Date() },
        });
        await tx.orderStatusHistory.create({
          data: { orderId: delivery.orderId, status: 'DELIVERED', note: 'Delivered', changedById: userId },
        });
      }
      if (next === 'FAILED') {
        await tx.orderStatusHistory.create({
          data: { orderId: delivery.orderId, status: delivery.order.status, note: input.trackingNote ?? 'Delivery attempt failed', changedById: userId },
        });
      }

      return result;
    });

    if (next) {
      await notificationService.notify({
        userIds: [delivery.order.customer.id],
        type: `delivery.${next.toLowerCase()}`,
        title:
          next === 'DELIVERED'
            ? 'Your order was delivered'
            : next === 'OUT_FOR_DELIVERY'
              ? 'Your order is on the way'
              : 'A delivery attempt failed',
        body: `Order ${delivery.order.orderNumber} from ${access.shop.name}.`,
        data: { orderId: delivery.orderId, deliveryId: delivery.id },
        push: {
          title: next === 'OUT_FOR_DELIVERY' ? 'Order on the way' : 'Order update',
          body: delivery.order.orderNumber,
          url: `/orders/${delivery.orderId}`,
        },
      });
    }

    emitToShop(access.shop.id, 'delivery:update', { deliveryId: delivery.id, orderId: delivery.orderId });

    await recordAudit({
      actorId: userId,
      shopId: access.shop.id,
      action: 'delivery.update',
      entityType: 'Delivery',
      entityId: delivery.id,
      metadata: { status: next ?? delivery.status },
      ip: context.ip,
      userAgent: context.userAgent,
    });

    return serializeDelivery(updated);
  },
};
