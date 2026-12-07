import { z } from 'zod';

export const customerDetailsSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'Username / Full Name must be at least 2 characters')
    .max(100, 'Name cannot exceed 100 characters'),
  mobile: z
    .string()
    .trim()
    .transform((val) => val.replace(/[\s-]/g, '').replace(/^(\+91|91)(?=\d{10}$)/, ''))
    .refine((val) => /^[6-9]\d{9}$/.test(val), {
      message: 'Enter a valid 10-digit Indian mobile number'
    }),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .email('Enter a valid email address'),
  profession: z
    .string()
    .trim()
    .min(2, 'Please enter your profession (at least 2 characters)')
    .max(60, 'Profession cannot exceed 60 characters'),
  peopleCount: z.coerce
    .number({ invalid_type_error: 'People count must be a valid number' })
    .int('People count must be a whole number')
    .min(1, 'At least 1 person is required')
    .max(20, 'Maximum 20 people allowed')
});

export const reviewSchema = z.object({
  rating: z.coerce
    .number({ invalid_type_error: 'Please select a star rating' })
    .int('Rating must be between 1 and 5 stars')
    .min(1, 'Please select at least 1 star')
    .max(5, 'Maximum rating is 5 stars'),
  comment: z
    .string()
    .trim()
    .min(3, 'Review text must be at least 3 characters')
    .max(1000, 'Review text cannot exceed 1000 characters')
});

export const extractFieldErrors = (zodError) => {
  const fieldErrors = {};
  for (const issue of zodError?.errors || []) {
    const key = issue.path?.[0];
    if (key && !fieldErrors[key]) {
      fieldErrors[key] = issue.message;
    }
  }
  return fieldErrors;
};
