import { Router } from 'express';
import { z } from 'zod';
import {
  blockCustomer,
  confirmEmailChange,
  deleteCustomer,
  getCustomerHistory,
  getDashboardStats,
  listAuditLogs,
  listCustomers,
  requestEmailChange,
  unblockCustomer
} from '../controllers/admin.controller.js';
import {
  getAdminNotifications,
  markAdminNotificationHandled
} from '../controllers/notification.controller.js';
import {
  approveAdminReview,
  deleteAdminReview,
  hideAdminReview,
  listAdminReviews,
  rejectAdminReview,
  toggleAdminReviewFeatured
} from '../controllers/review.controller.js';
import { adminReviewsQuerySchema } from '../validations/review.schema.js';
import {
  createAdminMaster,
  deleteAdminMaster,
  getAdminSettings,
  listAdminMaster,
  updateAdminMaster,
  updateAdminSettings
} from '../controllers/master.controller.js';
import {
  createProperty,
  deleteProperty,
  deleteUploadedImage,
  generatePropertyShareLinks,
  getAdminPropertyById,
  listAdminProperties,
  reorderPropertyImages,
  togglePropertyFeatured,
  updateProperty,
  updatePropertyBlockedDates,
  updatePropertyStatus,
  uploadPropertyImages
} from '../controllers/property.controller.js';
import {
  approveAdminVisit,
  completeAdminVisit,
  createAdminOfflineVisit,
  createAdminVisitPackage,
  deleteAdminVisitPackage,
  listAdminVisitPackages,
  listAdminVisits,
  recordAdminCashVisit,
  rejectAdminVisit,
  toggleAdminVisitPackage,
  updateAdminVisitPackage
} from '../controllers/visit.controller.js';
import {
  approveAdminVisitPayment,
  approveAdminRoomPayment,
  listAdminRoomPayments,
  listAdminVisitPayments,
  rejectAdminPayment
} from '../controllers/payment.controller.js';
import {
  createAdminOfflineBooking,
  decideBookingCancellation,
  listAdminBookings
} from '../controllers/booking.controller.js';
import refundRoutes from './refund.routes.js';
import reportRoutes from './report.routes.js';
import {
  adminCancellationDecisionSchema,
  adminOfflineBookingSchema
} from '../validations/booking.schema.js';
import {
  adminCashVisitSchema,
  adminOfflineVisitSchema,
  rejectVisitSchema,
  visitPackageSchema
} from '../validations/visit.schema.js';
import {
  masterTypeParamSchema,
  updateAdminSettingsSchema
} from '../validations/master.schema.js';
import { rejectPaymentSchema } from '../validations/payment.schema.js';
import { authenticate } from '../middleware/auth.js';
import { requireRole } from '../middleware/role.js';
import { otpLimiter } from '../middleware/rateLimiter.js';
import { uploadImagesMiddleware } from '../middleware/upload.js';
import { validate } from '../middleware/validate.js';
import {
  adminEmailChangeConfirmSchema,
  adminEmailChangeRequestSchema
} from '../validations/auth.schema.js';
import { objectIdSchema } from '../validations/common.schema.js';
import {
  createPropertySchema,
  masterItemSchema,
  reorderImagesSchema,
  shareLinksSchema,
  toggleFeaturedSchema,
  updateBlockedDatesSchema,
  updatePropertySchema,
  updatePropertyStatusSchema
} from '../validations/property.schema.js';

const router = Router();
const idParam = z.object({ id: objectIdSchema });

router.use(authenticate, requireRole('admin'));

router.get('/ping', (_req, res) => {
  res.json({ success: true, message: 'Admin access verified' });
});

router.post(
  '/email-change/request',
  otpLimiter,
  validate({ body: adminEmailChangeRequestSchema }),
  requestEmailChange
);
router.post(
  '/email-change/confirm',
  otpLimiter,
  validate({ body: adminEmailChangeConfirmSchema }),
  confirmEmailChange
);

// Settings
router.get('/settings', getAdminSettings);
router.put('/settings', validate({ body: updateAdminSettingsSchema }), updateAdminSettings);

// Master data CRUD
router.get('/master/:type', validate({ params: masterTypeParamSchema }), listAdminMaster);
router.post(
  '/master/:type',
  validate({ params: masterTypeParamSchema, body: masterItemSchema }),
  createAdminMaster
);
router.put(
  '/master/:type/:id',
  validate({ params: masterTypeParamSchema.extend({ id: objectIdSchema }), body: masterItemSchema.partial() }),
  updateAdminMaster
);
router.delete(
  '/master/:type/:id',
  validate({ params: masterTypeParamSchema.extend({ id: objectIdSchema }) }),
  deleteAdminMaster
);

