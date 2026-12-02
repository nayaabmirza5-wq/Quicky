import { Schema, model } from 'mongoose';

const shopNotifyRequestSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    productId: { type: Schema.Types.ObjectId, ref: 'Product', required: true, index: true },
    sellerId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    status: { type: String, enum: ['pending', 'notified'], default: 'pending', required: true },
  },
  { timestamps: true },
);

shopNotifyRequestSchema.index({ userId: 1, productId: 1 }, { unique: true });

export const ShopNotifyRequest = model('ShopNotifyRequest', shopNotifyRequestSchema);
