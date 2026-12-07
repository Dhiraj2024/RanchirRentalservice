import { z } from 'zod';
import {
  customerDetailsSchema,
  dateStringSchema,
  emailSchema,
  mobileSchema,
  objectIdSchema
} from './common.schema.js';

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

export const createBookingSchema = z
  .object({
    propertyId: objectIdSchema,
    checkIn: dateStringSchema,
    checkOut: dateStringSchema,
    customer: customerDetailsSchema.optional()
  })
  .refine((d) => d.checkOut >= d.checkIn, {
    message: 'Check-out date cannot be before check-in date',
    path: ['checkOut']
  });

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

export const adminOfflineBookingSchema = z
  .object({
    userId: objectIdSchema.optional().or(z.literal('')),
    propertyId: objectIdSchema,
    additionalPropertyIds: z.array(objectIdSchema).optional().default([]),
    checkIn: dateStringSchema,
    checkOut: dateStringSchema,
    status: z.enum(['PENDING', 'BOOKED']).optional().default('BOOKED'),
    customer: z.object({
      name: z.string().trim().min(2, 'Customer name is required').max(100),
      email: emailSchema.optional().or(z.literal('')),
      mobile: mobileSchema,
      peopleCount: z.coerce.number().int().min(1).max(20).default(1),
      notes: z.string().trim().max(500).optional().default('')
    }),
    offlinePayment: z
      .object({
        method: z.enum(['NONE', 'CASH', 'ONLINE_UPI', 'BANK_TRANSFER']).default('CASH'),
        amountPaid: z.coerce.number().min(0).default(0),
        status: z.enum(['PENDING', 'PAID']).default('PAID'),
        reference: z.string().trim().max(120).optional().default('')
      })
      .optional()
  })
  .refine((d) => d.checkOut >= d.checkIn, {
    message: 'Check-out date cannot be before check-in date',
    path: ['checkOut']
  });
