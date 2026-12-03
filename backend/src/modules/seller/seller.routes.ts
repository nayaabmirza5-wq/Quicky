import { Router } from 'express';
import { requireAuth, optionalAuth } from '../../middleware/requireAuth.js';
import { requireRole } from '../../middleware/requireRole.js';
import {
  backfillSellerProductSkusController,
  createSellerProduct,
  generateSkuPreviewController,
} from '../catalog/product.controller.js';
import { receiveProductImage, saveProductImage } from '../catalog/productImageUpload.js';
import {
  adjustSellerInventory,
  completeSellerOnboarding,
  generateEnrolmentId,
  initiateEnrolmentHandler,
  confirmEnrolmentHandler,
  verifyEnrolmentIdHandler,
  verifyGstinHandler,
  verifyIfscHandler,
  verifyPanHandler,
  lookupShgCode,
  getSellerProfile,
  getSellerDashboard,
  getSellerSettlements,
  listSellerInventoryHistory,
  listSellerOrders,
  listSellerProducts,
  updateSellerAvailability,
  updateSellerOrderStatus,
  updateSellerProfile,
  uploadSellerOrderInspectionImages,
  seedSellerSampleProducts,
} from './seller.controller.js';
import {
  confirmSellerReturnReceived,
  createSellerSupportTicket,
  deleteSellerProduct,
  getSellerHandoverPin,
  getSellerInventory,
  getSellerOrderDetail,
  getSellerProductDetail,
  getSellerRegistrationStatus,
  getSellerSupportTicketDetail,
  getSellerTempAccessStatus,
  listSellerNotifications,
  listSellerReturns,
  listSellerSupportTickets,
  markAllSellerNotificationsRead,
  markSellerNotificationRead,
  refuseSellerReturnReceipt,
  replySellerSupportTicket,
  reportSellerHandoverFailure,
  requestSellerAccountDeletion,
  requestSellerComplianceChange,
  requestSellerEmailChange,
  revokeTempAccess,
  saveSellerRegistrationDraft,
  sellerAuthorizeTempAccess,
  submitSellerProductForApproval,
  submitSellerRegistration,
  updateSellerProduct,
  updateSellerSubOrderWorkflow,
  verifySellerEmailChange,
  verifySellerHandover,
} from './sellerExtended.controller.js';

export const sellerRoutes = Router();

sellerRoutes.post('/verify-pan', verifyPanHandler);
sellerRoutes.post('/generate-enrolment-id', generateEnrolmentId);
sellerRoutes.post('/initiate-enrolment', initiateEnrolmentHandler);
sellerRoutes.post('/confirm-enrolment', confirmEnrolmentHandler);
sellerRoutes.post('/verify-enrolment-id', verifyEnrolmentIdHandler);
sellerRoutes.post('/verify-gstin', verifyGstinHandler);
sellerRoutes.post('/verify-ifsc', verifyIfscHandler);
sellerRoutes.post('/onboard', optionalAuth, completeSellerOnboarding);
sellerRoutes.get('/shg-lookup/:code', lookupShgCode);
sellerRoutes.get('/shg/:code', lookupShgCode);

// Registration draft / submit / status / document upload (available to authenticated applicants & sellers)
sellerRoutes.post('/registration/draft', optionalAuth, saveSellerRegistrationDraft);
sellerRoutes.patch('/registration/draft', optionalAuth, saveSellerRegistrationDraft);
sellerRoutes.post('/registration/submit', optionalAuth, submitSellerRegistration);
sellerRoutes.post('/registration/resubmit', requireAuth, submitSellerRegistration);
sellerRoutes.get('/registration/status', requireAuth, getSellerRegistrationStatus);
sellerRoutes.post('/documents', requireAuth, receiveProductImage, saveProductImage);

sellerRoutes.use(requireAuth, requireRole('seller'));
sellerRoutes.get('/profile', getSellerProfile);
sellerRoutes.get('/dashboard', getSellerDashboard);
sellerRoutes.patch('/availability', updateSellerAvailability);
sellerRoutes.get('/settlements', getSellerSettlements);
sellerRoutes.patch('/profile', updateSellerProfile);
sellerRoutes.post('/profile/compliance-change', requestSellerComplianceChange);

// Products & Inventory
sellerRoutes.get('/products', listSellerProducts);
sellerRoutes.post('/products/generate-sku', generateSkuPreviewController);
sellerRoutes.post('/products/backfill-skus', backfillSellerProductSkusController);
sellerRoutes.post('/products/images', receiveProductImage, saveProductImage);
sellerRoutes.post('/products', createSellerProduct);
sellerRoutes.get('/products/:productId', getSellerProductDetail);
sellerRoutes.patch('/products/:productId', updateSellerProduct);
sellerRoutes.post('/products/:productId/submit', submitSellerProductForApproval);
sellerRoutes.delete('/products/:productId', deleteSellerProduct);
sellerRoutes.post('/seed-sample-products', seedSellerSampleProducts);
sellerRoutes.get('/inventory', getSellerInventory);
sellerRoutes.post('/products/:productId/inventory-adjustments', adjustSellerInventory);
sellerRoutes.get('/products/:productId/inventory-adjustments', listSellerInventoryHistory);

// Orders, Sub-order 30-min Workflow & Handover Verification
sellerRoutes.get('/orders', listSellerOrders);
sellerRoutes.get('/orders/:orderId', getSellerOrderDetail);
sellerRoutes.post('/orders/:orderId/inspection-images', uploadSellerOrderInspectionImages);
sellerRoutes.patch('/orders/:orderId/status', updateSellerOrderStatus);
sellerRoutes.patch('/orders/:orderId/workflow', updateSellerSubOrderWorkflow);
sellerRoutes.get('/orders/:orderId/handover-pin', getSellerHandoverPin);
sellerRoutes.post('/orders/:orderId/handover/verify', verifySellerHandover);
sellerRoutes.post('/orders/:orderId/handover/fail', reportSellerHandoverFailure);

// Returns Coordination
sellerRoutes.get('/returns', listSellerReturns);
sellerRoutes.post('/returns/:orderId/received', confirmSellerReturnReceived);
sellerRoutes.post('/returns/:orderId/refuse', refuseSellerReturnReceipt);

// Notifications Centre
sellerRoutes.get('/notifications', listSellerNotifications);
sellerRoutes.post('/notifications/read-all', markAllSellerNotificationsRead);
sellerRoutes.patch('/notifications/:id/read', markSellerNotificationRead);

// Seller Support Tickets
sellerRoutes.get('/support-tickets', listSellerSupportTickets);
sellerRoutes.post('/support-tickets', createSellerSupportTicket);
sellerRoutes.get('/support-tickets/:ticketId', getSellerSupportTicketDetail);
sellerRoutes.post('/support-tickets/:ticketId/reply', replySellerSupportTicket);

// Account Security, Email Change, Temp City Admin Access & Deletion Request
sellerRoutes.post('/security/email-change/request', requestSellerEmailChange);
sellerRoutes.post('/security/email-change/verify', verifySellerEmailChange);
sellerRoutes.get('/security/temp-access', getSellerTempAccessStatus);
sellerRoutes.post('/security/temp-access/authorize', sellerAuthorizeTempAccess);
sellerRoutes.post('/security/temp-access/revoke', revokeTempAccess);
sellerRoutes.post('/account/deletion-request', requestSellerAccountDeletion);
