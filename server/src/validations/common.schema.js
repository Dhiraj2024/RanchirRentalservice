import { z } from 'zod';

export const objectIdSchema = z
  .string()
  .trim()
  .regex(/^[a-fA-F0-9]{24}$/, 'Invalid ID format');

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .email('Valid email address is required');

export const mobileSchema = z
  .string()
  .trim()
  .transform((val) => val.replace(/[\s-]/g, '').replace(/^(\+91|91)(?=\d{10}$)/, ''))
  .refine((val) => /^[6-9]\d{9}$/.test(val), {
    message: 'Enter a valid 10-digit Indian mobile number'
  });

export const passwordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(72, 'Password must not exceed 72 characters')
  .regex(/[A-Z]/, 'Password must include at least one uppercase letter')
  .regex(/[a-z]/, 'Password must include at least one lowercase letter')
  .regex(/\d/, 'Password must include at least one number');

export const utrSchema = z
  .string()
  .trim()
  .regex(/^\d{12}$/, 'UTR must be exactly 12 numeric digits');

export const dateStringSchema = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be in YYYY-MM-DD format');

export const customerDetailsSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'Username / Full Name must be at least 2 characters')
    .max(100, 'Name cannot exceed 100 characters'),
  email: emailSchema,
  mobile: mobileSchema,
  profession: z
    .string()
    .trim()
    .min(2, 'Profession is required (at least 2 characters)')
    .max(60, 'Profession cannot exceed 60 characters'),
  peopleCount: z.coerce
    .number({ invalid_type_error: 'People count must be a number' })
    .int('People count must be a whole number')
    .min(1, 'At least 1 person required')
    .max(20, 'Maximum 20 people allowed')
});

export const paginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(1000).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
  status: z.string().trim().max(40).optional(),
  q: z.string().trim().max(100).optional()
});
