import { Router } from 'express';
import {
  getPropertyAvailability,
  getPublicPropertyById,
  listPublicProperties
} from '../controllers/property.controller.js';
import { getPropertyReviews } from '../controllers/review.controller.js';
import { validate } from '../middleware/validate.js';
import { objectIdSchema } from '../validations/common.schema.js';
import { z } from 'zod';

const router = Router();
const idParam = z.object({ id: objectIdSchema });

router.get('/', listPublicProperties);
router.get('/:id', validate({ params: idParam }), getPublicPropertyById);
router.get('/:id/availability', validate({ params: idParam }), getPropertyAvailability);
router.get('/:id/reviews', validate({ params: idParam }), getPropertyReviews);

export default router;
