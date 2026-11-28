import { z } from 'zod';
import { dateStringSchema, mobileSchema, objectIdSchema } from './common.schema.js';

export const holdVisitSchema = z.object({
  propertyId: objectIdSchema,
  date: dateStringSchema,
  slot: z.coerce.number().int().min(1).max(9),
  packageId: objectIdSchema.optional(),
  existingVisitPaymentId: objectIdSchema.optional(),
  customer: z.object({
    name: z.string().trim().min(2, 'Customer name is required').max(100),
    mobile: mobileSchema,
    profession: z.string().trim().min(2, 'Profession is required').max(60),
    peopleCount: z.coerce.number().int().min(1, 'At least 1 person required').max(20),
    finalBookingAround: z.string().trim().max(40).optional().default('')
  })
});

export const visitPackageSchema = z.object({
  name: z.string().trim().min(2).max(80),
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
