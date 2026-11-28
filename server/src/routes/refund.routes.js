import { Router } from 'express';
import { z } from 'zod';
import {
  completeAdminRefund,
  initiateAdminRefund,
  listAdminRefunds
} from '../controllers/refund.controller.js';
import { validate } from '../middleware/validate.js';
import { completeRefundSchema, initiateRefundSchema } from '../validations/booking.schema.js';
import { objectIdSchema } from '../validations/common.schema.js';

const router = Router();
const idParam = z.object({ id: objectIdSchema });

router.get('/', listAdminRefunds);
router.patch(
  '/:id/initiate',
  validate({ params: idParam, body: initiateRefundSchema }),
  initiateAdminRefund
);
router.patch(
  '/:id/complete',
  validate({ params: idParam, body: completeRefundSchema }),
  completeAdminRefund
);

export default router;
