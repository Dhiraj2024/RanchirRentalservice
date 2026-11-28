import { Router } from 'express';
import {
  changePassword,
  getProfile,
  updateProfile
} from '../controllers/user.controller.js';
import { authenticate } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { changePasswordSchema, updateProfileSchema } from '../validations/auth.schema.js';

const router = Router();

router.use(authenticate);

router.get('/me', getProfile);
router.put('/me', validate({ body: updateProfileSchema }), updateProfile);
router.put('/me/password', validate({ body: changePasswordSchema }), changePassword);

export default router;
