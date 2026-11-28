import { z } from 'zod';
import { dateStringSchema, objectIdSchema } from './common.schema.js';

export const bookingQuoteSchema = z
  .object({
    propertyId: objectIdSchema,
    checkIn: dateStringSchema,
    checkOut: dateStringSchema
  })
  .refine((d) => d.checkOut >= d.checkIn, {
    message: 'Check-out date cannot be before check-in date',
    path: ['checkOut']
  });

export const createBookingSchema = bookingQuoteSchema;

export const cancelBookingSchema = z.object({
  reason: z.string().trim().min(3, 'Please provide a cancellation reason').max(500)
});

export const refundRequestSchema = z.object({
  notes: z.string().trim().min(3, 'Please describe your refund request').max(500)
});

export const adminCancellationDecisionSchema = z.object({
  decision: z.enum(['APPROVED', 'DENIED']),
  createRefund: z.boolean().optional().default(true),
  adminNote: z.string().trim().max(500).optional().default('')
});

export const initiateRefundSchema = z.object({
  refundReference: z.string().trim().min(3, 'Refund reference is required').max(120),
  notes: z.string().trim().max(500).optional().default('')
});

export const completeRefundSchema = z.object({
  refundReference: z.string().trim().max(120).optional(),
  notes: z.string().trim().max(500).optional().default('')
});
