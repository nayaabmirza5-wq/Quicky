import { createHash } from 'node:crypto';
import type { RequestHandler } from 'express';
import { z } from 'zod';
import { sendData } from '../../utils/apiResponse.js';
import { AppError } from '../../utils/AppError.js';
import { authenticatedUserId } from '../../utils/authenticatedUser.js';
import { Order } from '../orders/order.model.js';
import { PaymentTransaction } from './paymentTransaction.model.js';
import { CustomerNotification } from '../notifications/customerNotification.model.js';
import { logger } from '../../utils/logger.js';
import {
  isRazorpayConfigured,
  getRazorpayKeyId,
  createRazorpayOrder,
  verifyRazorpayPaymentSignature,
  verifyRazorpayWebhookSignature,
} from './razorpay.service.js';

export const getRazorpayConfig: RequestHandler = (_req, res) => {
  sendData(res, {
    configured: isRazorpayConfigured(),
    keyId: getRazorpayKeyId(),
  });
};

const createOrderBodySchema = z.object({
  orderId: z.string().trim().min(1),
});

export const createRazorpayOrderController: RequestHandler = async (req, res) => {
  const { orderId } = createOrderBodySchema.parse(req.body);
  const customerId = authenticatedUserId(req);

  const order = await Order.findOne({ _id: orderId, customerId });
  if (!order) {
    throw new AppError(404, 'NOT_FOUND', 'Order not found.');
  }

  if (order.paymentStatus === 'confirmed') {
    throw new AppError(409, 'ALREADY_PAID', 'This order has already been paid and confirmed.');
  }

  if (order.fulfilmentStatus === 'cancelled') {
    throw new AppError(409, 'ORDER_CANCELLED', 'Cannot initiate payment for a cancelled order.');
  }

  // Reuse existing uncaptured Razorpay order if one was already created for this order to prevent duplicate charges
  const existingTx = await PaymentTransaction.findOne({
    orderId: order._id,
    status: 'created',
  }).lean();
  if (existingTx?.gatewayOrderId) {
    sendData(res, {
      razorpayOrderId: existingTx.gatewayOrderId,
      amount: existingTx.amountPaise,
      currency: existingTx.currency,
      keyId: getRazorpayKeyId() || 'rzp_test_placeholder_key',
      mode: existingTx.mode,
      orderReference: order.orderReference,
      customerName: order.customerName,
      customerPhone: order.customerPhoneE164,
    });
    return;
  }

  const razorpayOrder = await createRazorpayOrder({
    amountPaise: order.totalPaise,
    receipt: order.orderReference,
    notes: {
      quickyOrderId: order._id.toString(),
      orderReference: order.orderReference,
      customerPhone: order.customerPhoneE164 || '',
    },
  });

  await Promise.all([
    Order.updateOne(
      { _id: order._id },
      { $set: { 'razorpay.orderId': razorpayOrder.id } },
    ),
    PaymentTransaction.create({
      orderId: order._id,
      orderReference: order.orderReference,
      customerId: order.customerId,
      gateway: 'razorpay',
      gatewayOrderId: razorpayOrder.id,
      amountPaise: razorpayOrder.amount,
      currency: razorpayOrder.currency || 'INR',
      mode: razorpayOrder.mode,
      status: 'created',
      verifiedSignature: false,
    }),
  ]);

  sendData(res, {
    razorpayOrderId: razorpayOrder.id,
    amount: razorpayOrder.amount,
    currency: razorpayOrder.currency,
    keyId: razorpayOrder.keyId,
    mode: razorpayOrder.mode,
    orderReference: order.orderReference,
    customerName: order.customerName,
    customerPhone: order.customerPhoneE164,
  });
};

const verifyPaymentBodySchema = z.object({
  orderId: z.string().trim().min(1),
  razorpayOrderId: z.string().trim().min(1),
  razorpayPaymentId: z.string().trim().min(1),
  razorpaySignature: z.string().trim().min(1),
});