// Cloudinary uploads
router.post('/uploads/images', uploadImagesMiddleware.array('images', 10), uploadPropertyImages);
router.delete('/uploads/images', deleteUploadedImage);

// Properties CRUD
router.get('/properties', listAdminProperties);
router.post('/properties/share-links', validate({ body: shareLinksSchema }), generatePropertyShareLinks);
router.get('/properties/:id', validate({ params: idParam }), getAdminPropertyById);
router.post('/properties', validate({ body: createPropertySchema }), createProperty);
router.put(
  '/properties/:id',
  validate({ params: idParam, body: updatePropertySchema }),
  updateProperty
);
router.delete('/properties/:id', validate({ params: idParam }), deleteProperty);
router.patch(
  '/properties/:id/status',
  validate({ params: idParam, body: updatePropertyStatusSchema }),
  updatePropertyStatus
);
router.patch(
  '/properties/:id/featured',
  validate({ params: idParam, body: toggleFeaturedSchema }),
  togglePropertyFeatured
);
router.put(
  '/properties/:id/blocked-dates',
  validate({ params: idParam, body: updateBlockedDatesSchema }),
  updatePropertyBlockedDates
);
router.put(
  '/properties/:id/images/order',
  validate({ params: idParam, body: reorderImagesSchema }),
  reorderPropertyImages
);

// Visit Packages
router.get('/visit-packages', listAdminVisitPackages);
router.post('/visit-packages', validate({ body: visitPackageSchema }), createAdminVisitPackage);
router.put(
  '/visit-packages/:id',
  validate({ params: idParam, body: visitPackageSchema.partial() }),
  updateAdminVisitPackage
);
router.patch('/visit-packages/:id/active', validate({ params: idParam }), toggleAdminVisitPackage);
router.delete('/visit-packages/:id', validate({ params: idParam }), deleteAdminVisitPackage);

// Visits
router.get('/visits', listAdminVisits);
router.post('/visits/offline', validate({ body: adminOfflineVisitSchema }), createAdminOfflineVisit);
router.post('/visits/cash', validate({ body: adminCashVisitSchema }), recordAdminCashVisit);
router.patch('/visits/:id/approve', validate({ params: idParam }), approveAdminVisit);
router.patch('/visits/:id/reject', validate({ params: idParam, body: rejectVisitSchema }), rejectAdminVisit);
router.patch('/visits/:id/complete', validate({ params: idParam }), completeAdminVisit);

// Payments (Visit & Room + Shared Rejection / Duplicate Override)
router.get('/payments/visit', listAdminVisitPayments);
router.get('/payments/room', listAdminRoomPayments);
router.patch('/payments/visit/:id/approve', validate({ params: idParam }), approveAdminVisitPayment);
router.patch('/payments/room/:id/approve', validate({ params: idParam }), approveAdminRoomPayment);
router.patch(
  '/payments/:type/:id/reject',
  validate({ params: z.object({ type: z.enum(['visit', 'room']), id: objectIdSchema }), body: rejectPaymentSchema }),
  rejectAdminPayment
);

// Room Bookings & Refunds
router.get('/bookings', listAdminBookings);
router.post('/bookings/offline', validate({ body: adminOfflineBookingSchema }), createAdminOfflineBooking);
router.patch(
  '/bookings/:id/cancellation',
  validate({ params: idParam, body: adminCancellationDecisionSchema }),
  decideBookingCancellation
);
router.use('/refunds', refundRoutes);

// Dashboard KPIs
router.get('/dashboard/stats', getDashboardStats);

// Customers
router.get('/customers', listCustomers);
router.get('/customers/:id/history', validate({ params: idParam }), getCustomerHistory);
router.patch('/customers/:id/block', validate({ params: idParam }), blockCustomer);
router.patch('/customers/:id/unblock', validate({ params: idParam }), unblockCustomer);
router.delete('/customers/:id', validate({ params: idParam }), deleteCustomer);

// Reviews moderation
router.get('/reviews', validate({ query: adminReviewsQuerySchema }), listAdminReviews);
router.patch('/reviews/:id/approve', validate({ params: idParam }), approveAdminReview);
router.patch('/reviews/:id/hide', validate({ params: idParam }), hideAdminReview);
router.patch('/reviews/:id/reject', validate({ params: idParam }), rejectAdminReview);
router.patch('/reviews/:id/feature', validate({ params: idParam }), toggleAdminReviewFeatured);
router.delete('/reviews/:id', validate({ params: idParam }), deleteAdminReview);

// Notifications, Audit Logs & Reports
router.get('/notifications', getAdminNotifications);
router.patch('/notifications/:id/handled', validate({ params: idParam }), markAdminNotificationHandled);
router.get('/audit-logs', listAuditLogs);
router.use('/reports', reportRoutes);

export default router;
