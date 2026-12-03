import mongoose, { Schema, Document } from "mongoose";

export interface ISeller extends Document {
  userId: mongoose.Types.ObjectId;
  status: "ACTIVE" | "SUSPENDED";
  stepCompleted: number;
  isOnboardingComplete: boolean;

  // Step 1: Tax / Identity
  taxDetails: {
    hasGst: boolean;
    gstin?: string;
    hasEnrolmentId: boolean;
    enrolmentId?: string;
    panNumber: string;
    panCardUrl?: string;
    gstCertificateUrl?: string;
    businessName: string;
    email: string;
  };

  // Step 2: Pickup Point
  pickupAddress: {
    addressType?: "shop" | "warehouse" | "home";
    streetAddress: string;
    locality: string;
    city: string;
    state: string;
    pincode: string;
    landmark?: string;
    latitude?: number;
    longitude?: number;
    storefrontPhotoUrl?: string;
  };

  // Step 3: Bank Account (Encrypted at rest; never stored in plain text for new writes)
  bankDetails: {
    accountHolderName: string;
    bankName: string;
    accountNumber?: string;
    accountNumberEncrypted?: string;
    accountNumberLast4?: string;
    ifscCode: string;
    accountType: "SAVINGS" | "CURRENT";
    upiId?: string;
  };

  // Step 4: Store Profile & Food Regulation
  supplierDetails: {
    shgCode?: string;
    shgName: string;
    storeDisplayName?: string;
    storeDescription?: string;
    shgLeaderName: string;
    numberOfMembers: number;
    category: "HANDICRAFT" | "TEXTILES" | "FOOD" | "HERBAL";
    areaType?: "RURAL_NRLM" | "URBAN_NULM";
    blockOrUlb?: string;
    villageOrWard?: string;
    isFoodSeller: boolean;
    minShelfLifeDays?: number;
    foodSubcategory?: string;
    fssaiNumber?: string;
    district: string;
  };

  // Store Operating Hours & Split-Shift Schedule
  operatingHours?: {
    openTime: string;
    closeTime: string;
    splitShift?: {
      enabled: boolean;
      breakStart: string;
      breakEnd: string;
    };
    weeklyOffDays?: string[];
    isClosedOverride?: boolean;
  };

  // Shop Branding Images
  shopImages?: {
    logoUrl?: string;
    coverUrl?: string;
    galleryUrls?: string[];
  };

  // Pending Bank / GST compliance change awaiting City Admin approval
  pendingComplianceChange?: {
    status: "pending" | "approved" | "rejected";
    requestedAt: Date;
    reviewedAt?: Date;
    reviewedBy?: mongoose.Types.ObjectId;
    reviewNote?: string;
    gstin?: string;
    enrolmentId?: string;
    fssaiNumber?: string;
    bankDetails?: {
      accountHolderName: string;
      bankName: string;
      accountNumberEncrypted?: string;
      accountNumberLast4?: string;
      ifscCode: string;
      accountType: "SAVINGS" | "CURRENT";
      upiId?: string;
    };
  };

  // Account deletion / deactivation request (City Admin reviewed; history preserved)
  deletionRequest?: {
    status: "none" | "pending" | "approved" | "rejected";
    reason?: string;
    requestedAt?: Date;
    reviewedAt?: Date;
    reviewedBy?: mongoose.Types.ObjectId;
    reviewNote?: string;
  };

  // Seller-authorized temporary City Admin access (OTP/PIN, max 24h)
  temporaryAdminAccess?: {
    status: "none" | "requested" | "active" | "revoked" | "expired";
    requestedBy?: mongoose.Types.ObjectId;
    requestedAt?: Date;
    otpHash?: string;
    otpExpiresAt?: Date;
    grantedTo?: mongoose.Types.ObjectId;
    scope?: string[];
    durationHours?: number;
    grantedAt?: Date;
    expiresAt?: Date;
    revokedAt?: Date;
  };

  // Shop rating & failure penalty tracking
  rating?: {
    average: number;
    count: number;
    penaltyDeductions: number;
  };
}

