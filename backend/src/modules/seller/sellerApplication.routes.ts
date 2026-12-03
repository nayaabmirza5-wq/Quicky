import { Router } from 'express';
import { optionalAuth, requireAuth } from '../../middleware/requireAuth.js';
import { requireRole } from '../../middleware/requireRole.js';
import {
  getMySellerApplication,
  listSellerApplications,
  reviewSellerApplication,
  submitSellerApplication,
} from './sellerApplication.controller.js';
import { completeSellerOnboarding } from './seller.controller.js';

export const sellerApplicationRoutes = Router();

sellerApplicationRoutes.post('/', requireAuth, submitSellerApplication);
sellerApplicationRoutes.get('/me', requireAuth, getMySellerApplication);
sellerApplicationRoutes.post('/onboard', optionalAuth, completeSellerOnboarding);
sellerApplicationRoutes.get('/', requireAuth, requireRole('city_admin'), listSellerApplications);
sellerApplicationRoutes.patch('/:applicationId/review', requireAuth, requireRole('city_admin'), reviewSellerApplication);
