import { Router } from 'express';
import { z } from 'zod';
import {
  addPropertiesToVisit,
  cancelMyVisit,
  checkCartAvailability,
  getCartPricingQuote,
  getMyActiveVisitPackages,
  getMyVisitById,
  getMyVisits,
  getSlotAvailability,
  holdVisit,
  holdVisitCart,
  listPublicVisitPackages,
  submitVisitPaymentUtr
} from '../controllers/visit.controller.js';
import { authenticate } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { objectIdSchema } from '../validations/common.schema.js';
import { submitUtrSchema } from '../validations/payment.schema.js';
import {
  addPropertiesToVisitSchema,
  cancelVisitSchema,
  cartPricingQuerySchema,
  checkCartAvailabilitySchema,
  holdCartVisitSchema,
  holdVisitSchema,
  visitSlotsQuerySchema
} from '../validations/visit.schema.js';

const router = Router();
const idParam = z.object({ id: objectIdSchema });

router.get('/visit-packages', listPublicVisitPackages);
router.get('/visits/cart-pricing', validate({ query: cartPricingQuerySchema }), getCartPricingQuote);
router.post(
  '/visits/check-availability',
  validate({ body: checkCartAvailabilitySchema }),
  checkCartAvailability
);

router.get('/visits/slots', authenticate, validate({ query: visitSlotsQuerySchema }), getSlotAvailability);
router.get('/visits/my-packages', authenticate, getMyActiveVisitPackages);
router.post('/visits/hold', authenticate, validate({ body: holdVisitSchema }), holdVisit);
router.post('/visits/cart/hold', authenticate, validate({ body: holdCartVisitSchema }), holdVisitCart);
router.patch(
  '/visits/:id/properties',
  authenticate,
  validate({ params: idParam, body: addPropertiesToVisitSchema }),
  addPropertiesToVisit
);
router.post(
  '/visits/:id/payment',
  authenticate,
  validate({ params: idParam, body: submitUtrSchema }),
  submitVisitPaymentUtr
);
router.get('/visits/my', authenticate, getMyVisits);
router.get('/visits/:id', authenticate, validate({ params: idParam }), getMyVisitById);
router.post(
  '/visits/:id/cancel',
  authenticate,
  validate({ params: idParam, body: cancelVisitSchema }),
  cancelMyVisit
);

export default router;
