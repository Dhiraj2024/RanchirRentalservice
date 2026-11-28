import { z } from 'zod';
import { utrSchema } from './common.schema.js';

export const submitUtrSchema = z.object({
  utr: utrSchema
});

export const rejectPaymentSchema = z.object({
  reason: z.string().trim().min(3, 'Rejection reason is required').max(300)
});

export const resolveDuplicateUtrSchema = z.object({
  utr: utrSchema,
  reason: z.string().trim().min(5, 'Audit reason is required').max(500)
});
