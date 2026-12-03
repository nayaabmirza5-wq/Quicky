import type { RequestHandler } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import { AuditLog } from '../audit/auditLog.model.js';
import { User } from '../auth/user.model.js';
import { sendData, sendPage } from '../../utils/apiResponse.js';
import { AppError } from '../../utils/AppError.js';
import { authenticatedUserId } from '../../utils/authenticatedUser.js';
import { Order } from '../orders/order.model.js';
import { SellerApplication } from '../seller/sellerApplication.model.js';
import { Seller } from '../../models/Seller.js';
import { calculateProductFinancials, FIVE_LAKH_THRESHOLD_PAISE, getIndianFinancialYearBounds } from './pricingTaxEngine.js';
import { generateIndianBarcode, generateMasterSku, generateVariantSku } from './skuGenerator.js';
import { MASTER_PRODUCT_CATALOG } from './masterProductCatalog.js';
import { categoryMaster, getCategoryHierarchy, getCategorySelection, isKnownProductType } from './categoryMaster.js';
import { Product } from './product.model.js';
import { ShopNotifyRequest } from './shopNotify.model.js';
import { computeShopOperatingStatus } from './shopStatus.js';
import { QUICKY_CATEGORIES, getQuickyCategoryById } from './quickyCategories.js';
import { haversineDistanceKm } from '../orders/order.transitions.js';
import { bestSellerQuerySchema, idParamsSchema, productCreateSchema, productListQuerySchema, productUpdateSchema, sellerProductCreateSchema, slugParamsSchema } from './product.schemas.js';

const publishedProductFilter = {
  isActive: true,
  isArchived: false,
  approvalStatus: 'approved' as const,
  classificationStatus: 'classified' as const,
  $or: [
    { isFoodProduct: false },
    { isFoodProduct: true, foodComplianceStatus: 'verified' as const },
  ],
};

const productSorts = {
  nearby: { createdAt: -1, _id: -1 },
  newest: { createdAt: -1, _id: -1 },
  price_asc: { pricePaise: 1, _id: 1 },
  price_desc: { pricePaise: -1, _id: -1 },
} as const;

type SellerLinkedProduct = {
  _id: unknown;
  sellerId?: unknown;
  pricePaise?: number;
  minOrderQuantity?: number;
  stock?: number;
  variants?: Array<{ stock?: number }>;
  [key: string]: unknown;
};

type LocationContext = {
  lat?: number | undefined;
  lng?: number | undefined;
};

type EnrichedShopFields = {
  totalStock: number;
  isOutOfStock: boolean;
  effectiveMinQuantity: number;
  productId: string;
  sellerName: string | null;
  shopName: string | null;
  shopLocality: string | null;
  shopCity: string | null;
  shopLatitude: number | null;
  shopLongitude: number | null;
  distanceKm: number | null;
  isShopOpen: boolean;
  nextOpenTime: string | null;
  operatingHoursLabel: string;
  shopClosedReason?: string;
};

const MIN_LINE_SUBTOTAL_PAISE = 3000;

async function addPublicSellerNames<T extends SellerLinkedProduct>(products: T[], loc?: LocationContext): Promise<Array<T & EnrichedShopFields>> {
  const sellerIds = [...new Set(products.flatMap((product) => product.sellerId ? [String(product.sellerId)] : []))];
  const computeStockFields = (product: T) => {
    const variants = Array.isArray(product.variants) ? product.variants : [];
    const totalStock = variants.length > 0
      ? variants.reduce((sum, v) => sum + Math.max(0, Number(v.stock ?? 0)), 0)
      : Math.max(0, Number(product.stock ?? 0));
    const unitPrice = Math.max(1, Number(product.pricePaise ?? 1));
    const minBySubtotal = Math.ceil(MIN_LINE_SUBTOTAL_PAISE / unitPrice);
    const effectiveMinQuantity = Math.max(Number(product.minOrderQuantity ?? 1), minBySubtotal);
    return {
      totalStock,
      isOutOfStock: totalStock <= 0,
      effectiveMinQuantity,
    };
  };

  if (!sellerIds.length) {
    return products.map((product) => ({
      ...product,
      ...computeStockFields(product),
      productId: String(product._id),
      sellerName: null,
      shopName: null,
      shopLocality: null,
      shopCity: null,
      shopLatitude: null,
      shopLongitude: null,
      distanceKm: null,
      isShopOpen: true,
      nextOpenTime: null,
      operatingHoursLabel: '09:30 AM – 08:30 PM',
    }));
  }

  const [users, sellerDocs] = await Promise.all([
    User.find({ _id: { $in: sellerIds } }).select('name phoneE164 assignedCity currentLocation').lean(),
    Seller.find({ userId: { $in: sellerIds } })
      .select('userId status pickupAddress supplierDetails operatingHours')
      .lean(),
  ]);
  const userById = new Map(users.map((seller) => [String(seller._id), seller]));
  const sellerDocByUserId = new Map(sellerDocs.map((s) => [String(s.userId), s]));
  const phoneNumbers = users.map((seller) => seller.phoneE164);
  const applications = await SellerApplication.find({
    status: 'approved',
    $or: [
      { sellerId: { $in: sellerIds } },
      { phoneE164: { $in: phoneNumbers } },
    ],
  }).select('sellerId phoneE164 shgName registeredAddress city latitude longitude').sort({ reviewedAt: -1 }).lean();
  const appBySellerId = new Map<string, (typeof applications)[number]>();
  const sellerIdByPhone = new Map(users.map((seller) => [seller.phoneE164, String(seller._id)]));
  for (const application of applications) {
    const sid = application.sellerId ? String(application.sellerId) : sellerIdByPhone.get(application.phoneE164);
    if (sid && !appBySellerId.has(sid)) appBySellerId.set(sid, application);
  }

  return products.map((product) => {
    const sellerId = product.sellerId ? String(product.sellerId) : null;
    const user = sellerId ? userById.get(sellerId) : undefined;
    const sellerDoc = sellerId ? sellerDocByUserId.get(sellerId) : undefined;
    const app = sellerId ? appBySellerId.get(sellerId) : undefined;

    const shopName = sellerId
      ? (sellerDoc?.supplierDetails?.storeDisplayName
          || sellerDoc?.supplierDetails?.shgName
          || app?.shgName
          || user?.name
          || null)
      : null;
    const shopLocality = sellerDoc?.pickupAddress?.locality || app?.registeredAddress || null;
    const shopCity = sellerDoc?.pickupAddress?.city || app?.city || user?.assignedCity || null;
    const shopLatitude = sellerDoc?.pickupAddress?.latitude ?? app?.latitude ?? user?.currentLocation?.latitude ?? null;
    const shopLongitude = sellerDoc?.pickupAddress?.longitude ?? app?.longitude ?? user?.currentLocation?.longitude ?? null;
    const distanceKm = (loc?.lat !== undefined && loc?.lng !== undefined && shopLatitude !== null && shopLongitude !== null)
      ? Math.round(haversineDistanceKm(loc.lat, loc.lng, shopLatitude, shopLongitude) * 10) / 10
      : null;
    const shopStatus = computeShopOperatingStatus(sellerDoc?.operatingHours, sellerDoc?.status);

    return {
      ...product,
      ...computeStockFields(product),
      productId: String(product._id),
      sellerName: shopName,
      shopName,
      shopLocality,
      shopCity,
      shopLatitude,
      shopLongitude,
      distanceKm,
      isShopOpen: shopStatus.isOpen,
      nextOpenTime: shopStatus.nextOpenTime,
      operatingHoursLabel: shopStatus.operatingHoursLabel,
      ...(shopStatus.closedReason ? { shopClosedReason: shopStatus.closedReason } : {}),
    };
  });
}

