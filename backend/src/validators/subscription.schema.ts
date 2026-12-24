import { z } from 'zod';

export const razorpayOrderSchema = z.object({
  planId: z.string().min(1).max(64),
});

export type RazorpayOrderInput = z.infer<typeof razorpayOrderSchema>;

export const razorpayVerifySchema = z.object({
  razorpayOrderId: z.string().min(5).max(100),
  razorpayPaymentId: z.string().min(5).max(100),
  razorpaySignature: z.string().regex(/^[a-fA-F0-9]{64}$/, 'Invalid payment signature'),
});

export type RazorpayVerifyInput = z.infer<typeof razorpayVerifySchema>;

export const rejectSubscriptionSchema = z.object({
  reason: z.string().trim().min(3, 'Add a short reason').max(300),
});

export const subscriptionListQuerySchema = z.object({
  status: z.enum(['PENDING', 'APPROVED', 'REJECTED', 'CANCELLED']).optional(),
  page: z.string().optional(),
  perPage: z.string().optional(),
});

export const adminShopFlagsSchema = z
  .object({
    isFeatured: z.boolean().optional(),
    isVerified: z.boolean().optional(),
  })
  .refine((value) => value.isFeatured !== undefined || value.isVerified !== undefined, {
    message: 'Nothing to change',
  });
