import { z } from 'zod';

export const assignDeliverySchema = z
  .object({
    staffId: z.string().min(1).max(64).optional().nullable(),
    assigneeName: z.string().trim().min(2).max(120).optional().nullable(),
    assigneePhone: z
      .string()
      .trim()
      .regex(/^[0-9+\-\s]{7,20}$/, 'Enter a valid phone number')
      .optional()
      .nullable(),
    trackingNote: z.string().trim().max(300).optional().nullable(),
  })
  .refine((value) => Boolean(value.staffId) || Boolean(value.assigneeName), {
    message: 'Choose a staff member or enter a rider name',
    path: ['staffId'],
  });

export const updateDeliverySchema = z
  .object({
    status: z.enum(['OUT_FOR_DELIVERY', 'DELIVERED', 'FAILED']).optional(),
    trackingNote: z.string().trim().max(300).optional().nullable(),
  })
  .refine((value) => value.status !== undefined || value.trackingNote !== undefined, {
    message: 'Send a status or a note',
  });

export const deliveryQuerySchema = z.object({
  status: z.enum(['PENDING', 'ASSIGNED', 'OUT_FOR_DELIVERY', 'DELIVERED', 'FAILED']).optional(),
  page: z.coerce.number().int().min(1).default(1),
  perPage: z.coerce.number().int().min(1).max(50).default(10),
});

export const notificationQuerySchema = z.object({
  unreadOnly: z.enum(['true', 'false']).default('false'),
  page: z.coerce.number().int().min(1).default(1),
  perPage: z.coerce.number().int().min(1).max(50).default(20),
});

export const pushSubscribeSchema = z.object({
  endpoint: z.string().url().max(1000),
  keys: z.object({
    p256dh: z.string().min(1).max(300),
    auth: z.string().min(1).max(120),
  }),
});

export type AssignDeliveryInput = z.infer<typeof assignDeliverySchema>;
export type UpdateDeliveryInput = z.infer<typeof updateDeliverySchema>;