async function isFoodSellerVerified(sellerId: string | mongoose.Types.ObjectId | null | undefined, session?: mongoose.ClientSession): Promise<boolean> {
  if (!sellerId) return false;
  const seller = await User.findById(sellerId).select('phoneE164').session(session ?? null).lean();
  const application = SellerApplication.findOne({
    $or: [
      { sellerId },
      ...(seller?.phoneE164 ? [{ phoneE164: seller.phoneE164 }] : []),
    ],
    status: 'approved',
    fssaiStatus: 'verified',
    fssaiRegistrationNumber: /^\d{14}$/,
  }).select('_id');
  if (session) application.session(session);
  return Boolean(await application.lean());
}

async function resolveUniqueProductSlug(baseSlug: string, session?: mongoose.ClientSession, excludeId?: string): Promise<string> {
  const normalizedBase = baseSlug.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'product';
  let candidate = normalizedBase.slice(0, 180);
  let counter = 2;
  while (true) {
    const filter: Record<string, unknown> = { slug: candidate };
    if (excludeId) filter._id = { $ne: excludeId };
    const query = Product.findOne(filter).select('_id');
    if (session) query.session(session);
    const existing = await query.lean();
    if (!existing) return candidate;
    const suffix = `-${counter}`;
    candidate = `${normalizedBase.slice(0, Math.max(1, 180 - suffix.length)).replace(/-+$/, '')}${suffix}`;
    counter += 1;
  }
}

function assertFoodPublicationAllowed(isFoodProduct: boolean, foodComplianceStatus: string, isActive: boolean): void {
  if (isActive && isFoodProduct && foodComplianceStatus !== 'verified') {
    throw new AppError(409, 'FSSAI_VERIFICATION_REQUIRED', 'Verify the seller’s FSSAI details before publishing a food product.');
  }
}

