import { Schema, model } from 'mongoose';

const sellerApplicationSchema = new Schema(
  {
    shgName: { type: String, trim: true, required: true, maxlength: 160 },
    representative: { type: String, trim: true, required: true, maxlength: 120 },
    phoneE164: { type: String, required: true, maxlength: 13 },
    city: { type: String, trim: true, required: true, maxlength: 100 },
    registeredAddress: { type: String, trim: true, required: true, maxlength: 500 },
    latitude: { type: Number, min: -90, max: 90 },
    longitude: { type: Number, min: -180, max: 180 },
    storeDescription: { type: String, trim: true, maxlength: 1000, default: '' },
    primaryCategoryId: { type: String, trim: true },
    primaryCategoryName: { type: String, trim: true },
    primarySubcategoryId: { type: String, trim: true },
    primarySubcategoryName: { type: String, trim: true },
    primaryProductType: { type: String, trim: true, required: true, maxlength: 160 },
    primaryClassificationStatus: { type: String, enum: ['classified', 'needs_review'], default: 'needs_review', required: true },
    primaryClassificationNote: { type: String, trim: true, maxlength: 500 },
    fssaiRegistrationNumber: { type: String, trim: true, maxlength: 14 },
    fssaiStatus: { type: String, enum: ['not_required', 'pending', 'verified', 'needs_info'], default: 'not_required', required: true },
    ownerEmail: { type: String, trim: true, lowercase: true, maxlength: 160 },
    houseNumber: { type: String, trim: true, maxlength: 80 },
    streetArea: { type: String, trim: true, maxlength: 200 },
    locality: { type: String, trim: true, maxlength: 120 },
    district: { type: String, trim: true, maxlength: 100 },
    state: { type: String, trim: true, maxlength: 100 },
    pinCode: { type: String, trim: true, maxlength: 10 },
    shopContactPhone: { type: String, trim: true, maxlength: 20 },
    gstType: { type: String, enum: ['gstin', 'enrolment', 'exempt'], default: 'exempt' },
    gstin: { type: String, trim: true, uppercase: true, maxlength: 15 },
    enrolmentId: { type: String, trim: true, uppercase: true, maxlength: 30 },
    panNumber: { type: String, trim: true, uppercase: true, maxlength: 10 },
    businessDocuments: {
      type: [{ label: { type: String, trim: true, maxlength: 120 }, url: { type: String, trim: true, maxlength: 1000 } }],
      default: [],
    },
    bankDetails: {
      accountHolderName: { type: String, trim: true, maxlength: 120 },
      bankName: { type: String, trim: true, maxlength: 120 },
      accountNumberEncrypted: { type: String, select: false },
      accountNumberLast4: { type: String, trim: true, maxlength: 4 },
      ifscCode: { type: String, trim: true, uppercase: true, maxlength: 11 },
      accountType: { type: String, enum: ['SAVINGS', 'CURRENT'], default: 'SAVINGS' },
      upiId: { type: String, trim: true, maxlength: 120 },
    },
    shopImages: {
      logoUrl: { type: String, trim: true, maxlength: 1000 },
      coverUrl: { type: String, trim: true, maxlength: 1000 },
      galleryUrls: { type: [String], default: [] },
    },
    registrationMethod: { type: String, enum: ['self', 'city_admin'], default: 'self' },
    status: {
      type: String,
      enum: ['draft', 'submitted', 'under_review', 'correction_required', 'approved', 'rejected', 'pending', 'needs_info'],
      default: 'submitted',
      required: true,
    },
    reviewNote: { type: String, trim: true, maxlength: 1000 },
    reviewedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    reviewedAt: Date,
    statusHistory: {
      type: [
        {
          status: { type: String, required: true },
          note: { type: String, trim: true, maxlength: 1000 },
          actorId: { type: Schema.Types.ObjectId, ref: 'User' },
          at: { type: Date, default: Date.now },
        },
      ],
      default: [],
    },
    sellerId: { type: Schema.Types.ObjectId, ref: 'User', index: true },
  },
  { timestamps: true },
);

sellerApplicationSchema.index({ city: 1, status: 1, createdAt: -1 });

export const SellerApplication = model('SellerApplication', sellerApplicationSchema);
