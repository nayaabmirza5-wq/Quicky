import { Schema, model } from 'mongoose';

const cityAdminCashCollectionSchema = new Schema(
  {
    collectionRef: { type: String, required: true, unique: true, trim: true },
    city: { type: String, required: true, trim: true, index: true },
    amountPaise: { type: Number, required: true, min: 1 },
    source: {
      type: String,
      enum: ['hub_cash_other', 'seller_cash', 'customer_hub_payment', 'other_authorized'],
      default: 'other_authorized',
      required: true,
    },
    relatedOrderRef: { type: String, trim: true, maxlength: 80 },
    relatedPartyName: { type: String, trim: true, maxlength: 120 },
    notes: { type: String, trim: true, maxlength: 600 },
    recordedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    recordedByName: { type: String, required: true, trim: true },
    collectedAt: { type: Date, default: Date.now, required: true },
  },
  { timestamps: true },
);

cityAdminCashCollectionSchema.index({ city: 1, collectedAt: -1 });

export const CityAdminCashCollection = model('CityAdminCashCollection', cityAdminCashCollectionSchema);

const settlementAuditEntrySchema = new Schema(
  {
    actorId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    actorName: { type: String, required: true, trim: true },
    actorRole: { type: String, required: true, trim: true },
    action: { type: String, required: true, trim: true },
    previousStatus: { type: String, trim: true },
    newStatus: { type: String, trim: true },
    amountPaise: { type: Number },
    referenceNumber: { type: String, trim: true },
    note: { type: String, trim: true, maxlength: 1000 },
    timestamp: { type: Date, default: Date.now },
  },
  { _id: false },
);

const cityAdminDailySettlementSchema = new Schema(
  {
    city: { type: String, required: true, trim: true, index: true },
    settlementDate: { type: String, required: true, trim: true }, // YYYY-MM-DD (IST)
    cityAdminId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    cityAdminName: { type: String, required: true, trim: true },

    openingBalancePaise: { type: Number, default: 0 },
    cashCollectedPaise: { type: Number, default: 0 },
    totalCashHeldPaise: { type: Number, default: 0 },

    deposit: {
      depositDate: { type: String, trim: true },
      amountPaise: { type: Number, default: 0 },
      bankAccountUsed: { type: String, trim: true, maxlength: 120 },
      method: { type: String, trim: true, maxlength: 60 },
      referenceNumber: { type: String, trim: true, maxlength: 100 },
      proofUrl: { type: String, trim: true },
      remarks: { type: String, trim: true, maxlength: 1000 },
      confirmedMatchesCash: { type: Boolean, default: false },
      submittedAt: Date,
      status: {
        type: String,
        enum: ['pending_deposit', 'deposit_submitted', 'under_verification', 'verified', 'rejected', 'correction_required'],
        default: 'pending_deposit',
      },
      verifiedBy: { type: Schema.Types.ObjectId, ref: 'User' },
      verifiedByName: { type: String, trim: true },
      verifiedAt: Date,
      verificationNote: { type: String, trim: true, maxlength: 1000 },
    },

    transfer: {
      transferDate: { type: String, trim: true },
      amountPaise: { type: Number, default: 0 },
      method: { type: String, trim: true, maxlength: 60 },
      utrNumber: { type: String, trim: true, maxlength: 100 },
      proofUrl: { type: String, trim: true },
      remarks: { type: String, trim: true, maxlength: 1000 },
      submittedAt: Date,
      status: {
        type: String,
        enum: ['transfer_pending', 'transfer_submitted', 'under_verification', 'verified', 'failed', 'correction_required'],
        default: 'transfer_pending',
      },
      verifiedBy: { type: Schema.Types.ObjectId, ref: 'User' },
      verifiedByName: { type: String, trim: true },
      verifiedAt: Date,
      verificationNote: { type: String, trim: true, maxlength: 1000 },
    },

    settlementStatus: {
      type: String,
      enum: [
        'not_started',
        'cash_collected',
        'awaiting_bank_deposit',
        'deposit_submitted',
        'awaiting_quicky_transfer',
        'transfer_submitted',
        'under_super_admin_verification',
        'partially_settled',
        'completed',
        'discrepancy_detected',
      ],
      default: 'not_started',
      index: true,
    },

    discrepancyPaise: { type: Number, default: 0 },
    discrepancyExplanation: { type: String, trim: true, maxlength: 1000 },
    discrepancyResolutionNote: { type: String, trim: true, maxlength: 1000 },
    auditTrail: { type: [settlementAuditEntrySchema], default: [] },
  },
  { timestamps: true },
);

cityAdminDailySettlementSchema.index({ city: 1, settlementDate: -1 });

export const CityAdminDailySettlement = model('CityAdminDailySettlement', cityAdminDailySettlementSchema);
