import type { RequestHandler } from 'express';
import mongoose from 'mongoose';
import { sendData } from '../../utils/apiResponse.js';
import { AppError } from '../../utils/AppError.js';
import { authenticatedUserId } from '../../utils/authenticatedUser.js';
import { AuditLog } from '../audit/auditLog.model.js';
import { Settings } from './settings.model.js';
import { deliveryPricingConfigSchema, settingsUpdateSchema } from './settings.schemas.js';
import {
  DEFAULT_CONFIRMED_DELIVERY_PRICING,
  resolveEffectiveDeliveryPricing,
} from '../orders/deliveryPricing.service.js';

function defaultDeliveryPricing() {
  return {
    baseDistanceKm: DEFAULT_CONFIRMED_DELIVERY_PRICING.baseDistanceKm,
    baseCustomerFeePaise: DEFAULT_CONFIRMED_DELIVERY_PRICING.baseCustomerFeePaise ?? 2000,
    basePartnerPayoutPaise: DEFAULT_CONFIRMED_DELIVERY_PRICING.basePartnerPayoutPaise ?? 1500,
    perAdditionalKmCustomerFeePaise: DEFAULT_CONFIRMED_DELIVERY_PRICING.perAdditionalKmCustomerFeePaise ?? 500,
    perAdditionalKmPartnerPayoutPaise: DEFAULT_CONFIRMED_DELIVERY_PRICING.perAdditionalKmPartnerPayoutPaise ?? 500,
    additionalSlabs: [] as Array<{
      label?: string;
      minDistanceKm: number;
      maxDistanceKm: number | null;
      customerFeePaise: number;
      partnerPayoutPaise: number;
    }>,
    isActive: true,
    effectiveFrom: new Date('2026-01-01T00:00:00.000Z') as Date | null,
    version: 1,
    updatedBy: null as unknown,
    updatedAt: null as Date | null,
  };
}

export const getPublicServiceArea: RequestHandler = async (_req, res) => {
  const settings = await Settings.findOne({ key: 'global' }).lean();
  if (!settings) {
    sendData(res, {
      configured: false,
      city: 'Damoh',
      state: 'Madhya Pradesh',
      deliveryEnabled: false,
      serviceableLocalities: [],
    });
    return;
  }
  const pricing = resolveEffectiveDeliveryPricing(settings.deliveryPricing);
  const effectiveNow = Boolean(
    pricing.isActive &&
    pricing.baseCustomerFeePaise != null &&
    pricing.basePartnerPayoutPaise != null &&
    pricing.effectiveFrom &&
    new Date(pricing.effectiveFrom).getTime() <= Date.now(),
  );
  sendData(res, {
    configured: settings.pickupEnabled || settings.deliveryEnabled,
    businessName: settings.businessName,
    phone: settings.phone,
    whatsapp: settings.whatsapp,
    address: settings.address,
    city: settings.city,
    state: settings.state,
    deliveryEnabled: settings.deliveryEnabled,
    pickupEnabled: settings.pickupEnabled,
    serviceableLocalities: settings.deliveryEnabled ? settings.serviceableLocalities : [],
    pickupInstructions: settings.pickupEnabled ? settings.pickupInstructions : undefined,
    paymentMethods: {
      upi: settings.upiEnabled ? { upiId: settings.upiId, qrImageUrl: settings.upiQrUrl, instructions: settings.upiInstructions } : undefined,
      cash: settings.cashEnabled ? { instructions: settings.cashInstructions } : undefined,
      razorpay: { enabled: true },
      doorstepUpi: { enabled: true },
    },
    deliveryPricingSummary: {
      configured: effectiveNow,
      isActive: Boolean(pricing.isActive),
      baseDistanceKm: pricing.baseDistanceKm ?? 3,
      effectiveFrom: pricing.effectiveFrom ?? null,
      slabCount: pricing.additionalSlabs?.length ?? 0,
      version: pricing.version ?? 1,
    },
    minLineSubtotalPaise: settings.minLineSubtotalPaise ?? 3000,
    support: {
      cityAdminPhone: settings.phone || null,
      whatsapp: settings.whatsapp || null,
      inAppEnabled: settings.inAppSupportEnabled ?? true,
    },
    policies: settings.policies,
  });
};

export const getAdminSettings: RequestHandler = async (_req, res) => {
  const settings = await Settings.findOne({ key: 'global' }).lean();
  if (!settings) {
    sendData(res, null);
    return;
  }
  sendData(res, {
    ...settings,
    deliveryPricing: settings.deliveryPricing ?? defaultDeliveryPricing(),
  });
};

export const getAdminDeliveryPricing: RequestHandler = async (_req, res) => {
  const settings = await Settings.findOne({ key: 'global' }).select('deliveryPricing').lean();
  sendData(res, settings?.deliveryPricing ?? defaultDeliveryPricing());
};

