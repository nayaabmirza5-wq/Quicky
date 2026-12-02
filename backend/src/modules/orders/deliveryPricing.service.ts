import { AppError } from '../../utils/AppError.js';
import { haversineDistanceKm } from './order.transitions.js';

export const CONFIRMED_BASE_DISTANCE_KM = 3;
export const CONFIRMED_BASE_CUSTOMER_FEE_PAISE = 2000; // ₹20 up to 3 km
export const CONFIRMED_BASE_PARTNER_PAYOUT_PAISE = 1500; // ₹15 up to 3 km
export const CONFIRMED_PER_KM_CUSTOMER_FEE_PAISE = 500; // +₹5 per started km beyond 3 km
export const CONFIRMED_PER_KM_PARTNER_PAYOUT_PAISE = 500; // +₹5 per started km beyond 3 km

export interface DeliveryPricingSlab {
  label?: string | null | undefined;
  minDistanceKm: number;
  maxDistanceKm?: number | null | undefined;
  customerFeePaise: number;
  partnerPayoutPaise: number;
}

export interface DeliveryPricingConfig {
  baseDistanceKm: number;
  baseCustomerFeePaise?: number | null | undefined;
  basePartnerPayoutPaise?: number | null | undefined;
  perAdditionalKmCustomerFeePaise?: number | null | undefined;
  perAdditionalKmPartnerPayoutPaise?: number | null | undefined;
  additionalSlabs?: DeliveryPricingSlab[] | undefined;
  isActive: boolean;
  effectiveFrom?: Date | string | null | undefined;
  version?: number | null | undefined;
}

export const DEFAULT_CONFIRMED_DELIVERY_PRICING: DeliveryPricingConfig = {
  baseDistanceKm: CONFIRMED_BASE_DISTANCE_KM,
  baseCustomerFeePaise: CONFIRMED_BASE_CUSTOMER_FEE_PAISE,
  basePartnerPayoutPaise: CONFIRMED_BASE_PARTNER_PAYOUT_PAISE,
  perAdditionalKmCustomerFeePaise: CONFIRMED_PER_KM_CUSTOMER_FEE_PAISE,
  perAdditionalKmPartnerPayoutPaise: CONFIRMED_PER_KM_PARTNER_PAYOUT_PAISE,
  additionalSlabs: [],
  isActive: true,
  effectiveFrom: '2026-01-01T00:00:00.000Z',
  version: 1,
};

/**
 * Resolves the active Settings.deliveryPricing record.
 * Falls back to the confirmed Quicky pricing only when legacy Settings documents
 * have no deliveryPricing subdocument stored yet; respects any explicitly saved admin config.
 */
export function resolveEffectiveDeliveryPricing(
  rawConfig: DeliveryPricingConfig | null | undefined,
): DeliveryPricingConfig {
  if (!rawConfig) {
    return { ...DEFAULT_CONFIRMED_DELIVERY_PRICING, additionalSlabs: [] };
  }
  return rawConfig;
}

export interface GeoPoint {
  latitude?: number | null | undefined;
  longitude?: number | null | undefined;
}

export interface ShopLocationInput {
  sellerId: string;
  sellerName?: string | undefined;
  latitude?: number | null | undefined;
  longitude?: number | null | undefined;
}

export interface ApplicableDeliverySlab {
  type: 'base' | 'additional';
  label: string;
  minDistanceKm: number;
  maxDistanceKm: number | null;
}

export interface ShopDistanceDetail {
  sellerId: string;
  sellerName?: string | undefined;
  distanceKm: number;
}

export interface DeliveryCalculationResult {
  farthestShopDistanceKm: number;
  farthestShopSellerId: string;
  farthestShopName?: string | undefined;
  shopCount: number;
  shopDistances: ShopDistanceDetail[];
  applicableSlab: ApplicableDeliverySlab;
  customerDeliveryFeePaise: number;
  deliveryPartnerPayoutPaise: number;
  configVersion: number | null;
  configEffectiveFrom: string | null;
  calculatedAt: string;
}

