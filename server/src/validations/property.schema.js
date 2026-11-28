import { z } from 'zod';
import { dateStringSchema, mobileSchema, objectIdSchema } from './common.schema.js';

const propertyImageSchema = z.object({
  url: z.string().url('Invalid image URL'),
  publicId: z.string().trim().optional().default(''),
  order: z.number().int().min(0).optional().default(0)
});

export const createPropertySchema = z.object({
  name: z.string().trim().min(2, 'Property name is required').max(140),
  locality: objectIdSchema,
  propertyType: objectIdSchema,
  suitableFor: z.array(objectIdSchema).min(1, 'Select at least one suitable-for option'),
  amenities: z.array(objectIdSchema).default([]),
  images: z.array(propertyImageSchema).default([]),
  description: z.string().trim().max(4000).optional().default(''),
  rating: z.coerce.number().min(0).max(5).optional().default(4.5),
  pricePerDay: z.coerce.number().min(1, 'Daily price must be greater than 0'),
  checkInTime: z.string().trim().min(2).max(30).default('6:00 AM'),
  checkOutTime: z.string().trim().min(2).max(30).default('6:00 PM'),
  availabilityStatus: z
    .enum(['VISIT', 'AVAILABLE', 'BOOKED', 'UPCOMING', 'UNAVAILABLE'])
    .optional()
    .default('AVAILABLE'),
  isFeatured: z.boolean().optional().default(false),
  owner: z.object({
    name: z.string().trim().min(2, 'Owner name is required').max(100),
    mobile: mobileSchema,
    profession: z.string().trim().min(2, 'Owner profession is required').max(60)
  })
});

export const updatePropertySchema = createPropertySchema.partial();

export const updatePropertyStatusSchema = z.object({
  availabilityStatus: z.enum(['VISIT', 'AVAILABLE', 'BOOKED', 'UPCOMING', 'UNAVAILABLE'])
});

export const toggleFeaturedSchema = z.object({
  isFeatured: z.boolean()
});

export const updateBlockedDatesSchema = z.object({
  blockedRanges: z.array(
    z
      .object({
        from: dateStringSchema,
        to: dateStringSchema,
        reason: z.string().trim().max(200).optional().default('Unavailable')
      })
      .refine((r) => r.to >= r.from, {
        message: 'End date cannot be before start date',
        path: ['to']
      })
  )
});

export const reorderImagesSchema = z.object({
  images: z.array(propertyImageSchema).min(0)
});

export const shareLinksSchema = z.object({
  propertyIds: z.array(objectIdSchema).min(1, 'Select at least one property to share').max(50)
});

export const masterItemSchema = z.object({
  name: z.string().trim().min(1, 'Name is required').max(80),
  description: z.string().trim().max(300).optional(),
  icon: z.string().trim().max(50).optional(),
  isActive: z.boolean().optional().default(true),
  sortOrder: z.coerce.number().int().min(0).optional().default(0)
});
