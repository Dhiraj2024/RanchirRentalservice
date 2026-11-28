import { Router } from 'express';
import { z } from 'zod';
import {
  createBooking,
  downloadConfirmationPdf,
  downloadConfirmationTxt,
  getBookingQuote,
  getMyBookingById,
  getMyBookings,
  requestBookingRefund,
  requestCancelBooking,
  submitBookingPayment
} from '../controllers/booking.controller.js';
import { authenticate } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import {
  bookingQuoteSchema,
  cancelBookingSchema,
  createBookingSchema,
  refundRequestSchema
} from '../validations/booking.schema.js';
import { objectIdSchema } from '../validations/common.schema.js';
import { submitUtrSchema } from '../validations/payment.schema.js';

const router = Router();
const idParam = z.object({ id: objectIdSchema });

router.use(authenticate);

router.post('/quote', validate({ body: bookingQuoteSchema }), getBookingQuote);
router.post('/', validate({ body: createBookingSchema }), createBooking);
router.get('/my', getMyBookings);
router.get('/:id', validate({ params: idParam }), getMyBookingById);
router.post(
  '/:id/payment',
  validate({ params: idParam, body: submitUtrSchema }),
  submitBookingPayment
);
router.post(
  '/:id/cancel',
  validate({ params: idParam, body: cancelBookingSchema }),
  requestCancelBooking
);
router.post(
  '/:id/refund-request',
  validate({ params: idParam, body: refundRequestSchema }),
  requestBookingRefund
);
router.get('/:id/confirmation.pdf', validate({ params: idParam }), downloadConfirmationPdf);
router.get('/:id/confirmation.txt', validate({ params: idParam }), downloadConfirmationTxt);

export default router;
