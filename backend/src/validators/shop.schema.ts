import { z } from 'zod';

export const imageUrlSchema = z
  .string()
  .trim()
  .max(500)
  .refine((value) => value.startsWith('/uploads/') || /^https?:\/\//.test(value), 'Enter a valid image URL');

const timeSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use 24-hour time like 09:30');

const daySchema = z
  .object({ open: timeSchema, close: timeSchema })
  .refine((value) => value.open < value.close, 'Closing time must be after opening time')
  .nullable();

export const openingHoursSchema = z
  .object({
    monday: daySchema.optional(),
    tuesday: daySchema.optional(),
    wednesday: daySchema.optional(),
    thursday: daySchema.optional(),
    friday: daySchema.optional(),
    saturday: daySchema.optional(),
    sunday: daySchema.optional(),
  })
  .strict();

const uupiSchema = z
  .string()
  .trim()
  .regex(/^[a-zA-Z0-9.\-_]{2,256}@[a-zA-Z]{2,64}$/, 'Enter a valid UPI ID like shop@upi');

const optionalText = (max: number) => z.string().trim().max(max).optional().nullable();

export const createShopSchema = z.object({
  name: z.string().trim().min(2, 'Enter your shop name').max(120),
  description: z.string().trim().max(2000).optional().nullable(),
  phone: z.string().trim().regex(/^[0-9+\-\s]{7,20}$/, 'Enter a valid phone number'),
  email: z.string().trim().toLowerCase().email('Enter a valid email address').optional().nullable(),
  addressLine1: z.string().trim().min(3, 'Enter your shop address').max(200),
  addressLine2: optionalText(200),
  city: z.string().trim().min(2, 'Enter your city').max(80),
  state: optionalText(80),
  postalCode: z
    .string()
    .trim()
    .regex(/^[0-9]{5,6}$/, 'Enter a valid postal code')
    .optional()
    .nullable(),
  latitude: z.number().min(-90).max(90).optional().nullable(),
  longitude: z.number().min(-180).max(180).optional().nullable(),
  categoryIds: z
    .array(z.string().min(1).max(64))
    .min(1, 'Select at least one category')
    .max(5, 'Select up to five categories'),
  upiId: uupiSchema.optional().nullable(),
  upiName: optionalText(120),
  upiQrUrl: imageUrlSchema.optional().nullable(),
  pickupEnabled: z.boolean().default(true),
  deliveryEnabled: z.boolean().default(true),
  deliveryFee: z.number().min(0).max(5000).default(0),
  minOrderAmount: z.number().min(0).max(100000).default(0),
  logoUrl: imageUrlSchema.optional().nullable(),
  bannerUrl: imageUrlSchema.optional().nullable(),
  openingHours: openingHoursSchema.optional().nullable(),
});

export const updateShopSchema = createShopSchema.partial().extend({
  categoryIds: z.array(z.string().min(1).max(64)).min(1).max(5).optional(),
});

export const updateShopStatusSchema = z.object({
  status: z.enum(['APPROVED', 'REJECTED', 'SUSPENDED']),
  rejectionReason: z.string().trim().max(500).optional().nullable(),
});

export type CreateShopInput = z.infer<typeof createShopSchema>;
export type UpdateShopInput = z.infer<typeof updateShopSchema>;
