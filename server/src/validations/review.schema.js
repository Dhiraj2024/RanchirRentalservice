import { z } from 'zod';
import { objectIdSchema } from './common.schema.js';

export const createReviewSchema = z
  .object({
    bookingId: objectIdSchema.optional(),
    visitId: objectIdSchema.optional(),
    propertyId: objectIdSchema.optional(),
    rating: z.coerce
      .number({ invalid_type_error: 'Rating must be between 1 and 5 stars' })
      .int('Rating must be a whole number of stars')
      .min(1, 'Select at least 1 star')
      .max(5, 'Maximum rating is 5 stars'),
    comment: z
      .string()
      .trim()
      .min(3, 'Review comment must be at least 3 characters')
      .max(1000, 'Review comment cannot exceed 1000 characters')
  })
  .refine(
    (d) => [Boolean(d.bookingId), Boolean(d.visitId), Boolean(d.propertyId)].filter(Boolean).length === 1,
    { message: 'Provide exactly one target: propertyId, bookingId, or visitId' }
  );

export const directPropertyReviewSchema = z.object({
  rating: z.coerce
    .number({ invalid_type_error: 'Rating must be between 1 and 5 stars' })
    .int('Rating must be a whole number of stars')
    .min(1, 'Select at least 1 star')
    .max(5, 'Maximum rating is 5 stars'),
  comment: z
    .string()
    .trim()
    .min(3, 'Review comment must be at least 3 characters')
    .max(1000, 'Review comment cannot exceed 1000 characters')
});

export const adminReviewsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(1000).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
  status: z.enum(['PENDING', 'APPROVED', 'HIDDEN', 'REJECTED']).optional(),
  rating: z.coerce.number().int().min(1).max(5).optional()
});