const SellerSchema = new Schema<ISeller>(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, unique: true },
    status: { type: String, enum: ["ACTIVE", "SUSPENDED"], default: "ACTIVE" },
    stepCompleted: { type: Number, default: 4 },
    isOnboardingComplete: { type: Boolean, default: true },

    taxDetails: {
      hasGst: { type: Boolean, default: false },
      gstin: { type: String, uppercase: true, trim: true },
      hasEnrolmentId: { type: Boolean, default: false },
      enrolmentId: { type: String, uppercase: true, trim: true },
      panNumber: { type: String, uppercase: true, trim: true },
      panCardUrl: { type: String, trim: true },
      gstCertificateUrl: { type: String, trim: true },
      businessName: { type: String, trim: true },
      email: { type: String, trim: true },
    },
    pickupAddress: {
      addressType: { type: String, enum: ["shop", "warehouse", "home"], default: "shop" },
      streetAddress: { type: String, required: true },
      locality: String,
      city: { type: String, required: true },
      state: { type: String, required: true },
      pincode: { type: String, required: true },
      landmark: String,
      latitude: Number,
      longitude: Number,
      storefrontPhotoUrl: { type: String, trim: true },
    },
    bankDetails: {
      accountHolderName: { type: String, required: true },
      bankName: String,
      accountNumber: { type: String, select: false },
      accountNumberEncrypted: { type: String, select: false },
      accountNumberLast4: { type: String, trim: true },
      ifscCode: { type: String, uppercase: true, trim: true, required: true },
      accountType: { type: String, enum: ["SAVINGS", "CURRENT"], default: "SAVINGS" },
      upiId: { type: String, trim: true },
    },
    supplierDetails: {
      shgCode: { type: String, trim: true, uppercase: true },
      shgName: { type: String, required: true },
      storeDisplayName: { type: String, trim: true },
      storeDescription: { type: String, trim: true },
      shgLeaderName: { type: String, required: true },
      numberOfMembers: { type: Number, default: 10 },
      category: { type: String, enum: ["HANDICRAFT", "TEXTILES", "FOOD", "HERBAL"], required: true },
      areaType: { type: String, enum: ["RURAL_NRLM", "URBAN_NULM"], default: "RURAL_NRLM" },
      blockOrUlb: { type: String, trim: true },
      villageOrWard: { type: String, trim: true },
      isFoodSeller: { type: Boolean, default: false },
      minShelfLifeDays: { type: Number, default: 30 },
      foodSubcategory: { type: String, trim: true },
      fssaiNumber: { type: String, trim: true },
      district: { type: String, required: true },
    },
    operatingHours: {
      openTime: { type: String, default: '09:30' },
      closeTime: { type: String, default: '20:30' },
      splitShift: {
        enabled: { type: Boolean, default: false },
        breakStart: { type: String, default: '13:30' },
        breakEnd: { type: String, default: '16:30' },
      },
      weeklyOffDays: { type: [String], default: [] },
      isClosedOverride: { type: Boolean, default: false },
    },
    shopImages: {
      logoUrl: { type: String, trim: true },
      coverUrl: { type: String, trim: true },
      galleryUrls: { type: [String], default: [] },
    },
    pendingComplianceChange: {
      status: { type: String, enum: ["pending", "approved", "rejected"] },
      requestedAt: Date,
      reviewedAt: Date,
      reviewedBy: { type: Schema.Types.ObjectId, ref: "User" },
      reviewNote: { type: String, trim: true, maxlength: 500 },
      gstin: { type: String, uppercase: true, trim: true },
      enrolmentId: { type: String, uppercase: true, trim: true },
      fssaiNumber: { type: String, trim: true },
      bankDetails: {
        accountHolderName: String,
        bankName: String,
        accountNumberEncrypted: { type: String, select: false },
        accountNumberLast4: String,
        ifscCode: { type: String, uppercase: true, trim: true },
        accountType: { type: String, enum: ["SAVINGS", "CURRENT"] },
        upiId: String,
      },
    },
    deletionRequest: {
      status: { type: String, enum: ["none", "pending", "approved", "rejected"], default: "none" },
      reason: { type: String, trim: true, maxlength: 1000 },
      requestedAt: Date,
      reviewedAt: Date,
      reviewedBy: { type: Schema.Types.ObjectId, ref: "User" },
      reviewNote: { type: String, trim: true, maxlength: 500 },
    },
    temporaryAdminAccess: {
      status: { type: String, enum: ["none", "requested", "active", "revoked", "expired"], default: "none" },
      requestedBy: { type: Schema.Types.ObjectId, ref: "User" },
      requestedAt: Date,
      otpHash: { type: String, select: false },
      otpExpiresAt: Date,
      grantedTo: { type: Schema.Types.ObjectId, ref: "User" },
      scope: { type: [String], default: [] },
      durationHours: Number,
      grantedAt: Date,
      expiresAt: Date,
      revokedAt: Date,
    },
    rating: {
      average: { type: Number, min: 0, max: 5, default: 5 },
      count: { type: Number, min: 0, default: 0 },
      penaltyDeductions: { type: Number, min: 0, default: 0 },
    },
  },
  { timestamps: true }
);

export const Seller = (mongoose.models.Seller as mongoose.Model<ISeller>) || mongoose.model<ISeller>("Seller", SellerSchema);
