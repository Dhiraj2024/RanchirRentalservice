import { Router } from 'express';
import { z } from 'zod';
import {
  cancelMyVisit,
  getMyActiveVisitPackages,
  getMyVisitById,
  getMyVisits,
  getSlotAvailability,
  holdVisit,
  listPublicVisitPackages,
  submitVisitPaymentUtr
} from '../controllers/visit.controller.js';
import { authenticate } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { objectIdSchema } from '../validations/common.schema.js';
import { submitUtrSchema } from '../validations/payment.schema.js';
import { holdVisitSchema } from '../validations/visit.schema.js';

const router = Router();
const idParam = z.object({ id: objectIdSchema });

router.get('/visit-packages', listPublicVisitPackages);

router.get('/visits/slots', authenticate, getSlotAvailability);
router.get('/visits/my-packages', authenticate, getMyActiveVisitPackages);
router.post('/visits/hold', authenticate, validate({ body: holdVisitSchema }), holdVisit);
router.post(
  '/visits/:id/payment',
  authenticate,
  validate({ params: idParam, body: submitUtrSchema }),
  submitVisitPaymentUtr
);
router.get('/visits/my', authenticate, getMyVisits);
router.get('/visits/:id', authenticate, validate({ params: idParam }), getMyVisitById);
router.post('/visits/:id/cancel', authenticate, validate({ params: idParam }), cancelMyVisit);

export default router;