export type DeliveryCalculationErrorCode =
  | 'DELIVERY_CONFIG_MISSING'
  | 'DELIVERY_CONFIG_INACTIVE'
  | 'DELIVERY_CONFIG_NOT_EFFECTIVE'
  | 'DELIVERY_PRICING_UNSET'
  | 'DELIVERY_SLABS_INVALID'
  | 'DELIVERY_SLAB_NOT_FOUND'
  | 'CUSTOMER_LOCATION_INVALID'
  | 'SHOP_LOCATION_INVALID'
  | 'NO_SHOPS_SELECTED';

export interface DeliveryCalculationFailure {
  ok: false;
  code: DeliveryCalculationErrorCode;
  statusCode: number;
  message: string;
}

export type DeliveryCalculationOutcome =
  | { ok: true; data: DeliveryCalculationResult }
  | DeliveryCalculationFailure;

export interface RiderPickupStopInput {
  sellerId: string;
  sellerName?: string | null | undefined;
  latitude?: number | null | undefined;
  longitude?: number | null | undefined;
  pickedUp?: boolean | null | undefined;
}

export interface OrderedRiderPickupStop<T extends RiderPickupStopInput> {
  stopIndex: number;
  stop: T;
  distanceFromPreviousKm: number;
}

export interface RiderPickupRouteResult<T extends RiderPickupStopInput> {
  orderedStops: Array<OrderedRiderPickupStop<T>>;
  finalDeliveryLegKm: number;
  totalRouteDistanceKm: number;
}

export function isValidCoordinatePair(
  latitude: number | null | undefined,
  longitude: number | null | undefined,
): latitude is number {
  return (
    typeof latitude === 'number' &&
    typeof longitude === 'number' &&
    Number.isFinite(latitude) &&
    Number.isFinite(longitude) &&
    latitude >= -90 &&
    latitude <= 90 &&
    longitude >= -180 &&
    longitude <= 180
  );
}

function isNonNegativeInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0;
}

function formatSlabLabel(minKm: number, maxKm: number | null, customLabel?: string | null): string {
  const trimmed = customLabel?.trim();
  if (trimmed) return trimmed;
  if (maxKm === null) return `Above ${minKm} km`;
  return `${minKm}–${maxKm} km`;
}

export function validateSlabsStructure(
  baseDistanceKm: number,
  slabs: DeliveryPricingSlab[],
): string | null {
  if (!Number.isFinite(baseDistanceKm) || baseDistanceKm <= 0) {
    return 'Base delivery distance must be greater than 0 km.';
  }
  const sorted = [...slabs].sort((a, b) => a.minDistanceKm - b.minDistanceKm);
  for (let i = 0; i < sorted.length; i++) {
    const slab = sorted[i]!;
    if (!Number.isFinite(slab.minDistanceKm) || slab.minDistanceKm < baseDistanceKm) {
      return `Additional slab starting at ${slab.minDistanceKm} km must be at or beyond the ${baseDistanceKm} km base distance.`;
    }
    if (slab.maxDistanceKm !== null && slab.maxDistanceKm !== undefined) {
      if (!Number.isFinite(slab.maxDistanceKm) || slab.maxDistanceKm <= slab.minDistanceKm) {
        return `Additional slab upper bound (${slab.maxDistanceKm} km) must be greater than its lower bound (${slab.minDistanceKm} km).`;
      }
    }
    if (!isNonNegativeInteger(slab.customerFeePaise)) {
      return 'Each delivery slab must define a valid non-negative customer delivery fee.';
    }
    if (!isNonNegativeInteger(slab.partnerPayoutPaise)) {
      return 'Each delivery slab must define a valid non-negative delivery partner payout.';
    }
    if (i > 0) {
      const prev = sorted[i - 1]!;
      if (prev.maxDistanceKm === null || prev.maxDistanceKm === undefined) {
        return 'An open-ended delivery slab must be the final slab.';
      }
      if (slab.minDistanceKm < prev.maxDistanceKm) {
        return `Delivery slabs overlap between ${prev.minDistanceKm}–${prev.maxDistanceKm} km and ${slab.minDistanceKm}–${slab.maxDistanceKm ?? '∞'} km.`;
      }
    }
  }
  return null;
}

