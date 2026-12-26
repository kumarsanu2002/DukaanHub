import { z } from 'zod';

export const staffRoleSchema = z.enum(['MANAGER', 'ORDER_MANAGER', 'DELIVERY']);

export const inviteStaffSchema = z.object({
  email: z.string().trim().toLowerCase().email('Enter the email address they signed up with'),
  role: staffRoleSchema.default('ORDER_MANAGER'),
});

export const updateStaffSchema = z
  .object({
    role: staffRoleSchema.optional(),
    isActive: z.boolean().optional(),
  })
  .refine((value) => Object.keys(value).length > 0, { message: 'Send at least one field to change' });

export type InviteStaffInput = z.infer<typeof inviteStaffSchema>;
export type UpdateStaffInput = z.infer<typeof updateStaffSchema>;
