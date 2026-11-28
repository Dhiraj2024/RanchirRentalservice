import { z } from 'zod';
import { objectIdSchema } from './common.schema.js';

export const createReviewSchema = z
  .object({
    bookingId: objectIdSchema.optional(),
    visitId: objectIdSchema.optional(),
    rating: z.coerce.number().int().min(1).max(5),
    comment: z.string().trim().min(3, 'Comment must be at least 3 characters').max(1000)
  })
  .refine((d) => Boolean(d.bookingId) !== Boolean(d.visitId), {
    message: 'Provide either bookingId or visitId (exactly one)'
  });