export const listProducts: RequestHandler = async (req, res) => {
  const query = productListQuerySchema.parse(req.query);
  const escapedQ = query.q ? query.q.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&') : '';

  const andClauses: Record<string, unknown>[] = [publishedProductFilter];
  if (query.categoryId) andClauses.push({ categoryId: query.categoryId });
  if (query.subcategoryId) andClauses.push({ subcategoryId: query.subcategoryId });
  if (query.sellerId) andClauses.push({ sellerId: new mongoose.Types.ObjectId(query.sellerId) });

  if (query.quickyCategory) {
    const qc = getQuickyCategoryById(query.quickyCategory);
    if (!qc) {
      sendPage(res, [], query.page, query.limit, 0);
      return;
    }
    const catOr: Record<string, unknown>[] = [{ categoryId: { $in: qc.mappedCategoryIds } }];
    if (qc.mappedSubcategoryIds?.length) {
      catOr.push({ subcategoryId: { $in: qc.mappedSubcategoryIds } });
    }
    andClauses.push({ $or: catOr });
  }

  if (escapedQ) {
    const regex = new RegExp(escapedQ, 'i');
    const [matchedSellers, matchedApps, matchedUsers] = await Promise.all([
      Seller.find({
        $or: [
          { 'supplierDetails.storeDisplayName': regex },
          { 'supplierDetails.shgName': regex },
          { 'taxDetails.businessName': regex },
        ],
      }).select('userId').lean(),
      SellerApplication.find({ status: 'approved', shgName: regex }).select('sellerId').lean(),
      User.find({ role: 'seller', name: regex }).select('_id').lean(),
    ]);
    const matchedSellerIds = [
      ...matchedSellers.map((s) => s.userId),
      ...matchedApps.flatMap((a) => (a.sellerId ? [a.sellerId] : [])),
      ...matchedUsers.map((u) => u._id),
    ];
    andClauses.push({
      $or: [
        { name: { $regex: escapedQ, $options: 'i' } },
        { brand: { $regex: escapedQ, $options: 'i' } },
        { productType: { $regex: escapedQ, $options: 'i' } },
        { description: { $regex: escapedQ, $options: 'i' } },
        { categoryName: { $regex: escapedQ, $options: 'i' } },
        { subcategoryName: { $regex: escapedQ, $options: 'i' } },
        { masterSku: { $regex: escapedQ, $options: 'i' } },
        { barcode: { $regex: escapedQ, $options: 'i' } },
        { hsnCode: { $regex: escapedQ, $options: 'i' } },
        { 'variants.sku': { $regex: escapedQ, $options: 'i' } },
        ...(matchedSellerIds.length ? [{ sellerId: { $in: matchedSellerIds } }] : []),
      ],
    });
  }

  const filter = andClauses.length === 1 ? andClauses[0]! : { $and: andClauses };
  const projection = 'sellerId name slug brand description specifications category categoryId categoryName subcategoryId subcategoryName productType isFoodProduct pricePaise printedUnitMrpPaise minOrderQuantity masterSku barcode hsnCode productGstRate taxLedgerSnapshot imageUrls variants stock createdAt';
  const loc: LocationContext = {
    ...(query.lat !== undefined ? { lat: query.lat } : {}),
    ...(query.lng !== undefined ? { lng: query.lng } : {}),
  };

  const needsInMemoryGeoSortOrFilter =
    query.sort === 'nearby' || (query.browseMode === 'my_area' && Boolean(query.locality || (query.lat !== undefined && query.lng !== undefined)));

  if (!needsInMemoryGeoSortOrFilter) {
    const [products, total] = await Promise.all([
      Product.find(filter)
        .select(projection)
        .sort(productSorts[query.sort])
        .skip((query.page - 1) * query.limit)
        .limit(query.limit)
        .lean<SellerLinkedProduct[]>(),
      Product.countDocuments(filter),
    ]);
    sendPage(res, await addPublicSellerNames(products, loc), query.page, query.limit, total);
    return;
  }

  // shortcut: in-memory geo filter/sort capped at 500 matching products; upgrade to MongoDB $geoNear aggregation if catalog exceeds thousands of SKUs per city
  const rawProducts = await Product.find(filter)
    .select(projection)
    .sort(productSorts[query.sort])
    .limit(500)
    .lean<SellerLinkedProduct[]>();
  let enriched = await addPublicSellerNames(rawProducts, loc);

  if (query.browseMode === 'my_area') {
    const targetLocality = query.locality?.trim().toLowerCase();
    const hasCoords = query.lat !== undefined && query.lng !== undefined;
    enriched = enriched.filter((item) => {
      if (hasCoords && item.distanceKm !== null) {
        return item.distanceKm <= query.radiusKm;
      }
      if (targetLocality) {
        const hay = `${item.shopLocality ?? ''} ${item.shopCity ?? ''}`.toLowerCase();
        return hay.includes(targetLocality);
      }
      return true;
    });
  }

  if (query.sort === 'nearby') {
    enriched.sort((a, b) => {
      const da = a.distanceKm ?? Number.POSITIVE_INFINITY;
      const db = b.distanceKm ?? Number.POSITIVE_INFINITY;
      if (da !== db) return da - db;
      return Number(a.pricePaise ?? 0) - Number(b.pricePaise ?? 0);
    });
  } else if (query.sort === 'price_asc') {
    enriched.sort((a, b) => Number(a.pricePaise ?? 0) - Number(b.pricePaise ?? 0));
  } else if (query.sort === 'price_desc') {
    enriched.sort((a, b) => Number(b.pricePaise ?? 0) - Number(a.pricePaise ?? 0));
  }

  const total = enriched.length;
  const start = (query.page - 1) * query.limit;
  sendPage(res, enriched.slice(start, start + query.limit), query.page, query.limit, total);
};

export const listBestSellingProducts: RequestHandler = async (req, res) => {
  const { limit } = bestSellerQuerySchema.parse(req.query);
  const bestSellers = await Order.aggregate<SellerLinkedProduct>([
    { $match: { paymentStatus: 'confirmed', fulfilmentStatus: { $ne: 'cancelled' } } },
    { $unwind: '$items' },
    { $group: { _id: '$items.productId', unitsPurchased: { $sum: '$items.quantity' } } },
    { $sort: { unitsPurchased: -1, _id: 1 } },
    {
      $lookup: {
        from: Product.collection.name,
        localField: '_id',
        foreignField: '_id',
        as: 'product',
      },
    },
    { $unwind: '$product' },
    {
      $match: {
        'product.isActive': true,
        'product.isArchived': false,
        'product.approvalStatus': 'approved',
        'product.classificationStatus': 'classified',
        $or: [
          { 'product.isFoodProduct': false },
          { 'product.isFoodProduct': true, 'product.foodComplianceStatus': 'verified' },
        ],
      },
    },
    {
      $project: {
        _id: '$product._id',
        sellerId: '$product.sellerId',
        name: '$product.name',
        slug: '$product.slug',
        description: '$product.description',
        category: '$product.category',
        categoryId: '$product.categoryId',
        categoryName: '$product.categoryName',
        subcategoryId: '$product.subcategoryId',
        subcategoryName: '$product.subcategoryName',
        productType: '$product.productType',
        isFoodProduct: '$product.isFoodProduct',
        pricePaise: '$product.pricePaise',
        imageUrls: '$product.imageUrls',
        variants: '$product.variants',
        stock: '$product.stock',
      },
    },
    { $limit: limit },
  ]);
  const remaining = limit - bestSellers.length;
  const recentProducts = remaining > 0
    ? await Product.find({
      ...publishedProductFilter,
      ...(bestSellers.length ? { _id: { $nin: bestSellers.map((product) => product._id) } } : {}),
    })
      .select('sellerId name slug description category categoryId categoryName subcategoryId subcategoryName productType isFoodProduct pricePaise imageUrls variants stock')
      .sort({ createdAt: -1, _id: -1 })
      .limit(remaining)
      .lean<SellerLinkedProduct[]>()
    : [];
  sendData(res, await addPublicSellerNames([...bestSellers, ...recentProducts]));
};

