import { Router } from 'express';
import { requireAuth } from '../../middleware/requireAuth.js';
import { requireRole } from '../../middleware/requireRole.js';
import { createCityAdminSeller, createCityAdminServiceZoneChangeRequest, listCityAdminRemittanceSummary, settleCityAdminCashRemittance, flagCityAdminProduct, getCityAdminDashboard, getCityAdminProfile, getCityAdminServiceZones, listCityAdminOrders, listCityAdminProducts, listCityAdminSellers, reviewCityAdminProduct, updateCityAdminDeliveryPartnerStatus } from './cityAdmin.controller.js';
import { listCityAdminDeliveryPartnerApplications, listCityAdminDeliveryPartners, reviewCityAdminDeliveryPartnerApplication } from './deliveryPartnerApplication.controller.js';
import {
  arbitrateCityAdminReturnDispute,
  assignCityAdminDeliveryPartner,
  assignCityAdminReverseDeliveryPartner,
  escalateCityAdminOrderRefund,
  listCityAdminFailedDeliveries,
  resolveCityAdminDeliveryFailure,
  getCityAdminOrder,
  trackCityAdminOrderPartner,
} from './cityAdminOrder.controller.js';
import {
  listCityAdminSupportTickets,
  createCityAdminSupportTicket,
} from '../support/supportTicket.controller.js';
import {
  cityAdminConfirmSellerMobileChange,
  cityAdminDirectRegisterSeller,
  cityAdminInitiateSellerMobileChange,
  cityAdminRequestTempAccess,
  cityAdminReviewComplianceChange,
  cityAdminReviewProduct,
  cityAdminReviewSellerApplicationV2,
  reportSellerHandoverFailure,
  revokeTempAccess,
} from '../seller/sellerExtended.controller.js';

export const cityAdminRoutes = Router();

cityAdminRoutes.use(requireAuth, requireRole('city_admin'));
cityAdminRoutes.get('/profile', getCityAdminProfile);
cityAdminRoutes.get('/dashboard', getCityAdminDashboard);
cityAdminRoutes.get('/service-zones', getCityAdminServiceZones);
cityAdminRoutes.post('/service-zone-change-requests', createCityAdminServiceZoneChangeRequest);
cityAdminRoutes.get('/sellers', listCityAdminSellers);
cityAdminRoutes.post('/sellers', createCityAdminSeller);
cityAdminRoutes.post('/sellers/direct-register', cityAdminDirectRegisterSeller);
cityAdminRoutes.patch('/seller-applications/:applicationId/review-v2', cityAdminReviewSellerApplicationV2);
cityAdminRoutes.post('/sellers/:sellerId/mobile-change/initiate', cityAdminInitiateSellerMobileChange);
cityAdminRoutes.post('/sellers/:sellerId/mobile-change/confirm', cityAdminConfirmSellerMobileChange);
cityAdminRoutes.patch('/sellers/:sellerId/compliance-change/review', cityAdminReviewComplianceChange);
cityAdminRoutes.post('/sellers/:sellerId/temp-access/request', cityAdminRequestTempAccess);
cityAdminRoutes.post('/sellers/:sellerId/temp-access/revoke', revokeTempAccess);
cityAdminRoutes.get('/products', listCityAdminProducts);
cityAdminRoutes.post('/products/:productId/flags', flagCityAdminProduct);
cityAdminRoutes.patch('/products/:productId/review', reviewCityAdminProduct);
cityAdminRoutes.patch('/products/:productId/review-v2', cityAdminReviewProduct);
cityAdminRoutes.post('/orders/:orderId/handover/fail', reportSellerHandoverFailure);
cityAdminRoutes.get('/delivery-partners', listCityAdminDeliveryPartners);
cityAdminRoutes.patch('/delivery-partners/:partnerId/status', updateCityAdminDeliveryPartnerStatus);
cityAdminRoutes.get('/remittance/summary', listCityAdminRemittanceSummary);
cityAdminRoutes.post('/remittance/settle', settleCityAdminCashRemittance);

cityAdminRoutes.get('/delivery-partner-applications', listCityAdminDeliveryPartnerApplications);
cityAdminRoutes.patch('/delivery-partner-applications/:applicationId/review', reviewCityAdminDeliveryPartnerApplication);

// City Admin <-> Super Admin support tickets
cityAdminRoutes.get('/support-tickets', listCityAdminSupportTickets);
cityAdminRoutes.post('/support-tickets', createCityAdminSupportTicket);

// Static / collection order endpoints MUST precede parameterized :orderId
cityAdminRoutes.get('/orders', listCityAdminOrders);
cityAdminRoutes.get('/orders/escalations', listCityAdminFailedDeliveries);
cityAdminRoutes.get('/orders/:orderId', getCityAdminOrder);
cityAdminRoutes.put('/orders/:orderId/delivery-partner', assignCityAdminDeliveryPartner);
cityAdminRoutes.post('/orders/:orderId/return-arbitration', arbitrateCityAdminReturnDispute);
cityAdminRoutes.put('/orders/:orderId/reverse-partner', assignCityAdminReverseDeliveryPartner);
cityAdminRoutes.post('/orders/:orderId/escalate-refund', escalateCityAdminOrderRefund);
cityAdminRoutes.post('/orders/:orderId/delivery-resolution', resolveCityAdminDeliveryFailure);
cityAdminRoutes.get('/track/partner/:orderId', trackCityAdminOrderPartner);
