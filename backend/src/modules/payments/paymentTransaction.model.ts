import { Schema, model } from 'mongoose';

const webhookEventSchema = new Schema(
  {
    event: { type: String, required: true, trim: true },
    receivedAt: { type: Date, default: Date.now, required: true },
    payloadHash: { type: String, trim: true },
  },
  { _id: false },
);

const paymentTransactionSchema = new Schema(
  {
    orderId: { type: Schema.Types.ObjectId, ref: 'Order', required: true, index: true },
    orderReference: { type: String, required: true, trim: true },
    customerId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    gateway: { type: String, enum: ['razorpay'], default: 'razorpay', required: true },
    gatewayOrderId: { type: String, trim: true, index: { unique: true, sparse: true } },
    gatewayPaymentId: { type: String, trim: true, index: { unique: true, sparse: true } },
    amountPaise: { type: Number, required: true, min: 1 },
    currency: { type: String, default: 'INR', required: true },
    mode: { type: String, enum: ['live', 'mock'], default: 'live', required: true },
    status: {
      type: String,
      enum: ['created', 'captured', 'failed', 'refunded'],
      default: 'created',
      required: true,
      index: true,
    },
    verifiedSignature: { type: Boolean, default: false, required: true },
    webhookEvents: { type: [webhookEventSchema], default: [] },
  },
  { timestamps: true },
);

export const PaymentTransaction = model('PaymentTransaction', paymentTransactionSchema);