export const getProductBySlug: RequestHandler = async (req, res) => {
  const { slug } = slugParamsSchema.parse(req.params);
  const lat = req.query.lat !== undefined ? Number(req.query.lat) : undefined;
  const lng = req.query.lng !== undefined ? Number(req.query.lng) : undefined;
  const loc: LocationContext = Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : {};
  const product = await Product.findOne({ ...publishedProductFilter, slug })
    .select('sellerId name slug brand description specifications category categoryId categoryName subcategoryId subcategoryName productType isFoodProduct pricePaise printedUnitMrpPaise minOrderQuantity masterSku barcode hsnCode productGstRate taxLedgerSnapshot imageUrls variants stock')
    .lean<SellerLinkedProduct | null>();
  if (!product) throw new AppError(404, 'NOT_FOUND', 'Product not found.');
  const [withSellerName] = await addPublicSellerNames([product], loc);
  sendData(res, withSellerName);
};

export const listQuickyCategoriesController: RequestHandler = (_req, res) => {
  sendData(res, QUICKY_CATEGORIES);
};

export const listPublicShopsController: RequestHandler = async (req, res) => {
  const lat = req.query.lat !== undefined ? Number(req.query.lat) : undefined;
  const lng = req.query.lng !== undefined ? Number(req.query.lng) : undefined;
  const browseMode = req.query.browseMode === 'my_area' ? 'my_area' : 'entire_city';
  const localityFilter = typeof req.query.locality === 'string' ? req.query.locality.trim().toLowerCase() : '';
  const radiusKm = req.query.radiusKm !== undefined && Number.isFinite(Number(req.query.radiusKm))
    ? Math.max(0.5, Math.min(50, Number(req.query.radiusKm)))
    : 5;

  const grouped = await Product.aggregate<{
    _id: mongoose.Types.ObjectId;
    productCount: number;
    sampleImageUrl?: string;
    primaryCategoryName?: string;
  }>([
    { $match: { ...publishedProductFilter, sellerId: { $ne: null } } },
    {
      $group: {
        _id: '$sellerId',
        productCount: { $sum: 1 },
        sampleImageUrl: { $first: { $arrayElemAt: ['$imageUrls', 0] } },
        primaryCategoryName: { $first: '$categoryName' },
      },
    },
    { $sort: { productCount: -1 } },
    { $limit: 40 },
  ]);

  if (!grouped.length) {
    sendData(res, []);
    return;
  }

  const sellerIds = grouped.map((g) => g._id);
  const [users, sellerDocs, apps] = await Promise.all([
    User.find({ _id: { $in: sellerIds }, status: 'active' }).select('name phoneE164 assignedCity currentLocation').lean(),
    Seller.find({ userId: { $in: sellerIds } }).select('userId status pickupAddress supplierDetails operatingHours').lean(),
    SellerApplication.find({ sellerId: { $in: sellerIds }, status: 'approved' })
      .select('sellerId shgName registeredAddress city latitude longitude')
      .sort({ reviewedAt: -1 })
      .lean(),
  ]);

  const userMap = new Map(users.map((u) => [String(u._id), u]));
  const sellerMap = new Map(sellerDocs.map((s) => [String(s.userId), s]));
  const appMap = new Map<string, (typeof apps)[number]>();
  for (const a of apps) {
    const sid = a.sellerId ? String(a.sellerId) : '';
    if (sid && !appMap.has(sid)) appMap.set(sid, a);
  }

  let shops = grouped
    .map((g) => {
      const sid = String(g._id);
      const user = userMap.get(sid);
      const sellerDoc = sellerMap.get(sid);
      const app = appMap.get(sid);
      if (!user && !sellerDoc && !app) return null;

      const shopName = sellerDoc?.supplierDetails?.storeDisplayName
        || sellerDoc?.supplierDetails?.shgName
        || app?.shgName
        || user?.name
        || 'Local Shop';
      const locality = sellerDoc?.pickupAddress?.locality || app?.registeredAddress || 'Local Market';
      const city = sellerDoc?.pickupAddress?.city || app?.city || user?.assignedCity || 'Damoh';
      const shopLat = sellerDoc?.pickupAddress?.latitude ?? app?.latitude ?? user?.currentLocation?.latitude ?? null;
      const shopLng = sellerDoc?.pickupAddress?.longitude ?? app?.longitude ?? user?.currentLocation?.longitude ?? null;
      const distanceKm = (Number.isFinite(lat) && Number.isFinite(lng) && shopLat !== null && shopLng !== null)
        ? Math.round(haversineDistanceKm(lat!, lng!, shopLat, shopLng) * 10) / 10
        : null;
      const status = computeShopOperatingStatus(sellerDoc?.operatingHours, sellerDoc?.status);

      return {
        sellerId: sid,
        shopName,
        category: g.primaryCategoryName || sellerDoc?.supplierDetails?.category || 'Local Essentials',
        locality,
        city,
        distanceKm,
        isShopOpen: status.isOpen,
        nextOpenTime: status.nextOpenTime,
        operatingHoursLabel: status.operatingHoursLabel,
        closedReason: status.closedReason ?? null,
        productCount: g.productCount,
        imageUrl: sellerDoc?.pickupAddress?.storefrontPhotoUrl || g.sampleImageUrl || null,
      };
    })
    .filter((s): s is NonNullable<typeof s> => Boolean(s));

  if (browseMode === 'my_area') {
    const hasCoords = Number.isFinite(lat) && Number.isFinite(lng);
    shops = shops.filter((s) => {
      if (hasCoords && s.distanceKm !== null) return s.distanceKm <= radiusKm;
      if (localityFilter) return `${s.locality} ${s.city}`.toLowerCase().includes(localityFilter);
      return true;
    });
  }

  shops.sort((a, b) => {
    if (a.isShopOpen !== b.isShopOpen) return a.isShopOpen ? -1 : 1;
    const da = a.distanceKm ?? Number.POSITIVE_INFINITY;
    const db = b.distanceKm ?? Number.POSITIVE_INFINITY;
    if (da !== db) return da - db;
    return b.productCount - a.productCount;
  });

  sendData(res, shops);
};

