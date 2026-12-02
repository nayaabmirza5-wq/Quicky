import { Router } from 'express';
import { requireAuth } from '../../middleware/requireAuth.js';
import {
  acknowledgeCartPricesController,
  addCartItemController,
  clearCartController,
  getCartController,
  mergeCartController,
  quoteCartCheckoutController,
  removeCartItemController,
  updateCartItemController,
} from './cart.controller.js';

export const cartRoutes = Router();

cartRoutes.use(requireAuth);
cartRoutes.get('/', getCartController);
cartRoutes.post('/items', addCartItemController);
cartRoutes.patch('/items', updateCartItemController);
cartRoutes.delete('/items/:productId', removeCartItemController);
cartRoutes.post('/merge', mergeCartController);
cartRoutes.post('/acknowledge-prices', acknowledgeCartPricesController);
cartRoutes.post('/quote', quoteCartCheckoutController);
cartRoutes.delete('/', clearCartController);
