import { Router } from 'express';
import {
  forgotPassword,
  login,
  logout,
  me,
  register,
  resendOtp,
  resetPassword,
  verifyOtp
} from '../controllers/auth.controller.js';
import { authenticate } from '../middleware/auth.js';
import { authLimiter, otpLimiter } from '../middleware/rateLimiter.js';
import { validate } from '../middleware/validate.js';
import {
  forgotPasswordSchema,
  loginSchema,
  registerSchema,
  resetPasswordSchema,
  verifyOtpSchema
} from '../validations/auth.schema.js';

const router = Router();

router.post('/register', authLimiter, validate({ body: registerSchema }), register);
router.post('/login', authLimiter, validate({ body: loginSchema }), login);
router.post('/logout', logout);
router.get('/me', authenticate, me);

router.post(
  '/forgot-password',
  otpLimiter,
  validate({ body: forgotPasswordSchema }),
  forgotPassword
);
router.post('/resend-otp', otpLimiter, validate({ body: forgotPasswordSchema }), resendOtp);
router.post('/verify-otp', otpLimiter, validate({ body: verifyOtpSchema }), verifyOtp);
router.post('/reset-password', authLimiter, validate({ body: resetPasswordSchema }), resetPassword);

export default router;
