import { Router } from 'express';
import { exportAdminReport } from '../controllers/report.controller.js';

const router = Router();

router.get('/export', exportAdminReport);

export default router;
