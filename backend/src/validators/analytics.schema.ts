import { z } from 'zod';

const days = z.coerce.number().int().min(1).max(365).default(30);
const limit = z.coerce.number().int().min(1).max(50).default(5);

export const analyticsQuerySchema = z.object({ days });

export const topProductsQuerySchema = z.object({ days, limit });

export const customersQuerySchema = z.object({ days, limit: z.coerce.number().int().min(1).max(50).default(10) });

export type AnalyticsQuery = z.infer<typeof analyticsQuerySchema>;
export type TopProductsQuery = z.infer<typeof topProductsQuerySchema>;
export type CustomersQuery = z.infer<typeof customersQuerySchema>;
