import { Schema, model } from 'mongoose';

const dailyClosingReportSchema = new Schema(
  {
    city: { type: String, required: true, trim: true, index: true },
    reportDate: { type: String, required: true, trim: true }, // YYYY-MM-DD in IST
    submittedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    submittedByName: { type: String, required: true, trim: true },
    summary: {
      totalOrders: { type: Number, default: 0 },
      deliveredOrders: { type: Number, default: 0 },
      pendingOrders: { type: Number, default: 0 },
      cancelledOrders: { type: Number, default: 0 },
      failedDeliveries: { type: Number, default: 0 },
      returnRequests: { type: Number, default: 0 },
      codCollectedPaise: { type: Number, default: 0 },
      hubRemittedPaise: { type: Number, default: 0 },
      openTickets: { type: Number, default: 0 },
    },
    notes: { type: String, trim: true, maxlength: 2000, default: '' },
    submittedAt: { type: Date, default: Date.now },
  },
  { timestamps: true },
);

dailyClosingReportSchema.index({ city: 1, reportDate: -1 });

export const DailyClosingReport = model('DailyClosingReport', dailyClosingReportSchema);