export const verifyRazorpayPaymentController: RequestHandler = async (req, res) => {
  const { orderId, razorpayOrderId, razorpayPaymentId, razorpaySignature } = verifyPaymentBodySchema.parse(req.body);
  const customerId = authenticatedUserId(req);

  const order = await Order.findOne({ _id: orderId, customerId });
  if (!order) {
    throw new AppError(404, 'NOT_FOUND', 'Order not found.');
  }

  if (order.razorpay?.orderId && order.razorpay.orderId !== razorpayOrderId) {
    throw new AppError(400, 'ORDER_MISMATCH', 'Payment order reference does not match this order.');
  }

  // Idempotent return if already captured with the same payment ID
  if (order.paymentStatus === 'confirmed') {
    sendData(res, {
      verified: true,
      paymentStatus: 'confirmed',
      orderReference: order.orderReference,
      alreadyConfirmed: true,
    });
    return;
  }

  const isValid = verifyRazorpayPaymentSignature({
    razorpayOrderId,
    razorpayPaymentId,
    razorpaySignature,
  });

  if (!isValid) {
    logger.warn('Razorpay payment signature mismatch', { orderId, razorpayOrderId, razorpayPaymentId });
    await PaymentTransaction.updateOne(
      { gatewayOrderId: razorpayOrderId, status: 'created' },
      { $set: { status: 'failed' } },
    ).catch(() => {});
    throw new AppError(400, 'INVALID_PAYMENT_SIGNATURE', 'Payment verification failed. Signature mismatch.');
  }

  // Atomic check-and-set to prevent duplicate payment processing
  const updatedOrder = await Order.findOneAndUpdate(
    { _id: order._id, paymentStatus: { $ne: 'confirmed' } },
    {
      $set: {
        paymentStatus: 'confirmed',
        'razorpay.orderId': razorpayOrderId,
        'razorpay.paymentId': razorpayPaymentId,
        'razorpay.signature': razorpaySignature,
      },
      $push: {
        paymentEvents: {
          status: 'confirmed',
          actorId: customerId,
          note: `Razorpay payment verified server-side. Payment ID: ${razorpayPaymentId}`,
          createdAt: new Date(),
        },
      },
    },
    { new: true },
  );

  await PaymentTransaction.findOneAndUpdate(
    { gatewayOrderId: razorpayOrderId },
    {
      $set: {
        gatewayPaymentId: razorpayPaymentId,
        status: 'captured',
        verifiedSignature: true,
      },
      $setOnInsert: {
        orderId: order._id,
        orderReference: order.orderReference,
        customerId: order.customerId,
        gateway: 'razorpay',
        amountPaise: order.totalPaise,
        currency: 'INR',
        mode: isRazorpayConfigured() ? 'live' : 'mock',
      },
    },
    { upsert: true },
  );

  if (updatedOrder) {
    await CustomerNotification.create({
      userId: order.customerId,
      category: 'payment',
      title: 'Payment Confirmed',
      body: `Payment of ₹${(order.totalPaise / 100).toFixed(2)} for order ${order.orderReference} has been verified.`,
      orderId: order._id,
      orderReference: order.orderReference,
    }).catch(() => {});
  }

  logger.info('Razorpay payment confirmed successfully', {
    orderId: order._id.toString(),
    orderReference: order.orderReference,
    razorpayPaymentId,
  });

  sendData(res, {
    verified: true,
    paymentStatus: 'confirmed',
    orderReference: updatedOrder?.orderReference ?? order.orderReference,
  });
};

export const razorpayWebhookController: RequestHandler = async (req, res) => {
  const signature = req.headers['x-razorpay-signature'] as string | undefined;
  if (!signature) {
    res.status(400).json({ error: 'Missing webhook signature' });
    return;
  }

  const rawBody = (req as { rawBody?: string }).rawBody
    ?? (Buffer.isBuffer(req.body) ? req.body.toString('utf8') : typeof req.body === 'string' ? req.body : JSON.stringify(req.body));
  const isValid = verifyRazorpayWebhookSignature(rawBody, signature);

  if (!isValid) {
    logger.warn('Razorpay webhook signature verification failed');
    res.status(400).json({ error: 'Invalid webhook signature' });
    return;
  }

  const event = (Buffer.isBuffer(req.body) ? JSON.parse(rawBody) : req.body) as {
    event?: string;
    payload?: { payment?: { entity?: { order_id?: string; id?: string } } };
  };
  const payloadHash = createHash('sha256').update(rawBody).digest('hex');
  logger.info('Razorpay webhook event received', { event: event.event });

  if (event.event === 'payment.captured' || event.event === 'order.paid') {
    const rzpOrderId = event.payload?.payment?.entity?.order_id;
    const rzpPaymentId = event.payload?.payment?.entity?.id;

    if (rzpOrderId) {
      const order = await Order.findOneAndUpdate(
        { 'razorpay.orderId': rzpOrderId, paymentStatus: { $ne: 'confirmed' } },
        {
          $set: {
            paymentStatus: 'confirmed',
            ...(rzpPaymentId ? { 'razorpay.paymentId': rzpPaymentId } : {}),
          },
        },
        { new: true },
      );

      await PaymentTransaction.updateOne(
        { gatewayOrderId: rzpOrderId },
        {
          $set: {
            status: 'captured',
            verifiedSignature: true,
            ...(rzpPaymentId ? { gatewayPaymentId: rzpPaymentId } : {}),
          },
          $push: {
            webhookEvents: { event: event.event, receivedAt: new Date(), payloadHash },
          },
        },
      );

      if (order) {
        await CustomerNotification.create({
          userId: order.customerId,
          category: 'payment',
          title: 'Payment Confirmed',
          body: `Payment for order ${order.orderReference} has been confirmed.`,
          orderId: order._id,
          orderReference: order.orderReference,
        }).catch(() => {});
      }
    }
  } else if (event.event === 'payment.failed') {
    const rzpOrderId = event.payload?.payment?.entity?.order_id;
    if (rzpOrderId) {
      await PaymentTransaction.updateOne(
        { gatewayOrderId: rzpOrderId, status: 'created' },
        {
          $set: { status: 'failed' },
          $push: { webhookEvents: { event: event.event, receivedAt: new Date(), payloadHash } },
        },
      );
    }
  }

  res.status(200).json({ status: 'ok' });
};
