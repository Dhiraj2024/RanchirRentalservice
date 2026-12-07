import { Router } from 'express';
import { exportAdminReport } from '../controllers/report.controller.js';
import { validate } from '../middleware/validate.js';
import { reportExportQuerySchema } from '../validations/master.schema.js';

const router = Router();

router.get('/export', validate({ query: reportExportQuerySchema }), exportAdminReport);

export default router;
