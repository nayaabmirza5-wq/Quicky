import { Router } from 'express';
import { requireAuth } from '../../middleware/requireAuth.js';
import { requireRole } from '../../middleware/requireRole.js';
import {
  getAdminDeliveryPricing,
  getAdminSettings,
  getPublicServiceArea,
  updateAdminDeliveryPricing,
  updateAdminSettings,
} from './settings.controller.js';

export const settingsRoutes = Router();
export const adminSettingsRoutes = Router();

settingsRoutes.get('/', getPublicServiceArea);
adminSettingsRoutes.use(requireAuth, requireRole('admin', 'super_admin'));
adminSettingsRoutes.get('/', getAdminSettings);
adminSettingsRoutes.put('/', updateAdminSettings);
adminSettingsRoutes.get('/delivery-pricing', getAdminDeliveryPricing);
adminSettingsRoutes.put('/delivery-pricing', updateAdminDeliveryPricing);