export function evaluateDeliveryCharge(params: {
  customerLocation: GeoPoint | null | undefined;
  shops: ShopLocationInput[];
  config: DeliveryPricingConfig | null | undefined;
  now?: Date;
}): DeliveryCalculationOutcome {
  const now = params.now ?? new Date();
  const { customerLocation, config } = params;

  if (!config) {
    return {
      ok: false,
      code: 'DELIVERY_CONFIG_MISSING',
      statusCode: 503,
      message: 'Delivery pricing is not configured yet. Please try again later.',
    };
  }

  if (!config.isActive) {
    return {
      ok: false,
      code: 'DELIVERY_CONFIG_INACTIVE',
      statusCode: 503,
      message: 'Delivery pricing rules are currently inactive. Order placement is unavailable until delivery pricing is activated.',
    };
  }

  if (!config.effectiveFrom) {
    return {
      ok: false,
      code: 'DELIVERY_CONFIG_NOT_EFFECTIVE',
      statusCode: 503,
      message: 'Delivery pricing effective date and time is not set yet.',
    };
  }

  const effectiveDate = config.effectiveFrom instanceof Date ? config.effectiveFrom : new Date(config.effectiveFrom);
  if (Number.isNaN(effectiveDate.getTime()) || effectiveDate.getTime() > now.getTime()) {
    return {
      ok: false,
      code: 'DELIVERY_CONFIG_NOT_EFFECTIVE',
      statusCode: 503,
      message: 'Configured delivery pricing is not yet effective.',
    };
  }

  if (!isNonNegativeInteger(config.baseCustomerFeePaise) || !isNonNegativeInteger(config.basePartnerPayoutPaise)) {
    return {
      ok: false,
      code: 'DELIVERY_PRICING_UNSET',
      statusCode: 503,
      message: 'Base delivery charge and delivery partner payout have not been set by the administrator yet.',
    };
  }

  const slabsError = validateSlabsStructure(config.baseDistanceKm, config.additionalSlabs ?? []);
  if (slabsError) {
    return {
      ok: false,
      code: 'DELIVERY_SLABS_INVALID',
      statusCode: 503,
      message: slabsError,
    };
  }

  if (!customerLocation || !isValidCoordinatePair(customerLocation.latitude, customerLocation.longitude)) {
    return {
      ok: false,
      code: 'CUSTOMER_LOCATION_INVALID',
      statusCode: 400,
      message: 'A valid delivery address location pin (latitude and longitude) is required to calculate delivery charges.',
    };
  }
  const custLat = customerLocation.latitude as number;
  const custLng = customerLocation.longitude as number;

  // Deduplicate selected shops by sellerId so multiple items from the same shop are evaluated once.
  const uniqueShops = new Map<string, ShopLocationInput>();
  for (const shop of params.shops) {
    if (!shop.sellerId) continue;
    if (!uniqueShops.has(shop.sellerId)) {
      uniqueShops.set(shop.sellerId, shop);
    }
  }

  if (uniqueShops.size === 0) {
    return {
      ok: false,
      code: 'NO_SHOPS_SELECTED',
      statusCode: 400,
      message: 'At least one shop is required to calculate delivery charges.',
    };
  }

  const shopDistances: ShopDistanceDetail[] = [];
  for (const shop of uniqueShops.values()) {
    if (!isValidCoordinatePair(shop.latitude, shop.longitude)) {
      return {
        ok: false,
        code: 'SHOP_LOCATION_INVALID',
        statusCode: 409,
        message: `Location coordinates are missing for ${shop.sellerName || 'a selected shop'}. Delivery charge cannot be calculated.`,
      };
    }
    const distanceKm = haversineDistanceKm(custLat, custLng, shop.latitude as number, shop.longitude as number);
    if (!Number.isFinite(distanceKm) || distanceKm < 0) {
      return {
        ok: false,
        code: 'SHOP_LOCATION_INVALID',
        statusCode: 409,
        message: `Unable to calculate distance for ${shop.sellerName || 'a selected shop'}.`,
      };
    }
    shopDistances.push({
      sellerId: shop.sellerId,
      ...(shop.sellerName ? { sellerName: shop.sellerName } : {}),
      distanceKm,
    });
  }

  // Farthest selected shop determines the single combined forward delivery charge and partner payout.
  let farthest = shopDistances[0]!;
  for (let i = 1; i < shopDistances.length; i++) {
    const candidate = shopDistances[i]!;
    if (candidate.distanceKm > farthest.distanceKm) {
      farthest = candidate;
    }
  }

  let applicableSlab: ApplicableDeliverySlab;
  let customerDeliveryFeePaise: number;
  let deliveryPartnerPayoutPaise: number;

  if (farthest.distanceKm <= config.baseDistanceKm) {
    applicableSlab = {
      type: 'base',
      label: `Up to ${config.baseDistanceKm} km (Base)`,
      minDistanceKm: 0,
      maxDistanceKm: config.baseDistanceKm,
    };
    customerDeliveryFeePaise = config.baseCustomerFeePaise;
    deliveryPartnerPayoutPaise = config.basePartnerPayoutPaise;
  } else {
    const sortedSlabs = [...(config.additionalSlabs ?? [])].sort((a, b) => a.minDistanceKm - b.minDistanceKm);
    if (sortedSlabs.length > 0) {
      const matched = sortedSlabs.find(
        (slab) =>
          farthest.distanceKm > slab.minDistanceKm &&
          (slab.maxDistanceKm === null || slab.maxDistanceKm === undefined || farthest.distanceKm <= slab.maxDistanceKm),
      );
      if (!matched) {
        return {
          ok: false,
          code: 'DELIVERY_SLAB_NOT_FOUND',
          statusCode: 400,
          message: `No delivery distance slab is configured for ${farthest.distanceKm} km (farthest selected shop).`,
        };
      }
      applicableSlab = {
        type: 'additional',
        label: formatSlabLabel(matched.minDistanceKm, matched.maxDistanceKm ?? null, matched.label),
        minDistanceKm: matched.minDistanceKm,
        maxDistanceKm: matched.maxDistanceKm ?? null,
      };
      customerDeliveryFeePaise = matched.customerFeePaise;
      deliveryPartnerPayoutPaise = matched.partnerPayoutPaise;
    } else if (
      isNonNegativeInteger(config.perAdditionalKmCustomerFeePaise) &&
      isNonNegativeInteger(config.perAdditionalKmPartnerPayoutPaise)
    ) {
      // Confirmed per-started-km pricing beyond base distance (e.g. 3.1 km -> +1 km, 4 km -> +1 km, 5 km -> +2 km)
      const deltaKm = Math.round((farthest.distanceKm - config.baseDistanceKm) * 1e6) / 1e6;
      const extraStartedKm = Math.ceil(deltaKm);
      applicableSlab = {
        type: 'additional',
        label: `Beyond ${config.baseDistanceKm} km (+${extraStartedKm} km)`,
        minDistanceKm: config.baseDistanceKm,
        maxDistanceKm: null,
      };
      customerDeliveryFeePaise =
        config.baseCustomerFeePaise + extraStartedKm * config.perAdditionalKmCustomerFeePaise;
      deliveryPartnerPayoutPaise =
        config.basePartnerPayoutPaise + extraStartedKm * config.perAdditionalKmPartnerPayoutPaise;
    } else {
      return {
        ok: false,
        code: 'DELIVERY_SLAB_NOT_FOUND',
        statusCode: 400,
        message: `No delivery distance slab or per-km rate is configured beyond ${config.baseDistanceKm} km (farthest selected shop: ${farthest.distanceKm} km).`,
      };
    }
  }

  return {
    ok: true,
    data: {
      farthestShopDistanceKm: farthest.distanceKm,
      farthestShopSellerId: farthest.sellerId,
      ...(farthest.sellerName ? { farthestShopName: farthest.sellerName } : {}),
      shopCount: shopDistances.length,
      shopDistances,
      applicableSlab,
      customerDeliveryFeePaise,
      deliveryPartnerPayoutPaise,
      configVersion: config.version ?? null,
      configEffectiveFrom: effectiveDate.toISOString(),
      calculatedAt: now.toISOString(),
    },
  };
}

