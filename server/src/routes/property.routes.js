import { Router } from 'express';
import {
  getPropertyAvailability,
  getPublicPropertyById,
  listPublicProperties
} from '../controllers/property.controller.js';
import {
  createReview,
  getPropertyReviews,
  updateMyReview
} from '../controllers/review.controller.js';
import { authenticate } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { objectIdSchema } from '../validations/common.schema.js';
import { directPropertyReviewSchema } from '../validations/review.schema.js';
import { z } from 'zod';

const router = Router();
const idParam = z.object({ id: objectIdSchema });

router.get('/', listPublicProperties);
router.get('/:id', validate({ params: idParam }), getPublicPropertyById);
router.get('/:id/availability', validate({ params: idParam }), getPropertyAvailability);
router.get('/:id/reviews', validate({ params: idParam }), getPropertyReviews);
router.post(
  '/:id/reviews',
  authenticate,
  validate({ params: idParam, body: directPropertyReviewSchema }),
  createReview
);
router.put(
  '/:id/reviews',
  authenticate,
  validate({ params: idParam, body: directPropertyReviewSchema }),
  updateMyReview
);

export default router;
