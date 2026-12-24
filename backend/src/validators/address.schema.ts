import { z } from 'zod';

const addressFields = {
  label: z.string().trim().min(1).max(40).optional(),
  recipientName: z.string().trim().min(2, 'Enter the name of the person who receives the order').max(120),
  phone: z.string().trim().regex(/^[0-9+\-\s]{7,20}$/, 'Enter a valid phone number'),
  line1: z.string().trim().min(3, 'Enter the address').max(200),
  line2: z.string().trim().max(200).optional().nullable(),
  city: z.string().trim().min(2, 'Enter the city').max(80),
  state: z.string().trim().min(2, 'Enter the state').max(80),
  postalCode: z.string().trim().regex(/^[0-9]{5,6}$/, 'Enter a valid postal code'),
  isDefault: z.boolean().optional(),
};

export const createAddressSchema = z.object(addressFields);
export const updateAddressSchema = z.object(addressFields).partial();

export type AddressInput = z.infer<typeof createAddressSchema>;
