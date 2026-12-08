import { z } from 'zod';
import { emailSchema, mobileSchema } from './common.schema.js';

export const masterTypeParamSchema = z.object({
  type: z.enum(['localities', 'property-types', 'suitable-for', 'amenities', 'owner-professions'])
});

export const updateAdminSettingsSchema = z.object({
  about: z.string().trim().max(4000).optional(),
  contact: z
    .object({
      phone: z.union([z.literal(''), mobileSchema]).optional(),
      email: emailSchema.optional().or(z.literal('')),
      whatsapp: z.union([z.literal(''), mobileSchema]).optional()
    })
    .optional(),
  social: z
    .object({
      instagram: z.string().trim().max(300).optional(),
      facebook: z.string().trim().max(300).optional(),
      youtube: z.string().trim().max(300).optional(),
      others: z
        .array(
          z.object({
            label: z.string().trim().min(1).max(60),
            url: z.string().trim().min(1).max(300)
          })
        )
        .optional()
    })
    .optional(),
  repeatVisitPolicy: z
    .object({
      enabled: z.boolean().optional(),
      windowDays: z.coerce.number().int().min(1).max(365).optional(),
      action: z.enum(['ALLOW_WITH_EXTRA_FEE', 'ALLOW_FREE', 'BLOCK']).optional(),
      extraCharge: z.coerce.number().min(0).max(50000).optional(),
      description: z.string().max(100000).optional()
    })
    .optional(),
  cancellationPolicy: z.string().trim().max(4000).optional(),
  visitHoldMinutes: z.coerce.number().int().min(5).max(60).optional(),
  pendingBookingExpiryMinutes: z.coerce.number().int().min(10).max(1440).optional(),
  visitCartPricing: z
    .object({
      extraPropertyMode: z.enum(['PER_EXTRA_PROPERTY', 'BLOCK_WITH_MESSAGE']).optional(),
      extraPropertyPrice: z.coerce.number().min(0).max(50000).optional(),
      maxPropertiesPerVisit: z.coerce.number().int().min(1).max(100).optional(),
      overThreeMessage: z.string().trim().max(500).optional()
    })
    .optional()
});

export const reportExportQuerySchema = z.object({
  type: z
    .enum([
      'properties',
      'visits',
      'bookings',
      'visit-payments',
      'room-payments',
      'refunds',
      'reviews',
      'customers',
      'complete'
    ])
    .optional()
    .default('bookings'),
  format: z.enum(['csv', 'xlsx', 'json']).optional().default('xlsx'),
  range: z.enum(['all', 'today', 'week', 'month', 'custom']).optional().default('all'),
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional()
});
