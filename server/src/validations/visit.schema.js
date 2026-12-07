import { z } from 'zod';
import {
  customerDetailsSchema,
  dateStringSchema,
  emailSchema,
  mobileSchema,
  objectIdSchema
} from './common.schema.js';

export const holdVisitSchema = z.object({
  propertyId: objectIdSchema,
  date: dateStringSchema,
  slot: z.coerce.number().int().min(1).max(9),
  packageId: objectIdSchema.optional(),
  existingVisitPaymentId: objectIdSchema.optional(),
  customer: z.object({
    name: z.string().trim().min(2, 'Customer name is required').max(100),
    email: emailSchema.optional().or(z.literal('')),
    mobile: mobileSchema,
    profession: z.string().trim().min(2, 'Profession is required').max(60),
    peopleCount: z.coerce.number().int().min(1, 'At least 1 person required').max(20),
    finalBookingAround: z.string().trim().max(40).optional().default('')
  })
});

export const adminOfflineVisitSchema = z.object({
  userId: objectIdSchema.optional().or(z.literal('')),
  propertyId: objectIdSchema,
  additionalPropertyIds: z.array(objectIdSchema).optional().default([]),
  date: dateStringSchema,
  slot: z.coerce.number().int().min(1).max(9),
  status: z.enum(['PENDING', 'APPROVED', 'COMPLETED']).optional().default('APPROVED'),
  customer: z.object({
    name: z.string().trim().min(2, 'Customer name is required').max(100),
    email: emailSchema.optional().or(z.literal('')),
    mobile: mobileSchema,
    profession: z.string().trim().min(2, 'Profession is required').max(60),
    peopleCount: z.coerce.number().int().min(1, 'At least 1 person required').max(20),
    finalBookingAround: z.string().trim().max(40).optional().default('')
  }),
  offlinePayment: z
    .object({
      method: z.enum(['NONE', 'CASH', 'ONLINE_UPI', 'BANK_TRANSFER']).default('NONE'),
      amount: z.coerce.number().min(0).default(0),
      status: z.enum(['UNPAID', 'PAID']).default('UNPAID'),
      notes: z.string().trim().max(300).optional().default('')
    })
    .optional()
});

export const checkCartAvailabilitySchema = z.object({
  propertyIds: z.array(objectIdSchema).min(1, 'Select at least one property'),
  date: dateStringSchema
});

export const holdCartVisitSchema = z.object({
  propertyIds: z.array(objectIdSchema).min(1, 'Select at least one property').max(20),
  date: dateStringSchema,
  slot: z.coerce.number().int().min(1).max(9),
  customer: customerDetailsSchema.extend({
    finalBookingAround: z.string().trim().max(40).optional().default('')
  })
});

export const visitSlotsQuerySchema = z.object({
  propertyId: objectIdSchema,
  date: dateStringSchema
});

export const cartPricingQuerySchema = z.object({
  count: z.coerce.number().int().min(1).max(50).optional().default(1),
  method: z.enum(['ONLINE_UPI', 'CASH', 'BANK_TRANSFER', 'NONE']).optional()
});

export const cancelVisitSchema = z.object({
  reason: z.string().trim().max(500).optional().default('Cancelled by customer')
});

export const rejectVisitSchema = z.object({
  reason: z.string().trim().min(2, 'Rejection reason must be at least 2 characters').max(300).optional().default('Rejected by admin')
});

export const addPropertiesToVisitSchema = z.object({
  propertyIds: z.array(objectIdSchema).min(1, 'Select at least one property to add')
});

export const visitPackageSchema = z.object({
  name: z.string().trim().max(80).optional().default(''),
  visitCount: z.coerce.number().int().min(1).max(50),
  price: z.coerce.number().min(0),
  onlineDiscountType: z.enum(['PERCENT', 'FLAT']).default('FLAT'),
  onlineDiscountValue: z.coerce.number().min(0).default(0),
  description: z.string().trim().max(300).optional().default(''),
  isActive: z.boolean().optional().default(true)
});

export const adminCashVisitSchema = z.object({
  userId: objectIdSchema,
  propertyId: objectIdSchema,
  packageId: objectIdSchema,
  date: dateStringSchema,
  slot: z.coerce.number().int().min(1).max(9),
  customer: z.object({
    name: z.string().trim().min(2).max(100),
    mobile: mobileSchema,
    profession: z.string().trim().min(2).max(60),
    peopleCount: z.coerce.number().int().min(1).max(20),
    finalBookingAround: z.string().trim().max(40).optional().default('')
  }),
  notes: z.string().trim().max(300).optional().default('')
});