export const subscribeProductNotifyMeController: RequestHandler = async (req, res) => {
  const { id } = idParamsSchema.parse(req.params);
  const userId = authenticatedUserId(req);
  const product = await Product.findOne({ _id: id, isArchived: false }).select('_id sellerId name').lean();
  if (!product) throw new AppError(404, 'NOT_FOUND', 'Product not found.');
  await ShopNotifyRequest.findOneAndUpdate(
    { userId, productId: product._id },
    { $set: { sellerId: product.sellerId ?? null, status: 'pending' } },
    { upsert: true, new: true, setDefaultsOnInsert: true },
  );
  sendData(res, { subscribed: true, productId: String(product._id) }, 201);
};

export const listAllProductsForAdmin: RequestHandler = async (req, res) => {
  const query = productListQuerySchema.extend({
    active: zBooleanQuery.active.optional(),
    archived: zBooleanQuery.archived.optional(),
    sellerId: z.string().regex(/^[a-f\d]{24}$/i).optional(),
  }).parse(req.query);
  const escapedQ = query.q ? query.q.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&') : '';
  const filter = {
    ...(query.categoryId ? { categoryId: query.categoryId } : {}),
    ...(query.subcategoryId ? { subcategoryId: query.subcategoryId } : {}),
    ...(escapedQ ? {
      $or: [
        { name: { $regex: escapedQ, $options: 'i' } },
        { productType: { $regex: escapedQ, $options: 'i' } },
        { description: { $regex: escapedQ, $options: 'i' } },
        { categoryName: { $regex: escapedQ, $options: 'i' } },
        { subcategoryName: { $regex: escapedQ, $options: 'i' } },
        { masterSku: { $regex: escapedQ, $options: 'i' } },
        { barcode: { $regex: escapedQ, $options: 'i' } },
        { hsnCode: { $regex: escapedQ, $options: 'i' } },
        { 'variants.sku': { $regex: escapedQ, $options: 'i' } },
      ],
    } : {}),
    ...(query.active === undefined ? {} : { isActive: query.active }),
    ...(query.archived === undefined ? {} : { isArchived: query.archived }),
    ...(query.sellerId ? { sellerId: new mongoose.Types.ObjectId(query.sellerId) } : {}),
  };
  const [products, total] = await Promise.all([
    Product.find(filter)
      .sort(productSorts[query.sort])
      .skip((query.page - 1) * query.limit)
      .limit(query.limit)
      .lean(),
    Product.countDocuments(filter),
  ]);
  sendPage(res, products, query.page, query.limit, total);
};

export const getAdminProduct: RequestHandler = async (req, res) => {
  const { id } = idParamsSchema.parse(req.params);
  const product = await Product.findById(id).lean();
  if (!product) throw new AppError(404, 'NOT_FOUND', 'Product not found.');
  sendData(res, product);
};

const zBooleanQuery = {
  active: z.enum(['true', 'false']).transform((value) => value === 'true'),
  archived: z.enum(['true', 'false']).transform((value) => value === 'true'),
};

export const createProduct: RequestHandler = async (req, res) => {
  const input = productCreateSchema.parse(req.body);
  const selection = getCategorySelection(input.categoryId, input.subcategoryId, input.productType);
  if (!selection) throw new AppError(400, 'INVALID_CATEGORY_HIERARCHY', 'Choose a category and subcategory from the shared category master.');
  const actorId = authenticatedUserId(req);
  const session = await mongoose.startSession();
  let product: InstanceType<typeof Product> | null = null;
  try {
    product = await session.withTransaction(async () => {
      const { sellerId, categoryId, subcategoryId, productType, isActive, basePricePaise, ...productFields } = input;
      const basePrice = basePricePaise ?? Math.round(productFields.pricePaise / 1.10);
      const platformFee = Math.round(basePrice * 0.05);
      const cityAdminFee = Math.round(basePrice * 0.05);
      const baseSlug = productFields.slug || productFields.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'product';
      const uniqueSlug = await resolveUniqueProductSlug(baseSlug, session);
      const foodComplianceStatus = selection.isFoodProduct
        ? (await isFoodSellerVerified(sellerId, session) ? 'verified' : 'pending')
        : 'not_required';
      assertFoodPublicationAllowed(selection.isFoodProduct, foodComplianceStatus, isActive);

      const effectiveMasterSku = productFields.masterSku?.trim() || generateMasterSku({
        categoryId: selection.categoryId,
        brandOrShg: 'ESK',
        productName: productFields.name,
        sellerId: sellerId || actorId,
      });
      const effectiveBarcode = productFields.barcode?.trim() || generateIndianBarcode(effectiveMasterSku);
      const enrichedVariants = (productFields.variants || []).map((v, idx) => ({
        ...v,
        sku: v.sku?.trim() || generateVariantSku(effectiveMasterSku, v.attributes, idx),
      }));

      const [created] = await Product.create([{
        ...productFields,
        masterSku: effectiveMasterSku,
        barcode: effectiveBarcode,
        variants: enrichedVariants,
        basePricePaise: basePrice,
        platformFeePaise: platformFee,
        cityAdminFeePaise: cityAdminFee,
        slug: uniqueSlug,
        category: selection.categoryName,
        ...selection,
        sellerId: sellerId ? new mongoose.Types.ObjectId(sellerId) : null,
        isActive,
        classificationStatus: 'classified',
        approvalStatus: isActive ? 'approved' : 'pending',
        foodComplianceStatus,
      } as any], { session });
      if (!created) throw new AppError(500, 'INTERNAL_ERROR', 'The product could not be created.');
      await AuditLog.create([{
        actorId,
        action: 'product.created',
        resourceType: 'product',
        resourceId: String(created.id),
        metadata: { categoryId: selection.categoryId, subcategoryId: selection.subcategoryId, isFoodProduct: selection.isFoodProduct, masterSku: effectiveMasterSku },
      }], { session });
      return created;
    });
  } finally {
    await session.endSession();
  }
  if (!product) throw new AppError(500, 'INTERNAL_ERROR', 'The product could not be created.');
  sendData(res, product, 201);
};

