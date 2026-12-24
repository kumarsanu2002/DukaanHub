import type { Order, OrderStatus, PaymentStatus } from '@/types/api';

export const orderStatusLabel: Record<OrderStatus, string> = {
  PENDING: 'New order',
  ACCEPTED: 'Accepted',
  REJECTED: 'Rejected',
  PREPARING: 'Preparing',
  READY_FOR_PICKUP: 'Ready for pickup',
  OUT_FOR_DELIVERY: 'Out for delivery',
  DELIVERED: 'Delivered',
  CANCELLED: 'Cancelled',
};

type BadgeVariant = 'default' | 'secondary' | 'success' | 'warning' | 'destructive' | 'outline';

export const orderStatusVariant: Record<OrderStatus, BadgeVariant> = {
  PENDING: 'warning',
  ACCEPTED: 'default',
  REJECTED: 'destructive',
  PREPARING: 'default',
  READY_FOR_PICKUP: 'default',
  OUT_FOR_DELIVERY: 'default',
  DELIVERED: 'success',
  CANCELLED: 'secondary',
};

export const paymentStatusLabel: Record<PaymentStatus, string> = {
  UNPAID: 'Not paid',
  VERIFICATION_PENDING: 'Checking payment',
  PAID: 'Paid',
  REJECTED: 'Payment rejected',
  REFUNDED: 'Refunded',
};

export const paymentStatusVariant: Record<PaymentStatus, BadgeVariant> = {
  UNPAID: 'warning',
  VERIFICATION_PENDING: 'default',
  PAID: 'success',
  REJECTED: 'destructive',
  REFUNDED: 'secondary',
};

/** The moves the shop owner may make next. The API checks the same rules. */
export function ownerNextStatuses(order: Pick<Order, 'status' | 'deliveryMethod'>): OrderStatus[] {
  switch (order.status) {
    case 'PENDING':
      return ['ACCEPTED', 'REJECTED', 'CANCELLED'];
    case 'ACCEPTED':
      return ['PREPARING', order.deliveryMethod === 'DELIVERY' ? 'OUT_FOR_DELIVERY' : 'READY_FOR_PICKUP', 'CANCELLED'];
    case 'PREPARING':
      return [order.deliveryMethod === 'DELIVERY' ? 'OUT_FOR_DELIVERY' : 'READY_FOR_PICKUP', 'CANCELLED'];
    case 'READY_FOR_PICKUP':
    case 'OUT_FOR_DELIVERY':
      return ['DELIVERED', 'CANCELLED'];
    default:
      return [];
  }
}

export function isOpenOrder(status: OrderStatus) {
  return status !== 'DELIVERED' && status !== 'CANCELLED' && status !== 'REJECTED';
}
