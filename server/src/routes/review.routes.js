import { Router } from 'express';
import { z } from 'zod';
import {
  createReview,
  getFeaturedReviews,
  getMyReviews,
  updateMyReview
} from '../controllers/review.controller.js';
import { authenticate } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { objectIdSchema } from '../validations/common.schema.js';
import { createReviewSchema, directPropertyReviewSchema } from '../validations/review.schema.js';

const router = Router();
const idParam = z.object({ id: objectIdSchema });

router.get('/featured', getFeaturedReviews);
router.post('/', authenticate, validate({ body: createReviewSchema }), createReview);
router.get('/my', authenticate, getMyReviews);
router.put(
  '/:id',
  authenticate,
  validate({ params: idParam, body: directPropertyReviewSchema }),
  updateMyReview
);

export default router;
