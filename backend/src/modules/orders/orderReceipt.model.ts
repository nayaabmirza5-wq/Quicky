import { Schema, model } from 'mongoose';
import type { InferSchemaType } from 'mongoose';

export const ORDER_DOCUMENT_TYPES = [
  'ORDER_RECEIPT',
  'PAYMENT_RECEIPT',
  'SELLER_TAX_INVOICE',
  'SELLER_BILL_OF_SUPPLY',
  'CREDIT_NOTE_REFUND',
] as const;

export type OrderDocumentType = (typeof ORDER_DOCUMENT_TYPES)[number];

const orderDocumentSchema = new Schema(
  {
    orderId: { type: Schema.Types.ObjectId, ref: 'Order', required: true, index: true },
    parentOrderReference: { type: String, required: true, trim: true, index: true },
    subOrderId: { type: Schema.Types.ObjectId, default: null },
    sellerId: { type: Schema.Types.ObjectId, ref: 'User', default: null, index: true },
    customerId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    city: { type: String, trim: true, index: true },
    documentNumber: { type: String, required: true, unique: true, trim: true },
    documentType: { type: String, enum: [...ORDER_DOCUMENT_TYPES], required: true },
    documentTitle: { type: String, required: true, trim: true },
    issuedAt: { type: Date, required: true, default: Date.now },
    snapshot: { type: Schema.Types.Mixed, required: true },
    pdfStoragePath: { type: String, trim: true },
    pdfSizeBytes: { type: Number, min: 0 },
  },
  { timestamps: true },
);

// Prevent duplicate issuance for the same (order, documentType, seller)
orderDocumentSchema.index(
  { orderId: 1, documentType: 1, sellerId: 1 },
  { unique: true },
);

export const OrderDocument = model('OrderDocument', orderDocumentSchema);
export type OrderDocumentRecord = InferSchemaType<typeof orderDocumentSchema>;
