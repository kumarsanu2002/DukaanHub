import { z } from 'zod';

const codeSchema = z
  .string()
  .trim()
  .min(3, 'Use at least 3 characters')
  .max(24, 'Use at most 24 characters')
  .transform((value) => value.toUpperCase())
  .refine((value) => /^[A-Z0-9_-]+$/.test(value), 'Use only letters, numbers, - and _');

const dateSchema = z.string().datetime({ offset: true, message: 'Use an ISO date and time' }).nullable().optional();

const baseFields = {
  code: codeSchema,
  type: z.enum(['PERCENT', 'FIXED']),
  value: z.number().positive('Enter a discount value').max(100000),
  minOrderAmount: z.number().min(0).max(1000000).nullable().optional(),
  maxUses: z.number().int().min(1).max(100000).nullable().optional(),
  startsAt: dateSchema,
  endsAt: dateSchema,
  isActive: z.boolean().optional(),
};

export const createCouponSchema = z
  .object(baseFields)
  .refine((value) => value.type !== 'PERCENT' || value.value <= 100, {
    message: 'A percentage discount cannot be more than 100',
    path: ['value'],
  })
  .refine((value) => !value.startsAt || !value.endsAt || new Date(value.startsAt) < new Date(value.endsAt), {
    message: 'The end date must be after the start date',
    path: ['endsAt'],
  });

export const updateCouponSchema = z
  .object(baseFields)
  .partial()
  .refine((value) => value.type !== 'PERCENT' || value.value === undefined || value.value <= 100, {
    message: 'A percentage discount cannot be more than 100',
    path: ['value'],
  });

export type CouponInput = z.infer<typeof createCouponSchema>;
export type UpdateCouponInput = z.infer<typeof updateCouponSchema>;
