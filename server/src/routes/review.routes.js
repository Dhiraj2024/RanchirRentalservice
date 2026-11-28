import { Router } from 'express';
import {
  createReview,
  getFeaturedReviews,
  getMyReviews
} from '../controllers/review.controller.js';
import { authenticate } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { createReviewSchema } from '../validations/review.schema.js';

const router = Router();

router.get('/featured', getFeaturedReviews);
router.post('/', authenticate, validate({ body: createReviewSchema }), createReview);
router.get('/my', authenticate, getMyReviews);

export default router;
