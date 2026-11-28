import { Router } from 'express';
import { getPublicUpiDetails } from '../controllers/payment.controller.js';

const router = Router();

router.get('/upi-details', getPublicUpiDetails);

export default router;