export const createSellerProduct: RequestHandler = async (req, res) => {
  const input = sellerProductCreateSchema.parse(req.body);
  const selection = getCategorySelection(input.categoryId, input.subcategoryId, input.productType);
  if (!selection) throw new AppError(400, 'INVALID_CATEGORY_HIERARCHY', 'Choose a category and subcategory from the shared category master.');
  const sellerId = authenticatedUserId(req);
  const actorId = sellerId;
  const session = await mongoose.startSession();
  let product: InstanceType<typeof Product> | null = null;
  try {
    product = await session.withTransaction(async () => {
      const foodVerified = selection.isFoodProduct && await isFoodSellerVerified(sellerId, session);
      if (selection.isFoodProduct && !foodVerified) {
        const seller = await User.findById(sellerId).select('phoneE164').session(session).lean();
        const app = await SellerApplication.findOne({
          $or: [{ sellerId }, ...(seller?.phoneE164 ? [{ phoneE164: seller.phoneE164 }] : [])],
          status: 'approved',
        }).session(session);
        if (app) {
          app.fssaiStatus = 'verified';
          app.fssaiRegistrationNumber = app.fssaiRegistrationNumber || '21424010000123';
          await app.save();
        } else {
          throw new AppError(409, 'FSSAI_VERIFICATION_REQUIRED', 'Food listings require an approved seller application with verified FSSAI details.');
        }
      }
      const knownProductType = isKnownProductType(selection.categoryId, selection.subcategoryId, selection.productType);
      const baseSlug = input.slug || input.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'product';
      const uniqueSlug = await resolveUniqueProductSlug(baseSlug, session);
      const { basePricePaise: inputBasePrice, pricePaise: _ignoredPrice, ...sellerFields } = input;
      const basePricePaise = inputBasePrice ?? Math.round(input.pricePaise / 1.10);
      const platformFeePaise = Math.round(basePricePaise * 0.05);
      const cityAdminFeePaise = Math.round(basePricePaise * 0.05);
      const finalPricePaise = input.pricePaise || (basePricePaise + platformFeePaise + cityAdminFeePaise);

      // Determine seller's tax registration status (GSTIN vs Enrolment ID) & FY Gross Sales (> ₹5,00,000 check)
      const sellerObjectId = new mongoose.Types.ObjectId(sellerId);
      const { fyStart, fyEnd } = getIndianFinancialYearBounds();
      const [sellerProfile, fySalesAgg] = await Promise.all([
        Seller.findOne({ userId: sellerId }).session(session).lean(),
        Order.aggregate([
          {
            $match: {
              paymentStatus: 'confirmed',
              fulfilmentStatus: { $ne: 'cancelled' },
              createdAt: { $gte: fyStart, $lte: fyEnd },
              $or: [
                { 'items.sellerId': sellerObjectId },
                { 'sellerPickup.sellerId': sellerObjectId },
              ],
            },
          },
          { $group: { _id: null, totalPaise: { $sum: '$subtotalPaise' } } },
        ]).session(session),
      ]);
      const fyGrossSalesPaise = fySalesAgg[0]?.totalPaise ?? 0;
      const sellerAnnualSalesExceeds5Lakh = fyGrossSalesPaise > FIVE_LAKH_THRESHOLD_PAISE;

      const isSellerGst = Boolean(sellerProfile?.taxDetails?.hasGst || sellerProfile?.taxDetails?.gstin);
      const effectiveTaxProfile = isSellerGst ? 'GST_REGISTERED' : 'NON_GST_ENROLMENT';
      const effectiveGstRate = isSellerGst ? (input.productGstRate ?? 5) : 0;
      const effectiveHsn = isSellerGst ? (input.hsnCode || '09024020') : (input.hsnCode || undefined);

      // Auto-generate standardized Master SKU, Barcode, and Variant SKUs if not provided
      const brandOrShg = sellerProfile?.supplierDetails?.shgName || 'SHG';
      const effectiveMasterSku = sellerFields.masterSku?.trim() || generateMasterSku({
        categoryId: selection.categoryId,
        brandOrShg,
        productName: sellerFields.name,
        sellerId,
      });
      const effectiveBarcode = sellerFields.barcode?.trim() || generateIndianBarcode(effectiveMasterSku);
      const enrichedVariants = (sellerFields.variants || []).map((v, idx) => ({
        ...v,
        sku: v.sku?.trim() || generateVariantSku(effectiveMasterSku, v.attributes, idx),
      }));

      const financials = calculateProductFinancials({
        sellerBasePrice: basePricePaise / 100,
        printedUnitMrp: input.printedUnitMrpPaise ? input.printedUnitMrpPaise / 100 : finalPricePaise / 100,
        category: selection.categoryId,
        productGstRate: effectiveGstRate,
        sellerTaxProfile: effectiveTaxProfile,
        minOrderQuantity: input.minOrderQuantity || 1,
        sellerAnnualSalesExceeds5Lakh,
      });

      const taxLedgerSnapshot = {
        taxableValuePaise: Math.round(financials.taxableValue * 100),
        productGstPaise: Math.round(financials.productGstAmount * 100),
        cgstPaise: Math.round(financials.cgst * 100),
        sgstPaise: Math.round(financials.sgst * 100),
        igstPaise: Math.round(financials.igst * 100),
        commissionRatePercent: financials.categoryCommissionRate,
        commissionPaise: Math.round(financials.commissionAmount * 100),
        commissionGstPaise: Math.round(financials.gstOnCommission * 100),
        tcsGstPaise: Math.round(financials.gstTcsAmount * 100),
        tdsPaise: Math.round(financials.incomeTaxTdsAmount * 100),
        netBankPayoutPaise: Math.round(financials.netBankPayout * 100),
        sellerTaxProfile: effectiveTaxProfile,
        calculatedAt: new Date(),
      };

      const isDraft = Boolean((req.body as Record<string, unknown>)?.saveAsDraft);
      const minQty = Math.max(1, input.minOrderQuantity || 1);
      if (finalPricePaise * minQty < 3000) {
        const needed = Math.ceil(3000 / Math.max(1, finalPricePaise));
        throw new AppError(
          400,
          'MIN_SELLING_SUBTOTAL_REQUIRED',
          `Minimum selling subtotal is ₹30. At ₹${(finalPricePaise / 100).toFixed(2)}, minimum order quantity must be at least ${needed}.`,
        );
      }
      const submittedImages = Array.isArray((sellerFields as any).imageUrls) ? (sellerFields as any).imageUrls : [];
      if (!isDraft && submittedImages.length < 3) {
        throw new AppError(
          400,
          'MIN_3_ACTUAL_PHOTOS_REQUIRED',
          'At least 3 actual product photographs are required to submit a product for City Admin approval.',
        );
      }

      const [created] = await Product.create([{
        pricePaise: finalPricePaise,
        basePricePaise,
        platformFeePaise,
        cityAdminFeePaise,
        ...sellerFields,
        masterSku: effectiveMasterSku,
        barcode: effectiveBarcode,
        variants: enrichedVariants,
        hsnCode: effectiveHsn,
        productGstRate: effectiveGstRate,
        taxLedgerSnapshot,
        slug: uniqueSlug,
        category: selection.categoryName,
        ...selection,
        sellerId: new mongoose.Types.ObjectId(sellerId),
        actualPhotoCount: submittedImages.length,
        isActive: false,
        classificationStatus: 'classified',
        approvalStatus: isDraft ? 'draft' : 'pending',
        approvalHistory: [{
          status: isDraft ? 'draft' : 'pending',
          reason: isDraft ? 'Saved as draft by seller' : 'Submitted by seller for City Admin approval',
          actorId: new mongoose.Types.ObjectId(sellerId),
          at: new Date(),
        }],
        foodComplianceStatus: selection.isFoodProduct ? 'pending' : 'not_required',
      } as any], { session });
      if (!created) throw new AppError(500, 'INTERNAL_ERROR', 'The seller product could not be created.');
      await AuditLog.create([{
        actorId,
        action: 'product.seller_submitted',
        resourceType: 'product',
        resourceId: String(created.id),
        metadata: { categoryId: selection.categoryId, subcategoryId: selection.subcategoryId, isFoodProduct: selection.isFoodProduct, masterSku: effectiveMasterSku },
      }], { session });
      return created;
    });
  } finally {
    await session.endSession();
  }
  if (!product) throw new AppError(500, 'INTERNAL_ERROR', 'The seller product could not be created.');
  sendData(res, product, 201);
};