export const updateAdminDeliveryPricing: RequestHandler = async (req, res) => {
  const input = deliveryPricingConfigSchema.parse(req.body);
  const actorId = authenticatedUserId(req);
  const sortedSlabs = [...input.additionalSlabs].sort((a, b) => a.minDistanceKm - b.minDistanceKm);
  const session = await mongoose.startSession();
  let savedPricing;
  try {
    savedPricing = await session.withTransaction(async () => {
      const existing = await Settings.findOne({ key: 'global' }).session(session).lean();
      const previousPricing = existing?.deliveryPricing ?? defaultDeliveryPricing();
      const nextVersion = (previousPricing.version ?? 0) + 1;
      const nextPricing = {
        baseDistanceKm: input.baseDistanceKm,
        baseCustomerFeePaise: input.baseCustomerFeePaise,
        basePartnerPayoutPaise: input.basePartnerPayoutPaise,
        perAdditionalKmCustomerFeePaise: input.perAdditionalKmCustomerFeePaise ?? null,
        perAdditionalKmPartnerPayoutPaise: input.perAdditionalKmPartnerPayoutPaise ?? null,
        additionalSlabs: sortedSlabs,
        isActive: input.isActive,
        effectiveFrom: input.effectiveFrom ? new Date(input.effectiveFrom) : null,
        version: nextVersion,
        updatedBy: new mongoose.Types.ObjectId(actorId),
        updatedAt: new Date(),
      };
      const updated = await Settings.findOneAndUpdate(
        { key: 'global' },
        { $set: { deliveryPricing: nextPricing }, $setOnInsert: { key: 'global' } },
        { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true, session },
      );
      if (!updated) throw new AppError(500, 'INTERNAL_ERROR', 'Unable to save delivery pricing settings.');
      await AuditLog.create([{
        actorId,
        action: 'settings.delivery_pricing_updated',
        resourceType: 'settings',
        resourceId: String(updated.id),
        metadata: {
          previousVersion: previousPricing.version ?? 1,
          nextVersion,
          previous: previousPricing,
          next: nextPricing,
        },
      }], { session });
      return updated.deliveryPricing;
    });
  } finally {
    await session.endSession();
  }
  if (!savedPricing) throw new AppError(500, 'INTERNAL_ERROR', 'Unable to save delivery pricing settings.');
  sendData(res, savedPricing);
};

export const updateAdminSettings: RequestHandler = async (req, res) => {
  const input = settingsUpdateSchema.parse(req.body);
  const actorId = authenticatedUserId(req);
  const session = await mongoose.startSession();
  let settings;
  try {
    settings = await session.withTransaction(async () => {
      const existing = await Settings.findOne({ key: 'global' }).session(session).lean();
      const previousPricing = existing?.deliveryPricing ?? null;
      const updatePayload: Record<string, unknown> = { ...input };
      if (input.deliveryPricing) {
        const sortedSlabs = [...input.deliveryPricing.additionalSlabs].sort((a, b) => a.minDistanceKm - b.minDistanceKm);
        updatePayload.deliveryPricing = {
          baseDistanceKm: input.deliveryPricing.baseDistanceKm,
          baseCustomerFeePaise: input.deliveryPricing.baseCustomerFeePaise,
          basePartnerPayoutPaise: input.deliveryPricing.basePartnerPayoutPaise,
          perAdditionalKmCustomerFeePaise: input.deliveryPricing.perAdditionalKmCustomerFeePaise ?? null,
          perAdditionalKmPartnerPayoutPaise: input.deliveryPricing.perAdditionalKmPartnerPayoutPaise ?? null,
          additionalSlabs: sortedSlabs,
          isActive: input.deliveryPricing.isActive,
          effectiveFrom: input.deliveryPricing.effectiveFrom ? new Date(input.deliveryPricing.effectiveFrom) : null,
          version: (previousPricing?.version ?? 0) + 1,
          updatedBy: new mongoose.Types.ObjectId(actorId),
          updatedAt: new Date(),
        };
      }
      const updated = await Settings.findOneAndUpdate(
        { key: 'global' },
        { $set: updatePayload, $setOnInsert: { key: 'global' } },
        { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true, session },
      );
      if (!updated) throw new AppError(500, 'INTERNAL_ERROR', 'Unable to save business settings.');
      await AuditLog.create([{
        actorId,
        action: input.deliveryPricing ? 'settings.delivery_pricing_updated' : 'settings.updated',
        resourceType: 'settings',
        resourceId: String(updated.id),
        metadata: {
          changedFields: Object.keys(input),
          ...(input.deliveryPricing
            ? { previousDeliveryPricing: previousPricing, nextDeliveryPricing: updatePayload.deliveryPricing }
            : {}),
        },
      }], { session });
      return updated;
    });
  } finally {
    await session.endSession();
  }
  if (!settings) throw new AppError(500, 'INTERNAL_ERROR', 'Unable to save business settings.');
  sendData(res, settings);
};
