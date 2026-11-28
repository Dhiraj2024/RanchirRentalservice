import { Router } from 'express';
import {
  getPublicLocalities,
  getPublicMasterList,
  getPublicSettings
} from '../controllers/master.controller.js';

const router = Router();

router.get('/localities', getPublicLocalities);
router.get('/master/property-types', getPublicMasterList('property-types'));
router.get('/master/suitable-for', getPublicMasterList('suitable-for'));
router.get('/master/amenities', getPublicMasterList('amenities'));
router.get('/master/owner-professions', getPublicMasterList('owner-professions'));
router.get('/settings/public', getPublicSettings);

export default router;