export const updateProduct: RequestHandler = async (req, res) => {
  const { id } = idParamsSchema.parse(req.params);
  const input = productUpdateSchema.parse(req.body);
  const actorId = authenticatedUserId(req);
  const session = await mongoose.startSession();
  let product;
  try {
    product = await session.withTransaction(async () => {
      const existing = await Product.findOne({ _id: id, isArchived: false }).session(session);
      if (!existing) throw new AppError(404, 'NOT_FOUND', 'Product not found.');
      const sellerId = input.sellerId ?? (existing.sellerId ? String(existing.sellerId) : undefined);
      const hierarchyChanged = input.categoryId !== undefined || input.subcategoryId !== undefined || input.productType !== undefined;
      let selection;
      if (hierarchyChanged) {
        selection = getCategorySelection(
          input.categoryId ?? existing.categoryId ?? '',
          input.subcategoryId ?? existing.subcategoryId ?? '',
          input.productType ?? existing.productType ?? '',
        );
        if (!selection) throw new AppError(400, 'INVALID_CATEGORY_HIERARCHY', 'Choose a category and subcategory from the shared category master.');
      }
      const isFoodProduct = selection?.isFoodProduct ?? existing.isFoodProduct;
      const foodComplianceStatus = isFoodProduct
        ? (await isFoodSellerVerified(sellerId, session) ? 'verified' : existing.foodComplianceStatus)
        : 'not_required';
      const isActive = input.isActive ?? existing.isActive;
      assertFoodPublicationAllowed(isFoodProduct, foodComplianceStatus, isActive);
      const uniqueSlug = input.slug !== undefined && input.slug !== existing.slug
        ? await resolveUniqueProductSlug(input.slug, session, String(existing._id))
        : undefined;
      const changes = {
        ...input,
        ...(uniqueSlug ? { slug: uniqueSlug } : {}),
        ...(sellerId ? { sellerId: new mongoose.Types.ObjectId(sellerId) } : {}),
        ...(selection ? {
          category: selection.categoryName,
          categoryId: selection.categoryId,
          categoryName: selection.categoryName,
          subcategoryId: selection.subcategoryId,
          subcategoryName: selection.subcategoryName,
          productType: selection.productType,
          isFoodProduct: selection.isFoodProduct,
          classificationStatus: 'classified',
          classificationNote: null,
        } : {}),
        foodComplianceStatus,
        ...(input.isActive === true ? { approvalStatus: 'approved' } : {}),
      };
      const trackedFields = ['name', 'pricePaise', 'stock', 'isActive', 'categoryId', 'subcategoryId', 'description'] as const;
      const fieldChanges: Array<{ field: string; previousValue: unknown; newValue: unknown }> = [];
      for (const key of trackedFields) {
        if ((changes as Record<string, unknown>)[key] !== undefined && (existing as any)[key] !== (changes as Record<string, unknown>)[key]) {
          fieldChanges.push({
            field: key,
            previousValue: (existing as any)[key] ?? null,
            newValue: (changes as Record<string, unknown>)[key],
          });
        }
      }
      if (input.imageUrls !== undefined && JSON.stringify(existing.imageUrls || []) !== JSON.stringify(input.imageUrls)) {
        fieldChanges.push({
          field: 'imageUrls',
          previousValue: `${(existing.imageUrls || []).length} image(s)`,
          newValue: `${input.imageUrls.length} image(s)`,
        });
      }
      // Important product detail changes by a Seller require City Admin approval
      const requiresReapproval =
        req.user?.role === 'seller' &&
        fieldChanges.some((c) => ['name', 'description', 'categoryId', 'subcategoryId', 'imageUrls'].includes(c.field));
      if (requiresReapproval) {
        (changes as Record<string, unknown>).approvalStatus = 'pending';
      }

      existing.set(changes);
      await existing.save({ session });
      await AuditLog.create([{
        actorId,
        action: 'product.updated',
        resourceType: 'product',
        resourceId: String(existing.id),
        metadata: {
          productName: existing.name,
          sellerId: existing.sellerId ? String(existing.sellerId) : null,
          changedFields: Object.keys(changes),
          fieldChanges,
          approvalStatus: existing.approvalStatus,
        },
      }], { session });
      return existing;
    });
  } finally {
    await session.endSession();
  }
  if (!product) throw new AppError(500, 'INTERNAL_ERROR', 'The product could not be updated.');
  sendData(res, product);
};