export function calculateCombinedDeliveryCharge(params: {
  customerLocation: GeoPoint | null | undefined;
  shops: ShopLocationInput[];
  config: DeliveryPricingConfig | null | undefined;
  now?: Date;
}): DeliveryCalculationResult {
  const outcome = evaluateDeliveryCharge(params);
  if (!outcome.ok) {
    throw new AppError(outcome.statusCode, outcome.code, outcome.message);
  }
  return outcome.data;
}

/**
 * Independent rider pickup route calculation:
 * 1. Start from the delivery partner's current location.
 * 2. Visit the nearest selected (eligible) shop.
 * 3. Continue to the next nearest selected shop until all eligible products are collected.
 * 4. Travel to the customer's delivery address.
 *
 * NOTE: This route distance is strictly for rider navigation and is NEVER used
 * to calculate the customer delivery charge or partner distance slab.
 */
export function calculateRiderPickupRoute<T extends RiderPickupStopInput>(params: {
  riderLocation: GeoPoint;
  shops: T[];
  customerLocation: GeoPoint;
}): RiderPickupRouteResult<T> {
  const { riderLocation, customerLocation } = params;
  if (!isValidCoordinatePair(riderLocation.latitude, riderLocation.longitude)) {
    throw new AppError(400, 'RIDER_LOCATION_INVALID', 'Valid rider location coordinates are required to compute pickup route.');
  }
  if (!isValidCoordinatePair(customerLocation.latitude, customerLocation.longitude)) {
    throw new AppError(400, 'CUSTOMER_LOCATION_INVALID', 'Valid customer location coordinates are required to compute pickup route.');
  }

  const remaining: T[] = [];
  for (const shop of params.shops) {
    if (shop.pickedUp) continue;
    if (!isValidCoordinatePair(shop.latitude, shop.longitude)) {
      throw new AppError(400, 'SHOP_LOCATION_INVALID', `Valid shop coordinates are required for ${shop.sellerName || shop.sellerId}.`);
    }
    remaining.push(shop);
  }

  let currentLat = riderLocation.latitude as number;
  let currentLng = riderLocation.longitude as number;
  let totalRouteDistanceKm = 0;
  const orderedStops: Array<OrderedRiderPickupStop<T>> = [];

  while (remaining.length > 0) {
    let bestIdx = 0;
    let bestDist = haversineDistanceKm(
      currentLat,
      currentLng,
      remaining[0]!.latitude as number,
      remaining[0]!.longitude as number,
    );

    for (let i = 1; i < remaining.length; i++) {
      const candidate = remaining[i]!;
      const dist = haversineDistanceKm(
        currentLat,
        currentLng,
        candidate.latitude as number,
        candidate.longitude as number,
      );
      if (dist < bestDist) {
        bestDist = dist;
        bestIdx = i;
      }
    }

    const [chosen] = remaining.splice(bestIdx, 1);
    orderedStops.push({
      stopIndex: orderedStops.length + 1,
      stop: chosen!,
      distanceFromPreviousKm: bestDist,
    });
    totalRouteDistanceKm += bestDist;
    currentLat = chosen!.latitude as number;
    currentLng = chosen!.longitude as number;
  }

  const finalDeliveryLegKm = haversineDistanceKm(
    currentLat,
    currentLng,
    customerLocation.latitude as number,
    customerLocation.longitude as number,
  );
  totalRouteDistanceKm = Math.round((totalRouteDistanceKm + finalDeliveryLegKm) * 100) / 100;

  return {
    orderedStops,
    finalDeliveryLegKm,
    totalRouteDistanceKm,
  };
}
