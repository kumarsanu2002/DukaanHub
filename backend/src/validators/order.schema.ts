import { z } from 'zod';

export const addCartItemSchema = z.object({
  productId: z.string().min(1).max(64),
  quantity: z.number().int().min(1).max(99).default(1),
});

export const updateCartItemSchema = z.object({
  quantity: z.number().int().min(0).max(99),
});

const deliveryAddressSchema = z.object({
  recipientName: z.string().trim().min(2, 'Enter the name of the person who receives the order').max(120),
  phone: z.string().trim().regex(/^[0-9+\-\s]{7,20}$/, 'Enter a valid phone number'),
  line1: z.string().trim().min(3, 'Enter the delivery address').max(200),
  line2: z.string().trim().max(200).optional().nullable(),
  city: z.string().trim().min(2, 'Enter the city').max(80),
  state: z.string().trim().min(2, 'Enter the state').max(80),
  postalCode: z.string().trim().regex(/^[0-9]{5,6}$/, 'Enter a valid postal code'),
});

export const checkoutSchema = z
  .object({
    deliveryMethod: z.enum(['DELIVERY', 'PICKUP']).default('PICKUP'),
    deliveryAddress: deliveryAddressSchema.optional().nullable(),
    customerNote: z.string().trim().max(500).optional().nullable(),
    couponCode: z.string().trim().max(32).optional().nullable(),
  })
  .refine((value) => value.deliveryMethod !== 'DELIVERY' || Boolean(value.deliveryAddress), {
    message: 'Add a delivery address for a delivery order',
    path: ['deliveryAddress'],
  });

export const checkoutSummaryQuerySchema = z.object({
  deliveryMethod: z.enum(['DELIVERY', 'PICKUP']).default('PICKUP'),
  couponCode: z.string().trim().max(32).optional(),
});

export const orderStatusValues = [
  'PENDING',
  'ACCEPTED',
  'REJECTED',
  'PREPARING',
  'READY_FOR_PICKUP',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
  'CANCELLED',
] as const;

export const orderListQuerySchema = z.object({
  status: z.enum(orderStatusValues).optional(),
  paymentStatus: z.enum(['UNPAID', 'VERIFICATION_PENDING', 'PAID', 'REJECTED', 'REFUNDED']).optional(),
  page: z.coerce.number().int().min(1).default(1),
  perPage: z.coerce.number().int().min(1).max(50).default(10),
});

export const updateOrderStatusSchema = z.object({
  status: z.enum([
    'ACCEPTED',
    'REJECTED',
    'PREPARING',
    'READY_FOR_PICKUP',
    'OUT_FOR_DELIVERY',
    'DELIVERED',
    'CANCELLED',
  ]),
  note: z.string().trim().max(300).optional().nullable(),
  reason: z.string().trim().max(300).optional().nullable(),
});

export const cancelOrderSchema = z.object({
  reason: z.string().trim().max(300).optional().nullable(),
});

export const paymentProofSchema = z.object({
  upiTransactionRef: z
    .string()
    .trim()
    .min(4, 'Enter the UPI reference from your payment app')
    .max(64)
    .optional()
    .nullable(),
});

export const rejectPaymentSchema = z.object({
  reason: z.string().trim().min(3, 'Say why the payment is not accepted').max(300),
});

export type AddCartItemInput = z.infer<typeof addCartItemSchema>;
export type UpdateCartItemInput = z.infer<typeof updateCartItemSchema>;
export type CheckoutInput = z.infer<typeof checkoutSchema>;
export type OrderListQuery = z.infer<typeof orderListQuerySchema>;
export type UpdateOrderStatusInput = z.infer<typeof updateOrderStatusSchema>;
export type PaymentProofInput = z.infer<typeof paymentProofSchema>;