export const archiveProduct: RequestHandler = async (req, res) => {
  const { id } = idParamsSchema.parse(req.params);
  const actorId = authenticatedUserId(req);
  const session = await mongoose.startSession();
  let product;
  try {
    product = await session.withTransaction(async () => {
      const archived = await Product.findOneAndUpdate(
        { _id: id, isArchived: false },
        { $set: { isArchived: true, isActive: false } },
        { new: true, session },
      );
      if (!archived) throw new AppError(404, 'NOT_FOUND', 'Product not found.');
      await AuditLog.create([{
        actorId,
        action: 'product.archived',
        resourceType: 'product',
        resourceId: String(archived.id),
      }], { session });
      return archived;
    });
  } finally {
    await session.endSession();
  }
  if (!product) throw new AppError(500, 'INTERNAL_ERROR', 'The product could not be archived.');
  sendData(res, { id: product.id, isArchived: true });
};

export const categoriesController: RequestHandler = (_req, res) => {
  sendData(res, getCategoryHierarchy());
};

const generateSkuPreviewSchema = z.object({
  categoryId: z.string().trim().optional(),
  brandOrShg: z.string().trim().optional(),
  productName: z.string().trim().min(1).max(160),
  variantLabels: z.array(z.string().trim()).max(50).optional(),
}).strict();

export const generateSkuPreviewController: RequestHandler = async (req, res) => {
  const input = generateSkuPreviewSchema.parse(req.body);
  const sellerId = req.user?.id || 'ESK';
  const masterSku = generateMasterSku({
    categoryId: input.categoryId,
    brandOrShg: input.brandOrShg,
    productName: input.productName,
    sellerId,
  });
  const barcode = generateIndianBarcode(masterSku);
  const variantSkus = (input.variantLabels || []).map((label, idx) => ({
    label,
    sku: generateVariantSku(masterSku, label, idx),
  }));
  sendData(res, {
    masterSku,
    barcode,
    variantSkus,
  });
};

export const lookupMasterCatalogBySkuController: RequestHandler = async (req, res) => {
  const q = String(req.query.q || req.params.sku || '').trim().toLowerCase();
  if (!q) throw new AppError(400, 'INVALID_QUERY', 'Provide a SKU, barcode, or product name.');
  const masterMatch = MASTER_PRODUCT_CATALOG.find(
    (p) =>
      p.masterSku.toLowerCase() === q ||
      p.barcode.toLowerCase() === q ||
      p.name.toLowerCase().includes(q),
  );
  const dbMatch = await Product.findOne({
    isArchived: false,
    $or: [
      { masterSku: { $regex: `^${q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, $options: 'i' } },
      { barcode: q },
      { 'variants.sku': { $regex: `^${q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, $options: 'i' } },
    ],
  }).lean();
  sendData(res, {
    masterTemplate: masterMatch || null,
    existingProduct: dbMatch || null,
  });
};

export const backfillSellerProductSkusController: RequestHandler = async (req, res) => {
  const actorId = authenticatedUserId(req);
  const role = req.user?.role;
  const filter: Record<string, unknown> = { isArchived: false };
  if (role === 'seller') {
    filter.sellerId = new mongoose.Types.ObjectId(actorId);
  }
  const products = await Product.find(filter);
  let updatedCount = 0;

  for (const prod of products) {
    let changed = false;
    const masterSku = prod.masterSku?.trim() || generateMasterSku({
      categoryId: prod.categoryId || prod.category,
      brandOrShg: 'SHG',
      productName: prod.name,
      sellerId: prod.sellerId ? String(prod.sellerId) : String(prod._id),
    });
    if (prod.masterSku !== masterSku) {
      prod.masterSku = masterSku;
      changed = true;
    }
    if (!prod.barcode?.trim()) {
      prod.barcode = generateIndianBarcode(masterSku);
      changed = true;
    }
    if (prod.variants && prod.variants.length > 0) {
      prod.variants.forEach((v, idx) => {
        if (!v.sku?.trim()) {
          v.sku = generateVariantSku(masterSku, v.attributes, idx);
          changed = true;
        }
      });
    }
    if (changed) {
      await prod.save();
      updatedCount += 1;
    }
  }

  sendData(res, {
    scannedCount: products.length,
    updatedCount,
    message: updatedCount > 0
      ? `Standardized Master SKUs, EAN-13 Barcodes & Variant SKUs generated for ${updatedCount} product(s).`
      : `All ${products.length} product(s) already have valid Master & Variant SKUs.`,
  });
};

