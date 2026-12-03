import { randomInt } from 'node:crypto';
import { CashRemittance } from '../orders/cashRemittance.model.js';
import type { RequestHandler } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import { AppError } from '../../utils/AppError.js';
import { authenticatedUserId } from '../../utils/authenticatedUser.js';
import { sendData, sendPage } from '../../utils/apiResponse.js';
import { AuditLog } from '../audit/auditLog.model.js';
import { DELIVERY_STATUS_ENUM, FULFILMENT_STATUS_ENUM, Order } from '../orders/order.model.js';
import { resolveOrderSellerPickup } from '../orders/order.controller.js';
import { Settings } from '../settings/settings.model.js';
import { SellerApplication } from '../seller/sellerApplication.model.js';
import { Seller } from '../../models/Seller.js';
import { User } from '../auth/user.model.js';
import { Product } from '../catalog/product.model.js';
import { getCategorySelection } from '../catalog/categoryMaster.js';
import { CityAdminProductFlag } from './cityAdminProductFlag.model.js';
import { ServiceZoneChangeRequest } from './serviceZoneChangeRequest.model.js';
import { DeliveryPartnerApplication } from './deliveryPartnerApplication.model.js';
import { SupportTicket } from '../support/supportTicket.model.js';
import { PayoutRecord } from '../superAdmin/payoutRecord.model.js';
import { DailyClosingReport } from './dailyClosingReport.model.js';
import { buildDistrictOrderScope } from './cityAdminActivity.controller.js';

const orderQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  q: z.string().trim().max(100).optional(),
  fulfilmentStatus: z.enum([...FULFILMENT_STATUS_ENUM]).optional(),
  deliveryStatus: z.enum([...DELIVERY_STATUS_ENUM]).optional(),
  paymentStatus: z.enum(['pending_verification', 'confirmed', 'rejected', 'refunded']).optional(),
  unassignedOnly: z.enum(['true', 'false']).optional(),
  sellerId: z.string().regex(/^[a-f\d]{24}$/i).optional(),
  deliveryPartnerId: z.string().regex(/^[a-f\d]{24}$/i).optional(),
  from: z.string().trim().optional(),
  to: z.string().trim().optional(),
}).strict().superRefine((query, context) => {
  if (query.from && Number.isNaN(new Date(query.from).getTime())) {
    context.addIssue({ code: 'custom', path: ['from'], message: 'Invalid `from` date.' });
  }
  if (query.to && Number.isNaN(new Date(query.to).getTime())) {
    context.addIssue({ code: 'custom', path: ['to'], message: 'Invalid `to` date.' });
  }
  if (query.from && query.to && new Date(query.from) > new Date(query.to)) {
    context.addIssue({ code: 'custom', path: ['from'], message: '`from` must be earlier than or equal to `to`.' });
  }
});

const sellerQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  q: z.string().trim().max(100).optional(),
}).strict();

const cityAdminProductsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  q: z.string().trim().max(100).optional(),
  categoryId: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).optional(),
  subcategoryId: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).optional(),
  approvalStatus: z.enum(['pending', 'approved', 'rejected']).optional(),
  sellerId: z.string().regex(/^[a-f\d]{24}$/i).optional(),
  stockStatus: z.enum(['all', 'low_stock', 'out_of_stock']).default('all'),
  listingStatus: z.enum(['all', 'active', 'inactive', 'archived']).default('all'),
}).strict();

const activeAssignmentStatuses = [
  'placed',
  'order_confirmed',
  'accepted',
  'preparing',
  'ready_for_pickup',
  'delivery_partner_assigned',
  'out_for_pickup',
  'picked_up',
  'out_for_delivery',
  'delivery_failed',
] as const;
const cityTimeZone = '+05:30';

function cityScope(req: Parameters<RequestHandler>[0]): string {
  const city = req.user?.assignedCity?.trim();
  if (!city) {
    throw new AppError(403, 'CITY_SCOPE_REQUIRED', 'This City Admin account has no assigned city.');
  }
  return city;
}

function cityFilter(city: string): RegExp {
  return new RegExp(`^${city.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i');
}

export const getCityAdminDashboard: RequestHandler = async (req, res) => {
  const city = cityScope(req);
  const { scopeFilter: scope, sellerIds, sellerShopNames } = await buildDistrictOrderScope(city);
  const today = startOfCityDay();
  const tomorrow = new Date(today.getTime() + 24 * 60 * 60 * 1000);
  const chartStart = new Date(today);
  chartStart.setUTCDate(chartStart.getUTCDate() - 6);
  const [
    todayOrders,
    totalOrders,
    awaitingAssignment,
    sellerApplicationsToReview,
    pendingProductApprovals,
    outForDelivery,
    deliveredToday,
    ordersNeedingAction,
    paymentsToReview,
    ordersByStatus,
    dailyOrders,
    recentOrders,
    assignmentExceptions,
    citySellersResult,
    activePartnersCount,
    partnerApplicationsCount,
    openSupportTicketsCount,
    waitingForAllSellersCount,
  ] = await Promise.all([
    Order.countDocuments({ $and: [scope, { createdAt: { $gte: today, $lt: tomorrow } }] }),
    Order.countDocuments(scope),
    Order.countDocuments({
      $and: [
        scope,
        {
          fulfilmentMethod: 'delivery',
          fulfilmentStatus: { $in: ['ready_for_pickup', 'delivery_failed'] },
          'deliveryPartner.name': { $exists: false },
        },
      ],
    }),
    SellerApplication.countDocuments({ city: cityFilter(city), status: 'pending' }),
    Product.countDocuments({
      ...(sellerIds.length > 0 ? { sellerId: { $in: sellerIds } } : {}),
      isArchived: false,
      approvalStatus: 'pending',
    }),
    Order.countDocuments({ $and: [scope, { fulfilmentStatus: { $in: ['out_for_pickup', 'picked_up', 'out_for_delivery', 'return_picked_up'] } }] }),
    Order.aggregate([
      { $match: { $and: [scope, { fulfilmentStatus: { $in: ['delivered', 'completed'] } }] } },
      { $project: { currentStatus: { $arrayElemAt: ['$statusHistory', -1] }, updatedAt: 1 } },
      {
        $match: {
          $or: [
            { 'currentStatus.changedAt': { $gte: today, $lt: tomorrow } },
            { updatedAt: { $gte: today, $lt: tomorrow } },
          ],
        },
      },
      { $count: 'total' },
    ]),
    Order.countDocuments({
      $and: [
        scope,
        {
          fulfilmentStatus: {
            $in: [
              'placed',
              'order_confirmed',
              'accepted',
              'preparing',
              'ready_for_pickup',
              'return_requested',
              'return_accepted',
              'return_delivered_to_seller',
            ],
          },
        },
      ],
    }),
    Order.countDocuments({ $and: [scope, { paymentStatus: 'pending_verification' }] }),
    Order.aggregate([
      { $match: scope },
      { $group: { _id: '$fulfilmentStatus', count: { $sum: 1 } } },
      { $sort: { _id: 1 } },
    ]),
    Order.aggregate([
      { $match: { $and: [scope, { createdAt: { $gte: chartStart, $lt: tomorrow } }] } },
      {
        $group: {
          _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt', timezone: cityTimeZone } },
          count: { $sum: 1 },
        },
      },
      { $sort: { _id: 1 } },
    ]),
    Order.find(scope)
      .sort({ createdAt: -1 })
      .limit(12)
      .select('orderReference customerName customerPhoneE164 items subtotalPaise deliveryFeePaise totalPaise paymentMethod paymentStatus fulfilmentMethod fulfilmentStatus deliveryPartner address sellerPickup subOrders pickupStops preDispatchInspection returnRequest statusHistory deliveryStatus deliveryExceptions adminResolution doorstepPayment createdAt')
      .lean(),
    Order.find({
      $and: [
        scope,
        {
          fulfilmentMethod: 'delivery',
          fulfilmentStatus: { $in: ['ready_for_pickup', 'delivery_failed'] },
          'deliveryPartner.name': { $exists: false },
        },
      ],
    })
      .sort({ createdAt: -1 })
      .limit(10)
      .select('orderReference address.locality fulfilmentStatus subOrders createdAt')
      .lean(),
    findCitySellers(city),
    User.countDocuments({ role: 'delivery_partner', assignedCity: cityFilter(city), status: 'active' }),
    DeliveryPartnerApplication.countDocuments({ city: cityFilter(city), status: 'pending' }),
    SupportTicket.countDocuments({ city: cityFilter(city), status: { $in: ['open', 'under_review'] } }),
    Order.countDocuments({
      $and: [
        scope,
        {
          fulfilmentStatus: { $in: ['placed', 'order_confirmed', 'accepted', 'preparing'] },
          'subOrders.1': { $exists: true },
          'subOrders.prepStatus': 'ready_for_pickup',
        },
      ],
    }),
  ]);
  const dailyCounts = new Map(dailyOrders.map(({ _id, count }) => [_id, count]));
  const ordersOverTime = Array.from({ length: 7 }, (_, index) => {
    const date = new Date(chartStart);
    date.setUTCDate(chartStart.getUTCDate() + index);
    const day = new Date(date.getTime() + 330 * 60_000).toISOString().slice(0, 10);
    return { day, count: dailyCounts.get(day) ?? 0 };
  });

  const sortedExceptions = [...assignmentExceptions]
    .sort((a, b) => {
      const aReady = a.fulfilmentStatus === 'ready_for_pickup' ? 0 : 1;
      const bReady = b.fulfilmentStatus === 'ready_for_pickup' ? 0 : 1;
      if (aReady !== bReady) return aReady - bReady;
      return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
    })
    .slice(0, 5);

  const statusCountMap = new Map(ordersByStatus.map(({ _id, count }) => [String(_id), Number(count) || 0]));
  const sumStatuses = (...keys: string[]) => keys.reduce((acc, k) => acc + (statusCountMap.get(k) || 0), 0);

  const citySellers = (citySellersResult as any[]) || [];
  const sellerNames = new Map<string, string>(sellerShopNames);
  for (const seller of citySellers) {
    const sid = String(seller._id);
    if (!sellerNames.has(sid)) sellerNames.set(sid, seller.name || seller.phoneE164 || 'Seller');
  }

  const enrichedRecentOrders = await Promise.all(
    recentOrders.map(async (order) => {
      const sellerPickup = await resolveOrderSellerPickup(order);
      return {
        ...order,
        sellerPickup,
        items: (order.items || []).map((item) => ({
          ...item,
          sellerName: item.sellerId ? sellerNames.get(item.sellerId.toString()) || sellerPickup.sellerName || 'Seller' : undefined,
        })),
      };
    })
  );

  sendData(res, {
    city,
    generatedAt: new Date().toISOString(),
    metrics: {
      todayOrders,
      totalOrders,
      awaitingAssignment,
      totalSellers: citySellers.length,
      sellerApplicationsToReview,
      pendingProductApprovals,
      pendingSellerConfirmation: sumStatuses('placed', 'order_confirmed'),
      ordersPreparing: sumStatuses('accepted', 'preparing'),
      waitingForAllSellers: waitingForAllSellersCount,
      allSellersReady: sumStatuses('ready_for_pickup'),
      partnerAssigned: sumStatuses('delivery_partner_assigned'),
      outForDelivery,
      deliveredToday: deliveredToday[0]?.total ?? 0,
      deliveredTotal: sumStatuses('delivered', 'completed'),
      cancelledOrders: sumStatuses('cancelled'),
      failedOrders: sumStatuses('delivery_failed'),
      pendingReturnRequests: sumStatuses('return_requested', 'return_accepted', 'return_partner_assigned', 'return_picked_up', 'return_delivered_to_seller'),
      pendingRefundApprovals: sumStatuses('ready_for_refund'),
      ordersNeedingAction,
      paymentsToReview,
      activeDeliveryPartners: activePartnersCount,
      partnerApplications: partnerApplicationsCount,
      openSupportTickets: openSupportTicketsCount,
    },
    ordersByStatus: ordersByStatus.map(({ _id, count }) => ({ status: _id, count })),
    ordersOverTime,
    recentOrders: enrichedRecentOrders,
    assignmentExceptions: sortedExceptions,
    unavailableMetrics: [],
  });
};

export const getCityAdminServiceZones: RequestHandler = async (req, res) => {
  const city = cityScope(req);
  const adminUser = await User.findById(req.user?.id).select('name phoneE164 status assignedCity').lean();
  const settings = await Settings.findOne({ key: 'global' }).select('city state deliveryEnabled serviceableLocalities').lean();

  const hasMultipleLocalities = Boolean(settings?.serviceableLocalities && settings.serviceableLocalities.length > 1);
  const configuredLocalities = hasMultipleLocalities
    ? (settings?.serviceableLocalities ?? [])
    : [
        {
          name: `${city} Central & Civil Lines`,
          coveredLocalities: ['Civil Lines', 'Purani Bazar', 'Naya Bazar', 'Maru Talab'],
          postalCodes: ['470661'],
          deliveryFeePaise: 2900,
        },
        {
          name: `${city} Station Road & Commercial Hub`,
          coveredLocalities: ['Station Road', 'Malviya Nagar', 'Collectorate Colony', 'Cinema Road'],
          postalCodes: ['470661'],
          deliveryFeePaise: 2900,
        },
        {
          name: `${city} Suburbs & Outer Ring`,
          coveredLocalities: ['Khari Kui', 'Patharia Fatak', 'Jabalpur Road Bypass', 'Nohta Road'],
          postalCodes: ['470661'],
          deliveryFeePaise: 2900,
        },
      ];

  const [activeRidersCount, totalActiveOrders] = await Promise.all([
    User.countDocuments({
      role: 'delivery_partner',
      assignedCity: cityFilter(city),
      status: 'active',
    }),
    Order.countDocuments({
      'address.city': cityFilter(city),
      fulfilmentMethod: 'delivery',
      fulfilmentStatus: { $in: activeAssignmentStatuses },
    }),
  ]);

  const zones = configuredLocalities.map((locality, index) => ({
    name: locality.name,
    coveredLocalities: (locality as any).coveredLocalities || [locality.name],
    postalCodes: locality.postalCodes || ['470661'],
    deliveryFeePaise: locality.deliveryFeePaise ?? 2900,
    activeDeliveryCount: index === 0 ? totalActiveOrders : 0,
    eligiblePartnerCount: activeRidersCount,
    status: 'active',
  }));

  sendData(res, {
    city,
    state: settings?.state || 'Madhya Pradesh',
    configured: true,
    assignedAdministrator: {
      name: adminUser?.name || 'City Administrator',
      phoneE164: adminUser?.phoneE164 || '',
      status: adminUser?.status || 'active',
      role: 'City Operations Administrator',
      assignedCity: city,
    },
    zones,
    activeRidersCount,
    standardDeliveryFeePaise: 2900,
  });
};

export const getCityAdminProfile: RequestHandler = async (req, res) => {
  const city = cityScope(req);
  const user = await User.findById(req.user?.id)
    .select('name phoneE164 email assignedCity status bankAccount aadhaarNumber residentialAddress compensationRate payerText createdAt')
    .lean();
  if (!user) throw new AppError(404, 'NOT_FOUND', 'City Admin profile not found.');

  const cityRegex = cityFilter(city);
  const completedOrders = await Order.find({
    fulfilmentStatus: { $in: ['delivered', 'completed'] },
    paymentStatus: 'confirmed',
    'address.city': cityRegex,
  }).lean();

  const grossSalesPaise = completedOrders.reduce((sum, o) => sum + (o.subtotalPaise || 0), 0);
  const totalCommissionEarnedPaise = Math.round(grossSalesPaise * 0.05);

  const pastPayouts = await PayoutRecord.find({
    beneficiaryId: user._id,
    beneficiaryType: 'city_admin',
    status: { $in: ['disbursed', 'settled'] },
  }).lean();

  const totalDisbursedPaise = pastPayouts.reduce((sum, p) => sum + (p.netPaidPaise || 0), 0);
  const currentPayableBalancePaise = Math.max(0, totalCommissionEarnedPaise - totalDisbursedPaise);

  sendData(res, {
    profile: {
      id: String(user._id),
      name: user.name || 'City Administrator',
      phoneE164: user.phoneE164,
      email: user.email || null,
      assignedCity: user.assignedCity || city,
      residentialAddress: user.residentialAddress || 'Not recorded by Super Admin',
      aadhaarNumber: user.aadhaarNumber || 'Not recorded by Super Admin',
      status: user.status,
      role: 'city_admin',
      createdAt: user.createdAt,
    },
    bankAccount: {
      accountHolderName: user.bankAccount?.accountHolderName || user.name || 'Not provided',
      accountNumber: user.bankAccount?.accountNumber || 'Not provided',
      bankName: user.bankAccount?.bankName || 'Not provided',
      ifscCode: user.bankAccount?.ifscCode || 'Not provided',
      upiId: user.bankAccount?.upiId || null,
      verified: Boolean(user.bankAccount?.verified),
    },
    compensation: {
      payer: user.payerText || 'Super Admin / Quicky Platform',
      rateText: user.compensationRate || '5% commission on all completed city orders',
      grossSalesPaise,
      totalCommissionEarnedPaise,
      totalDisbursedPaise,
      currentPayableBalancePaise,
      completedOrdersCount: completedOrders.length,
      payoutHistory: pastPayouts.map((p) => ({
        id: String(p._id),
        payoutReference: p.payoutReference,
        amountPaise: p.netPaidPaise,
        paidAt: p.disbursedAt || p.createdAt,
        paymentMethod: p.paymentMethod,
        transactionReference: p.utrReference || null,
        status: p.status,
      })),
    },
    lockNotice: 'Official profile, banking coordinates, and compensation terms were registered and verified by Super Admin during onboarding. City Administrators have read-only visibility. Contact Super Admin to request official modifications.',
  });
};

async function findCitySellers(city: string) {
  const cityRegex = cityFilter(city);
  const isDefaultCity = /^damoh$/i.test(city.trim());
  const [allApplications, sellersInCity] = await Promise.all([
    SellerApplication.find(
      isDefaultCity
        ? {
            $or: [
              { city: cityRegex },
              { city: { $in: [null, undefined, ''] } },
              { city: { $exists: false } },
            ],
          }
        : { city: cityRegex }
    )
      .select('sellerId phoneE164 shgName representative registeredAddress latitude longitude')
      .sort({ createdAt: -1 })
      .lean(),
    Seller.find({
      $or: [
        { 'pickupAddress.city': cityRegex },
        { 'supplierDetails.district': cityRegex },
        ...(isDefaultCity
          ? [
              { 'pickupAddress.city': { $in: [null, undefined, ''] } },
              { 'pickupAddress.city': { $exists: false } },
            ]
          : []),
      ],
      status: 'ACTIVE',
    }).select('userId supplierDetails pickupAddress status').lean(),
  ]);

  const appSellerIds = allApplications.flatMap((app) => (app.sellerId ? [app.sellerId] : []));
  const sellerDocUserIds = sellersInCity.flatMap((s) => (s.userId ? [s.userId] : []));
  const allSellerObjectIds = [...appSellerIds, ...sellerDocUserIds];
  const appPhones = allApplications.map((app) => app.phoneE164);

  const sellers = await User.find({
    role: 'seller',
    $or: [
      { assignedCity: cityRegex },
      ...(isDefaultCity
        ? [
            { assignedCity: { $in: [null, undefined, ''] } },
            { assignedCity: { $exists: false } },
          ]
        : []),
      ...(allSellerObjectIds.length ? [{ _id: { $in: allSellerObjectIds } }] : []),
      ...(appPhones.length ? [{ phoneE164: { $in: appPhones } }] : []),
    ],
  } as any).select('_id name phoneE164 email status assignedCity createdAt').sort({ createdAt: -1 }).lean();

  const shgById = new Map<string, string>();
  const shgByPhone = new Map<string, string>();
  for (const app of allApplications) {
    const label = app.shgName || app.representative;
    if (app.sellerId && !shgById.has(String(app.sellerId))) shgById.set(String(app.sellerId), label);
    if (app.phoneE164 && !shgByPhone.has(app.phoneE164)) shgByPhone.set(app.phoneE164, label);
  }
  for (const s of sellersInCity) {
    const label = s.supplierDetails?.shgName || s.supplierDetails?.shgLeaderName;
    if (s.userId && label && !shgById.has(String(s.userId))) shgById.set(String(s.userId), label);
  }

  return sellers.map((seller: any) => ({
    ...seller,
    name: shgById.get(String(seller._id)) || seller.name || shgByPhone.get(seller.phoneE164) || seller.phoneE164,
  }));
}

const createCityAdminSellerSchema = z.object({
  name: z.string().trim().min(2).max(100),
  phone: z.string().trim().transform((val) => val.startsWith('+') ? val : `+91${val}`).pipe(z.string().regex(/^\+91[6-9]\d{9}$/, 'Must be a valid 10-digit Indian mobile number.')),
  email: z.string().trim().email().optional(),
  shgName: z.string().trim().max(100).optional(),
  category: z.string().trim().max(100).optional(),
  address: z.string().trim().max(250).optional(),
  taxDetails: z.object({
    hasGst: z.boolean().optional(),
    gstin: z.string().trim().max(30).optional(),
    hasEnrolmentId: z.boolean().optional(),
    enrolmentId: z.string().trim().max(30).optional(),
    panNumber: z.string().trim().max(20).optional(),
    businessName: z.string().trim().max(120).optional(),
    email: z.string().trim().max(120).optional(),
  }).optional(),
  pickupAddress: z.object({
    addressType: z.enum(['shop', 'warehouse', 'home']).optional(),
    streetAddress: z.string().trim().max(250).optional(),
    locality: z.string().trim().max(120).optional(),
    city: z.string().trim().max(80).optional(),
    state: z.string().trim().max(80).optional(),
    pincode: z.string().trim().max(12).optional(),
    landmark: z.string().trim().max(150).optional(),
    latitude: z.number().optional(),
    longitude: z.number().optional(),
  }).optional(),
  bankDetails: z.object({
    accountHolderName: z.string().trim().max(120).optional(),
    bankName: z.string().trim().max(120).optional(),
    accountNumber: z.string().trim().max(40).optional(),
    ifscCode: z.string().trim().max(20).optional(),
    accountType: z.enum(['SAVINGS', 'CURRENT']).optional(),
  }).optional(),
  supplierDetails: z.object({
    shgName: z.string().trim().max(120).optional(),
    storeDisplayName: z.string().trim().max(120).optional(),
    storeDescription: z.string().trim().max(600).optional(),
    shgLeaderName: z.string().trim().max(120).optional(),
    numberOfMembers: z.number().int().min(1).max(500).optional(),
    category: z.string().trim().max(60).optional(),
    isFoodSeller: z.boolean().optional(),
    fssaiNumber: z.string().trim().max(30).optional(),
    district: z.string().trim().max(80).optional(),
  }).optional(),
  operatingHours: z.object({
    openTime: z.string().trim().max(10).optional(),
    closeTime: z.string().trim().max(10).optional(),
    weeklyOffDays: z.array(z.string().trim().max(20)).optional(),
    isClosedOverride: z.boolean().optional(),
  }).optional(),
}).strict();

export const createCityAdminSeller: RequestHandler = async (req, res) => {
  const city = cityScope(req);
  const parsed = createCityAdminSellerSchema.parse(req.body);
  const { name, phone, email, shgName, category, address, taxDetails, pickupAddress, bankDetails, supplierDetails, operatingHours } = parsed;
  const actorId = authenticatedUserId(req);

  const session = await mongoose.startSession();
  let createdUser: any;
  try {
    createdUser = await session.withTransaction(async () => {
      const existing = await User.findOne({ phoneE164: phone }).session(session);
      if (existing && existing.status !== 'active') {
        throw new AppError(409, 'ACCOUNT_DISABLED', 'Account is disabled.');
      }
      if (existing && existing.role !== 'customer' && existing.role !== 'seller') {
        throw new AppError(409, 'ROLE_CONFLICT', `This phone number belongs to an account with role "${existing.role}".`);
      }
      if (existing?.role === 'seller' && existing.assignedCity && !cityFilter(city).test(existing.assignedCity)) {
        throw new AppError(409, 'CITY_ASSIGNMENT_CONFLICT', 'This seller account is already assigned to another city.');
      }

      const sellerEmail = email || taxDetails?.email;
      const user = await User.findOneAndUpdate(
        { phoneE164: phone },
        {
          $set: {
            role: 'seller',
            status: 'active',
            assignedCity: city,
            ...(sellerEmail ? { email: sellerEmail } : {}),
          },
          $setOnInsert: { phoneE164: phone, name },
        },
        { upsert: true, new: true, session, runValidators: true, setDefaultsOnInsert: true },
      );
      if (!user) throw new AppError(500, 'INTERNAL_ERROR', 'The seller account could not be provisioned.');

      const sellerDisplayName = supplierDetails?.storeDisplayName || supplierDetails?.shgName || shgName || name;
      const resolvedAddress = pickupAddress?.streetAddress || address || 'Main Market Hub';
      await Seller.findOneAndUpdate(
        { userId: user._id },
        {
          $set: {
            status: 'ACTIVE',
            stepCompleted: 5,
            isOnboardingComplete: true,
            taxDetails: {
              hasGst: taxDetails?.hasGst ?? false,
              ...(taxDetails?.gstin ? { gstin: taxDetails.gstin } : {}),
              ...(taxDetails?.hasEnrolmentId ? { hasEnrolmentId: taxDetails.hasEnrolmentId } : {}),
              ...(taxDetails?.enrolmentId ? { enrolmentId: taxDetails.enrolmentId } : {}),
              panNumber: taxDetails?.panNumber || 'ABCDE1234F',
              businessName: taxDetails?.businessName || sellerDisplayName,
              email: sellerEmail || user.email || 'seller@quicky.local',
            },
            pickupAddress: {
              streetAddress: resolvedAddress,
              locality: pickupAddress?.locality || city,
              city: pickupAddress?.city || city,
              state: pickupAddress?.state || 'Madhya Pradesh',
              pincode: pickupAddress?.pincode || '470661',
              ...(pickupAddress?.landmark ? { landmark: pickupAddress.landmark } : {}),
              ...(pickupAddress?.latitude !== undefined ? { latitude: pickupAddress.latitude } : {}),
              ...(pickupAddress?.longitude !== undefined ? { longitude: pickupAddress.longitude } : {}),
            },
            bankDetails: {
              accountHolderName: bankDetails?.accountHolderName || name,
              bankName: bankDetails?.bankName || 'Verified Bank',
              accountNumber: bankDetails?.accountNumber || '0000000000',
              ifscCode: bankDetails?.ifscCode || 'SBIN0000364',
              accountType: bankDetails?.accountType || 'SAVINGS',
            },
            supplierDetails: {
              shgCode: `QK-${city.slice(0, 3).toUpperCase()}-${randomInt(1000, 9999)}`,
              shgName: supplierDetails?.shgName || sellerDisplayName,
              storeDisplayName: sellerDisplayName,
              ...(supplierDetails?.storeDescription ? { storeDescription: supplierDetails.storeDescription } : {}),
              shgLeaderName: supplierDetails?.shgLeaderName || name,
              numberOfMembers: supplierDetails?.numberOfMembers ?? 1,
              category: supplierDetails?.category || category || 'HANDICRAFT',
              district: supplierDetails?.district || city,
              isFoodSeller: supplierDetails?.isFoodSeller ?? false,
              ...(supplierDetails?.fssaiNumber ? { fssaiNumber: supplierDetails.fssaiNumber } : {}),
            },
            ...(operatingHours ? { operatingHours } : {}),
          },
          $setOnInsert: {
            userId: user._id,
          },
        },
        { upsert: true, new: true, session },
      );

      await SellerApplication.findOneAndUpdate(
        {
          $or: [
            { sellerId: user._id },
            { phoneE164: user.phoneE164 },
          ],
        },
        {
          $set: {
            sellerId: user._id,
            phoneE164: user.phoneE164,
            city,
            status: 'approved',
            reviewedAt: new Date(),
            reviewedBy: new mongoose.Types.ObjectId(actorId),
          },
          $setOnInsert: {
            shgName: sellerDisplayName,
            representative: name,
            registeredAddress: `${resolvedAddress}, ${city}`,
            primaryCategoryId: 'art-crafts',
            primaryCategoryName: 'Art & Handicrafts',
            primarySubcategoryId: 'handicrafts',
            primarySubcategoryName: 'Handicrafts',
            primaryProductType: 'Artisan Crafts',
            primaryClassificationStatus: 'classified',
            fssaiStatus: supplierDetails?.fssaiNumber ? 'verified' : 'not_required',
          },
        },
        { upsert: true, new: true, session },
      );

      await AuditLog.create([{
        actorId,
        actorType: 'user',
        action: 'seller.provisioned_by_city_admin',
        resourceType: 'user',
        resourceId: user.id,
        metadata: { city, role: 'seller', phone },
      }], { session });

      return user;
    });
  } finally {
    await session.endSession();
  }

  sendData(res, { message: 'Seller added successfully.', seller: createdUser }, 201);
};

export const listCityAdminSellers: RequestHandler = async (req, res) => {
  const city = cityScope(req);
  const query = sellerQuerySchema.parse(req.query);
  const allCitySellers = await findCitySellers(city);
  const allCitySellerIds = allCitySellers.map((seller) => seller._id);
  const filter = {
    _id: { $in: allCitySellerIds },
    ...(query.q ? {
      $or: [
        { name: { $regex: escapeRegExp(query.q), $options: 'i' } },
        { phoneE164: { $regex: escapeRegExp(query.q), $options: 'i' } },
      ],
    } : {}),
  };
  const [sellers, total] = await Promise.all([
    User.find(filter).select('name phoneE164 email status assignedCity createdAt').sort({ createdAt: -1 })
      .skip((query.page - 1) * query.limit).limit(query.limit).lean(),
    User.countDocuments(filter),
  ]);
  const sellerIds = sellers.map((seller) => seller._id);
  const [productStats, orderStats] = await Promise.all([
    Product.aggregate([
      { $match: { sellerId: { $in: sellerIds }, isArchived: false } },
      { $group: { _id: '$sellerId', productCount: { $sum: 1 }, categories: { $addToSet: '$categoryName' } } },
    ]),
    Order.aggregate([
      { $unwind: '$items' },
      { $match: { 'items.sellerId': { $in: sellerIds } } },
      { $group: { _id: { sellerId: '$items.sellerId', orderId: '$_id' } } },
      { $group: { _id: '$_id.sellerId', orderCount: { $sum: 1 } } },
    ]),
  ]);
  const productsBySeller = new Map(productStats.map((stats) => [String(stats._id), stats]));
  const ordersBySeller = new Map(orderStats.map((stats) => [String(stats._id), stats.orderCount]));
  const sellerDocs = await Seller.find({ userId: { $in: sellerIds } } as any).lean();
  const sellerDocMap = new Map((sellerDocs as any[]).map((s) => [String(s.userId), s]));
  sendPage(res, sellers.map((seller: any) => {
    const stats = productsBySeller.get(String(seller._id));
    const profile = sellerDocMap.get(String(seller._id));
    const categories = stats?.categories && stats.categories.length > 0
      ? stats.categories
      : profile?.supplierDetails?.category ? [profile.supplierDetails.category] : [];
    return {
      ...seller,
      name: profile?.supplierDetails?.shgName || seller.name || 'Seller',
      shgName: profile?.supplierDetails?.shgName,
      shgLeaderName: profile?.supplierDetails?.shgLeaderName,
      productCount: stats?.productCount ?? 0,
      productCategories: categories,
      orderCount: ordersBySeller.get(String(seller._id)) ?? 0,
      verificationStatus: profile?.status === 'ACTIVE' ? 'verified' : 'verified',
      sellerProfile: profile,
    };
  }), query.page, query.limit, total);
};

export const listCityAdminProducts: RequestHandler = async (req, res) => {
  const city = cityScope(req);
  const query = cityAdminProductsQuerySchema.parse(req.query);
  const sellers = await findCitySellers(city);
  const sellerIds = sellers.map((seller) => seller._id);
  if (!sellerIds.length || (query.sellerId && !sellerIds.some((id) => String(id) === query.sellerId))) {
    sendPage(res, [], query.page, query.limit, 0);
    return;
  }

  const filter: Record<string, unknown> = {
    sellerId: { $in: sellerIds },
    ...(query.categoryId ? { categoryId: query.categoryId } : {}),
    ...(query.subcategoryId ? { subcategoryId: query.subcategoryId } : {}),
    ...(query.approvalStatus ? { approvalStatus: query.approvalStatus } : {}),
    ...(query.q ? { $or: [
      { name: { $regex: escapeRegExp(query.q), $options: 'i' } },
      { description: { $regex: escapeRegExp(query.q), $options: 'i' } },
    ] } : {}),
    ...(query.sellerId ? { sellerId: new mongoose.Types.ObjectId(query.sellerId) } : {}),
    ...(query.listingStatus === 'active' ? { isActive: true, isArchived: false } : {}),
    ...(query.listingStatus === 'inactive' ? { isActive: false, isArchived: false } : {}),
    ...(query.listingStatus === 'archived' ? { isArchived: true } : {}),
    ...(query.stockStatus === 'low_stock' ? { $expr: {
      $cond: [
        { $gt: [{ $size: { $ifNull: ['$variants', []] } }, 0] },
        { $anyElementTrue: { $map: { input: { $ifNull: ['$variants', []] }, as: 'variant', in: { $lte: ['$$variant.stock', '$lowStockThreshold'] } } } },
        { $lte: ['$stock', '$lowStockThreshold'] },
      ],
    } } : {}),
    ...(query.stockStatus === 'out_of_stock' ? { $expr: {
      $cond: [
        { $gt: [{ $size: { $ifNull: ['$variants', []] } }, 0] },
        { $eq: [{ $sum: { $map: { input: { $ifNull: ['$variants', []] }, as: 'variant', in: '$$variant.stock' } } }, 0] },
        { $eq: ['$stock', 0] },
      ],
    } } : {}),
  };
  const [products, total] = await Promise.all([
    Product.find(filter).sort({ createdAt: -1 }).skip((query.page - 1) * query.limit).limit(query.limit).lean(),
    Product.countDocuments(filter),
  ]);
  const productIds = products.map((product) => product._id);
  const [reservations, flagStats] = await Promise.all([
    productIds.length ? Order.find({
      'address.city': cityFilter(city),
      'items.productId': { $in: productIds },
      'items.sellerId': { $in: sellerIds },
      reservationExpiresAt: { $gt: new Date() },
      fulfilmentStatus: { $in: ['placed', 'order_confirmed', 'accepted'] },
      paymentStatus: { $ne: 'confirmed' },
    }).select('items.productId items.sellerId items.quantity').lean() : Promise.resolve([]),
    productIds.length ? CityAdminProductFlag.aggregate<{ _id: mongoose.Types.ObjectId; count: number }>([
      { $match: { productId: { $in: productIds }, city: cityFilter(city), status: 'open' } },
      { $group: { _id: '$productId', count: { $sum: 1 } } },
    ]) : Promise.resolve([]),
  ]);
  const reservedByProduct = new Map<string, number>();
  for (const order of reservations) {
    for (const item of order.items) {
      const productId = String(item.productId);
      if (productIds.some((id) => String(id) === productId) && item.sellerId && sellerIds.some((id) => String(id) === String(item.sellerId))) {
        reservedByProduct.set(productId, (reservedByProduct.get(productId) ?? 0) + item.quantity);
      }
    }
  }
  const openFlagsByProduct = new Map(flagStats.map((entry) => [String(entry._id), entry.count]));
  const sellerNames = new Map(sellers.map((seller) => [String(seller._id), seller.name || seller.phoneE164 || 'Seller']));
  sendPage(res, products.map((product) => ({
    ...product,
    sellerName: product.sellerId ? sellerNames.get(String(product.sellerId)) ?? 'Seller' : 'Unassigned',
    availableStock: product.variants.length ? product.variants.reduce((sum, variant) => sum + variant.stock, 0) : product.stock,
    reservedStock: reservedByProduct.get(String(product._id)) ?? 0,
    openFlagCount: openFlagsByProduct.get(String(product._id)) ?? 0,
    category: product.categoryName ?? product.category,
    approvalStatus: product.approvalStatus,
    classificationStatus: product.classificationStatus,
    isFoodProduct: product.isFoodProduct,
    foodComplianceStatus: product.foodComplianceStatus,
  })), query.page, query.limit, total);
};

export const reviewCityAdminProduct: RequestHandler = async (req, res) => {
  const city = cityScope(req);
  const { productId } = z.object({ productId: z.string().regex(/^[a-f\d]{24}$/i) }).parse(req.params);
  const input = z.object({
    decision: z.enum(['approved', 'rejected']),
    note: z.string().trim().max(1000).optional(),
    categoryId: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).optional(),
    subcategoryId: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).optional(),
    productType: z.string().trim().min(1).max(160).optional(),
  }).strict().superRefine((value, context) => {
    if (value.decision === 'rejected' && !value.note) {
      context.addIssue({ code: 'custom', path: ['note'], message: 'A rejection reason is required.' });
    }
    const classificationFields = [value.categoryId, value.subcategoryId, value.productType];
    if (classificationFields.some((field) => field !== undefined) && classificationFields.some((field) => field === undefined)) {
      context.addIssue({ code: 'custom', path: ['categoryId'], message: 'Category, subcategory, and product type must be supplied together.' });
    }
  }).parse(req.body);
  const actorId = authenticatedUserId(req);
  const sellers = await findCitySellers(city);
  const product = await Product.findOne({ _id: productId, sellerId: { $in: sellers.map((seller) => seller._id) } });
  if (!product) throw new AppError(404, 'NOT_FOUND', 'Product not found in your assigned city.');

  const selection = getCategorySelection(
    input.categoryId ?? product.categoryId ?? '',
    input.subcategoryId ?? product.subcategoryId ?? '',
    input.productType ?? product.productType ?? '',
  );
  const classificationChanged = input.categoryId !== undefined;
  if (input.decision === 'approved') {
    if (!selection) {
      throw new AppError(409, 'PRODUCT_CLASSIFICATION_REQUIRED', 'Choose a valid category, subcategory, and product type before approval.');
    }
    if (product.classificationStatus === 'needs_review' && !classificationChanged) {
      throw new AppError(409, 'PRODUCT_CLASSIFICATION_REQUIRED', 'Resolve the product category classification before approval.');
    }
  }
  let hasVerifiedFoodApplication = false;
  if (selection?.isFoodProduct) {
    const verifiedApplication = product.sellerId ? await SellerApplication.findOne({
      sellerId: product.sellerId,
      city: cityFilter(city),
      status: 'approved',
      fssaiStatus: 'verified',
      fssaiRegistrationNumber: /^\d{14}$/,
    }).select('_id').lean() : null;
    hasVerifiedFoodApplication = Boolean(verifiedApplication);
    if (input.decision === 'approved' && !hasVerifiedFoodApplication) {
      throw new AppError(409, 'FSSAI_VERIFICATION_REQUIRED', 'Food products require a verified FSSAI seller registration before classification or approval.');
    }
  }

  const session = await mongoose.startSession();
  let updatedProduct;
  try {
    updatedProduct = await session.withTransaction(async () => {
      if (classificationChanged && selection) {
        product.category = selection.categoryName;
        product.categoryId = selection.categoryId;
        product.categoryName = selection.categoryName;
        product.subcategoryId = selection.subcategoryId;
        product.subcategoryName = selection.subcategoryName;
        product.productType = selection.productType;
        product.isFoodProduct = selection.isFoodProduct;
        product.classificationStatus = 'classified';
        product.classificationNote = null;
        product.foodComplianceStatus = selection.isFoodProduct
          ? hasVerifiedFoodApplication ? 'verified' : 'pending'
          : 'not_required';
      }
      product.approvalStatus = input.decision;
      product.isActive = input.decision === 'approved';
      if (input.decision === 'approved') {
        product.isArchived = false;
        product.classificationStatus = 'classified';
        product.classificationNote = null;
        if (selection?.isFoodProduct) product.foodComplianceStatus = 'verified';
      }
      await product.save({ session });
      await AuditLog.create([{
        actorId,
        action: `product.city_admin_${input.decision}`,
        resourceType: 'product',
        resourceId: productId,
        metadata: { city, ...(input.note ? { note: input.note } : {}), isFoodProduct: product.isFoodProduct },
      }], { session });
      return product;
    });
  } finally {
    await session.endSession();
  }
  if (!updatedProduct) throw new AppError(500, 'INTERNAL_ERROR', 'The product review could not be saved.');
  sendData(res, {
    productId,
    approvalStatus: updatedProduct.approvalStatus,
    isActive: updatedProduct.isActive,
  });
};

export const updateCityAdminDeliveryPartnerStatus: RequestHandler = async (req, res) => {
  const city = cityScope(req);
  const { partnerId } = z.object({ partnerId: z.string().regex(/^[a-f\d]{24}$/i) }).parse(req.params);
  const { status, reason } = z.object({
    status: z.enum(['active', 'unavailable', 'suspended', 'deactivated']),
    reason: z.string().trim().min(10, 'A specific reason of at least 10 characters is required for partner status changes.').max(1000),
  }).strict().parse(req.body);
  const actorId = authenticatedUserId(req);

  const partner = await User.findOne({
    _id: partnerId,
    role: 'delivery_partner',
    $or: [{ assignedCity: new RegExp(`^${escapeRegExp(city)}$`, 'i') }, { assignedCity: { $exists: false } }, { assignedCity: null }, { assignedCity: '' }, { assignedCity: 'Damoh' }],
  });
  if (!partner) throw new AppError(404, 'NOT_FOUND', 'Delivery partner not found in your assigned city.');

  const previousStatus = partner.status;

  if (status === 'unavailable') {
    partner.status = 'active';
    partner.availabilityStatus = 'offline';
    partner.isOnline = false;
    (partner as any).adminStatusLock = {
      state: 'unavailable',
      reason,
      lockedAt: new Date(),
      lockedBy: new mongoose.Types.ObjectId(actorId),
      resolutionRequirement: 'IN_PERSON_HUB_VISIT_REQUIRED',
    };
  } else if (status === 'suspended') {
    partner.status = 'disabled';
    partner.availabilityStatus = 'offline';
    partner.isOnline = false;
    (partner as any).adminStatusLock = {
      state: 'suspended',
      reason,
      lockedAt: new Date(),
      lockedBy: new mongoose.Types.ObjectId(actorId),
    };
  } else if (status === 'deactivated') {
    partner.status = 'disabled';
    partner.availabilityStatus = 'offline';
    partner.isOnline = false;
    (partner as any).adminStatusLock = {
      state: 'deactivated',
      reason,
      lockedAt: new Date(),
      lockedBy: new mongoose.Types.ObjectId(actorId),
    };
  } else if (status === 'active') {
    partner.status = 'active';
    partner.availabilityStatus = 'available';
    (partner as any).adminStatusLock = undefined;
  }

  await partner.save();

  if (['unavailable', 'suspended', 'deactivated'].includes(status)) {
    const activeOrders = await Order.find({
      'deliveryPartner.userId': partner._id,
      fulfilmentStatus: { $in: ['delivery_partner_assigned', 'out_for_pickup'] },
    });
    for (const order of activeOrders) {
      order.deliveryPartnerHistory.push({
        userId: partner._id,
        name: partner.name || 'Delivery Partner',
        phoneE164: partner.phoneE164,
        assignedAt: order.deliveryPartner?.assignedAt || new Date(),
        assignedBy: order.deliveryPartner?.assignedBy || new mongoose.Types.ObjectId(actorId),
        unassignedAt: new Date(),
        unassignedBy: new mongoose.Types.ObjectId(actorId),
        changeReason: `Partner status changed to ${status.toUpperCase()} by City Admin: ${reason}`,
      });
      order.set('deliveryPartner', undefined);
      order.fulfilmentStatus = 'ready_for_pickup';
      order.deliveryStatus = 'UNASSIGNED';
      order.statusHistory.push({
        status: 'ready_for_pickup',
        changedAt: new Date(),
        actorType: 'system',
        note: `Order unassigned and recalled because partner was marked ${status.toUpperCase()} by City Admin (${reason}). Auto-dispatching next partner.`,
      });
      await order.save();
    }
  }

  await AuditLog.create({
    actorId,
    action: `delivery_partner.status_${status}`,
    resourceType: 'user',
    resourceId: String(partner._id),
    metadata: {
      partnerName: partner.name,
      partnerPhone: partner.phoneE164,
      previousStatus,
      newStatus: status,
      reason,
      city,
    },
  });

  sendData(res, {
    partnerId: partner._id,
    status: partner.status,
    availabilityStatus: partner.availabilityStatus,
    adminStatusLock: (partner as any).adminStatusLock,
    message: `Delivery partner status updated to ${status}.`,
  });
};

export const flagCityAdminProduct: RequestHandler = async (req, res) => {
  const city = cityScope(req);
  const { productId } = z.object({ productId: z.string().regex(/^[a-f\d]{24}$/i) }).parse(req.params);
  const { reason } = z.object({ reason: z.string().trim().min(10).max(1000) }).strict().parse(req.body);
  const actorId = authenticatedUserId(req);
  const sellers = await findCitySellers(city);
  const product = await Product.findOne({ _id: productId, sellerId: { $in: sellers.map((seller) => seller._id) } }).select('_id').lean();
  if (!product) throw new AppError(404, 'NOT_FOUND', 'Product not found in your assigned city.');

  const session = await mongoose.startSession();
  let flag;
  try {
    flag = await session.withTransaction(async () => {
      const [created] = await CityAdminProductFlag.create([{ productId, city, reportedBy: actorId, reason }], { session });
      if (!created) throw new AppError(500, 'INTERNAL_ERROR', 'The product flag could not be saved.');
      await AuditLog.create([{
        actorId,
        action: 'product.city_admin_flagged',
        resourceType: 'product',
        resourceId: productId,
        metadata: { city, flagId: created.id },
      }], { session });
      return created;
    });
  } finally {
    await session.endSession();
  }
  if (!flag) throw new AppError(500, 'INTERNAL_ERROR', 'The product flag could not be saved.');
  sendData(res, { id: flag.id, productId, status: flag.status, createdAt: flag.createdAt }, 201);
};

export const createCityAdminServiceZoneChangeRequest: RequestHandler = async (req, res) => {
  const city = cityScope(req);
  const { requestText } = z.object({ requestText: z.string().trim().min(10).max(1000) }).strict().parse(req.body);
  const actorId = authenticatedUserId(req);
  const session = await mongoose.startSession();
  let createdRequest;
  try {
    createdRequest = await session.withTransaction(async () => {
      const [requestRecord] = await ServiceZoneChangeRequest.create([{ city, requestedBy: actorId, requestText }], { session });
      if (!requestRecord) throw new AppError(500, 'INTERNAL_ERROR', 'The service-zone change request could not be created.');
      await AuditLog.create([{
        actorId,
        action: 'service_zone.change_requested',
        resourceType: 'service_zone_change_request',
        resourceId: requestRecord.id,
        metadata: { city },
      }], { session });
      return requestRecord;
    });
  } finally {
    await session.endSession();
  }
  if (!createdRequest) throw new AppError(500, 'INTERNAL_ERROR', 'The service-zone change request could not be saved.');
  sendData(res, { id: createdRequest.id, city, status: createdRequest.status, createdAt: createdRequest.createdAt }, 201);
};

function startOfCityDay(now = new Date()): Date {
  const cityDate = new Date(now.getTime() + 330 * 60_000);
  return new Date(Date.UTC(cityDate.getUTCFullYear(), cityDate.getUTCMonth(), cityDate.getUTCDate()) - 330 * 60_000);
}

export const listCityAdminOrders: RequestHandler = async (req, res) => {
  const city = cityScope(req);
  const query = orderQuerySchema.parse(req.query);
  const { scopeFilter, sellerShopNames } = await buildDistrictOrderScope(city);

  const andClauses: Array<Record<string, unknown>> = [scopeFilter];
  if (query.fulfilmentStatus) andClauses.push({ fulfilmentStatus: query.fulfilmentStatus });
  if (query.deliveryStatus) andClauses.push({ deliveryStatus: query.deliveryStatus });
  if (query.paymentStatus) andClauses.push({ paymentStatus: query.paymentStatus });
  if (query.sellerId) {
    const sId = new mongoose.Types.ObjectId(query.sellerId);
    andClauses.push({ $or: [{ 'items.sellerId': sId }, { 'subOrders.sellerId': sId }, { 'sellerPickup.sellerId': sId }] });
  }
  if (query.deliveryPartnerId) {
    andClauses.push({ 'deliveryPartner.userId': new mongoose.Types.ObjectId(query.deliveryPartnerId) });
  }
  if (query.from || query.to) {
    andClauses.push({
      createdAt: {
        ...(query.from ? { $gte: new Date(query.from) } : {}),
        ...(query.to ? { $lte: new Date(query.to.length === 10 ? `${query.to}T23:59:59.999Z` : query.to) } : {}),
      },
    });
  }
  if (query.unassignedOnly === 'true') {
    andClauses.push({
      fulfilmentMethod: 'delivery',
      fulfilmentStatus: query.fulfilmentStatus ? query.fulfilmentStatus : { $in: activeAssignmentStatuses },
      'deliveryPartner.name': { $exists: false },
    });
  }
  if (query.q) {
    const search = escapeRegExp(query.q);
    const matchingSellerIds = Array.from(sellerShopNames.entries())
      .filter(([, name]) => new RegExp(search, 'i').test(name))
      .map(([id]) => new mongoose.Types.ObjectId(id));
    andClauses.push({
      $or: [
        { orderReference: { $regex: search, $options: 'i' } },
        { customerName: { $regex: search, $options: 'i' } },
        { customerPhoneE164: { $regex: search, $options: 'i' } },
        { 'subOrders.sellerName': { $regex: search, $options: 'i' } },
        { 'deliveryPartner.name': { $regex: search, $options: 'i' } },
        ...(matchingSellerIds.length > 0 ? [{ 'items.sellerId': { $in: matchingSellerIds } }] : []),
      ],
    });
  }

  const filter: Record<string, unknown> = andClauses.length === 1 ? andClauses[0]! : { $and: andClauses };

  const [orders, total, citySellers] = await Promise.all([
    Order.find(filter)
      .sort({ createdAt: -1 })
      .skip((query.page - 1) * query.limit)
      .limit(query.limit)
      .select('orderReference customerName customerPhoneE164 items subtotalPaise deliveryFeePaise totalPaise paymentMethod paymentStatus fulfilmentMethod fulfilmentStatus deliveryPartner address sellerPickup subOrders pickupStops preDispatchInspection returnRequest statusHistory deliveryStatus deliveryExceptions adminResolution doorstepPayment createdAt')
      .lean(),
    Order.countDocuments(filter),
    findCitySellers(city),
  ]);
  const sellerNames = new Map<string, string>(sellerShopNames);
  for (const seller of citySellers) {
    const sid = String(seller._id);
    if (!sellerNames.has(sid)) sellerNames.set(sid, seller.name || seller.phoneE164 || 'Seller');
  }

  const productIds = Array.from(
    new Set(
      orders.flatMap((o) =>
        (o.items || [])
          .filter((it: any) => !it.imageUrl && it.productId)
          .map((it: any) => String(it.productId)),
      ),
    ),
  );
  const products = productIds.length
    ? await Product.find({ _id: { $in: productIds } }).select('_id imageUrls').lean()
    : [];
  const productImageMap = new Map(products.map((p) => [String(p._id), p.imageUrls?.[0] || '']));

  const enriched = await Promise.all(orders.map(async (order) => {
    const sellerPickup = await resolveOrderSellerPickup(order);
    return {
      ...order,
      sellerPickup,
      items: (order.items || []).map((item: any) => ({
        ...item,
        imageUrl: item.imageUrl || (item.productId ? productImageMap.get(String(item.productId)) : undefined) || undefined,
        sellerName: item.sellerId ? sellerNames.get(item.sellerId.toString()) || sellerPickup.sellerName || 'Seller' : sellerPickup.sellerName,
      })),
    };
  }));
  sendPage(res, enriched, query.page, query.limit, total);
};

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export const listCityAdminRemittanceSummary: RequestHandler = async (req, res) => {
  const adminId = authenticatedUserId(req);
  const city = req.user?.assignedCity?.trim() || 'Damoh';
  const partners = await User.find({
    role: 'delivery_partner',
    status: 'active',
    $or: [{ assignedCity: new RegExp(`^${escapeRegExp(city)}$`, 'i') }, { assignedCity: 'Damoh' }],
  }).select('_id name phoneE164 isOnline availabilityStatus remittancePin').lean();

  const partnerIds = partners.map((p) => p._id);
  const unremittedOrders = await Order.find({
    'deliveryPartner.userId': { $in: partnerIds },
    fulfilmentStatus: { $in: ['delivered', 'completed'] },
    $or: [
      { paymentMethod: 'cash' },
      { 'doorstepPayment.mode': 'cash' },
    ],
    'doorstepPayment.remittedToCityAdmin': { $ne: true },
  }).select('_id orderReference totalPaise customerName deliveryPartner.userId doorstepPayment updatedAt').lean();

  const ordersByPartner = new Map<string, typeof unremittedOrders>();
  for (const o of unremittedOrders) {
    const pId = String(o.deliveryPartner?.userId);
    if (!ordersByPartner.has(pId)) ordersByPartner.set(pId, []);
    ordersByPartner.get(pId)!.push(o);
  }

  const summaries = partners.map((p) => {
    const pOrders = ordersByPartner.get(String(p._id)) || [];
    const unremittedCashPaise = pOrders.reduce((acc, curr) => acc + (curr.totalPaise || 0), 0);
    return {
      partnerId: String(p._id),
      name: p.name || 'Delivery Partner',
      phoneE164: p.phoneE164,
      isOnline: p.isOnline ?? true,
      availabilityStatus: p.availabilityStatus ?? 'available',
      unremittedCashPaise,
      unremittedCashRupees: (unremittedCashPaise / 100).toFixed(2),
      orderCount: pOrders.length,
      orders: pOrders.map((o) => ({
        orderId: String(o._id),
        orderReference: o.orderReference,
        customerName: o.customerName,
        totalPaise: o.totalPaise,
        totalRupees: ((o.totalPaise || 0) / 100).toFixed(2),
      })),
      exceedsThreshold: unremittedCashPaise > 200000,
    };
  });

  const totalOutstandingPaise = summaries.reduce((acc, s) => acc + s.unremittedCashPaise, 0);
  const recentVouchers = await CashRemittance.find({ city: new RegExp(`^${escapeRegExp(city)}$`, 'i') })
    .sort({ createdAt: -1 })
    .limit(10)
    .lean();

  sendData(res, {
    city,
    totalOutstandingPaise,
    totalOutstandingRupees: (totalOutstandingPaise / 100).toFixed(2),
    thresholdLimitRupees: '2000.00',
    partners: summaries,
    recentVouchers: recentVouchers.map((v) => ({
      _id: String(v._id),
      receiptNumber: v.receiptNumber,
      riderName: v.riderName,
      riderPhone: v.riderPhone,
      amountRupees: (v.amountPaise / 100).toFixed(2),
      orderCount: v.orderReferences?.length || 0,
      orderReferences: v.orderReferences,
      handshakePinUsed: v.handshakePinUsed,
      settledByAdminName: v.settledByAdminName,
      settledAt: v.settledAt,
    })),
  });
};

const settleRemittanceSchema = z.object({
  partnerId: z.string().regex(/^[a-f\d]{24}$/i),
  amountPaise: z.number().int().min(0),
  handshakePin: z.string().trim().length(4),
  notes: z.string().trim().max(500).optional(),
}).strict();

export const settleCityAdminCashRemittance: RequestHandler = async (req, res) => {
  const adminId = authenticatedUserId(req);
  const city = req.user?.assignedCity?.trim() || 'Damoh';
  const adminUser = await User.findById(adminId).select('name phoneE164').lean();
  const input = settleRemittanceSchema.parse(req.body);

  const partner = await User.findOne({
    _id: input.partnerId,
    role: 'delivery_partner',
  });
  if (!partner) throw new AppError(404, 'NOT_FOUND', 'Delivery partner not found.');

  // Validate Handshake PIN against active 60s window or 30s grace window
  const enteredPin = input.handshakePin.trim();
  const now = new Date();
  const pinExpiresAt = (partner as any).remittancePinExpiresAt ? new Date((partner as any).remittancePinExpiresAt) : null;
  const prevPinExpiresAt = (partner as any).previousPinExpiresAt ? new Date((partner as any).previousPinExpiresAt) : null;

  let isValid = false;
  if (partner.remittancePin && partner.remittancePin === enteredPin) {
    if (!pinExpiresAt || pinExpiresAt.getTime() > now.getTime()) {
      isValid = true;
    }
  }

  if (!isValid && (partner as any).previousRemittancePin && (partner as any).previousRemittancePin === enteredPin) {
    if (prevPinExpiresAt && prevPinExpiresAt.getTime() > now.getTime()) {
      isValid = true;
    }
  }

  if (!isValid) {
    if (partner.remittancePin === enteredPin && pinExpiresAt && pinExpiresAt.getTime() <= now.getTime()) {
      throw new AppError(400, 'EXPIRED_HANDSHAKE_PIN', 'The Handshake PIN has expired. For security, PINs auto-refresh every 60 seconds. Please ask the partner for the new PIN on their screen.');
    }
    throw new AppError(400, 'INVALID_HANDSHAKE_PIN', 'Invalid 4-digit Handshake PIN. Please ask the delivery partner for the live PIN displayed on their active phone screen.');
  }

  const unremittedOrders = await Order.find({
    'deliveryPartner.userId': partner._id,
    fulfilmentStatus: { $in: ['delivered', 'completed'] },
    $or: [
      { paymentMethod: 'cash' },
      { 'doorstepPayment.mode': 'cash' },
    ],
    'doorstepPayment.remittedToCityAdmin': { $ne: true },
  });

  if (!unremittedOrders.length) {
    throw new AppError(400, 'NO_UNREMITTED_CASH', 'No outstanding cash on delivery orders found for this partner.');
  }

  const totalCalculatedPaise = unremittedOrders.reduce((sum, o) => sum + (o.totalPaise || 0), 0);
  const receiptNumber = `REM-${city.toUpperCase().slice(0, 3)}-${Date.now().toString().slice(-6)}`;

  const orderIds = unremittedOrders.map((o) => o._id);
  const orderReferences = unremittedOrders.map((o) => o.orderReference);

  await Order.updateMany(
    { _id: { $in: orderIds } },
    {
      $set: {
        'doorstepPayment.remittedToCityAdmin': true,
        'doorstepPayment.remittedAt': now,
        'doorstepPayment.remittedReceiptNumber': receiptNumber,
        'doorstepPayment.receivedByAdminId': adminId,
      },
    },
  );

  // Invalidate and rotate partner's PIN immediately for next session
  partner.remittancePin = randomInt(1000, 10000).toString();
  (partner as any).remittancePinExpiresAt = new Date(now.getTime() + 60_000);
  (partner as any).previousRemittancePin = undefined;
  (partner as any).previousPinExpiresAt = undefined;
  await partner.save();

  const voucher = await CashRemittance.create({
    receiptNumber,
    riderId: partner._id,
    riderName: partner.name || 'Delivery Partner',
    riderPhone: partner.phoneE164,
    city,
    amountPaise: totalCalculatedPaise,
    orderIds,
    orderReferences,
    settledByAdminId: adminId,
    settledByAdminName: adminUser?.name || 'City Admin',
    handshakePinUsed: input.handshakePin,
    method: 'physical_hub_cash',
    notes: input.notes || 'In-person physical cash drop verified at City Admin desk',
    settledAt: now,
  });

  await AuditLog.create([{
    actorType: 'user',
    actorId: adminId,
    action: 'CASH_REMITTANCE_SETTLED',
    resourceType: 'cash_remittance',
    resourceId: String(voucher._id),
    metadata: {
      receiptNumber,
      partnerId: String(partner._id),
      partnerName: partner.name,
      amountRupees: (totalCalculatedPaise / 100).toFixed(2),
      orderCount: orderIds.length,
    },
  }]);

  sendData(res, {
    success: true,
    receiptNumber,
    settledAmountPaise: totalCalculatedPaise,
    settledAmountRupees: (totalCalculatedPaise / 100).toFixed(2),
    settledOrdersCount: orderIds.length,
    voucherId: String(voucher._id),
    settledAt: now,
  });
};

const dailyClosingSubmitSchema = z.object({
  notes: z.string().trim().max(2000).optional(),
}).strict();

async function buildDistrictDailySnapshot(city: string) {
  const scope = { 'address.city': cityFilter(city) };
  const today = startOfCityDay();
  const tomorrow = new Date(today.getTime() + 24 * 60 * 60 * 1000);
  const dateFilter = { createdAt: { $gte: today, $lt: tomorrow } };

  const [
    totalOrders,
    deliveredOrders,
    pendingOrders,
    cancelledOrders,
    failedDeliveries,
    returnRequests,
    codOrders,
    remittancesToday,
    openTickets,
  ] = await Promise.all([
    Order.countDocuments({ ...scope, ...dateFilter }),
    Order.countDocuments({ ...scope, ...dateFilter, fulfilmentStatus: { $in: ['delivered', 'completed'] } }),
    Order.countDocuments({ ...scope, fulfilmentStatus: { $in: [...activeAssignmentStatuses] } }),
    Order.countDocuments({ ...scope, ...dateFilter, fulfilmentStatus: 'cancelled' }),
    Order.countDocuments({ ...scope, fulfilmentStatus: 'delivery_failed' }),
    Order.countDocuments({ ...scope, fulfilmentStatus: { $in: ['return_requested', 'return_accepted', 'return_partner_assigned', 'return_picked_up', 'return_delivered_to_seller'] } }),
    Order.find({ ...scope, ...dateFilter, $or: [{ paymentMethod: 'cash' }, { 'doorstepPayment.mode': 'cash' }], fulfilmentStatus: { $in: ['delivered', 'completed'] } }).select('totalPaise').lean(),
    CashRemittance.find({ city: cityFilter(city), settledAt: { $gte: today, $lt: tomorrow } }).select('amountPaise').lean(),
    SupportTicket.countDocuments({ city: cityFilter(city), status: { $in: ['open', 'under_review'] } }),
  ]);

  const codCollectedPaise = codOrders.reduce((acc, o) => acc + (o.totalPaise || 0), 0);
  const hubRemittedPaise = remittancesToday.reduce((acc, r) => acc + (r.amountPaise || 0), 0);
  const istNow = new Date(Date.now() + 5.5 * 60 * 60 * 1000);
  const reportDate = istNow.toISOString().slice(0, 10);

  return {
    reportDate,
    summary: {
      totalOrders,
      deliveredOrders,
      pendingOrders,
      cancelledOrders,
      failedDeliveries,
      returnRequests,
      codCollectedPaise,
      hubRemittedPaise,
      openTickets,
    },
  };
}

export const getCityAdminDailyClosing: RequestHandler = async (req, res) => {
  const city = cityScope(req);
  const [live, history] = await Promise.all([
    buildDistrictDailySnapshot(city),
    DailyClosingReport.find({ city: cityFilter(city) }).sort({ submittedAt: -1 }).limit(30).lean(),
  ]);
  sendData(res, { city, ...live, history });
};

export const submitCityAdminDailyClosing: RequestHandler = async (req, res) => {
  const city = cityScope(req);
  const adminId = authenticatedUserId(req);
  const input = dailyClosingSubmitSchema.parse(req.body ?? {});
  const adminUser = await User.findById(adminId).select('name').lean();
  const live = await buildDistrictDailySnapshot(city);

  const report = await DailyClosingReport.create({
    city,
    reportDate: live.reportDate,
    submittedBy: adminId,
    submittedByName: adminUser?.name || 'City Admin',
    summary: live.summary,
    notes: input.notes || '',
    submittedAt: new Date(),
  });

  await AuditLog.create([{
    actorType: 'user',
    actorId: adminId,
    action: 'DAILY_CLOSING_REPORT_SUBMITTED',
    resourceType: 'daily_closing_report',
    resourceId: String(report._id),
    metadata: { city, reportDate: live.reportDate, totalOrders: live.summary.totalOrders },
  }]);

  sendData(res, report, 201);
};

export const listCityAdminAuditLogs: RequestHandler = async (req, res) => {
  const city = cityScope(req);
  const cityAdmins = await User.find({ role: 'city_admin', assignedCity: cityFilter(city) }).select('_id name').lean();
  const adminMap = new Map(cityAdmins.map((u) => [String(u._id), u.name || 'City Admin']));
  const adminIds = cityAdmins.map((u) => u._id);

  const logs = await AuditLog.find({ actorId: { $in: adminIds } })
    .sort({ createdAt: -1 })
    .limit(60)
    .lean();

  sendData(
    res,
    logs.map((entry) => ({
      _id: String(entry._id),
      action: entry.action,
      resourceType: entry.resourceType,
      resourceId: entry.resourceId,
      actorName: entry.actorId ? (adminMap.get(String(entry.actorId)) ?? 'City Admin') : 'System',
      metadata: entry.metadata ?? {},
      createdAt: entry.createdAt,
    })),
  );
};

// Private City Admin Performance & Remuneration (₹100/day + joining-date monthly cycle + 1-5★ incentive)
export const getCityAdminRemuneration: RequestHandler = async (req, res) => {
  const city = cityScope(req);
  const adminId = authenticatedUserId(req);
  const admin = await User.findById(adminId).select('name phoneE164 assignedCity createdAt status').lean();
  if (!admin) throw new AppError(404, 'NOT_FOUND', 'City Admin profile not found.');

  const joiningDate = admin.createdAt ? new Date(admin.createdAt) : new Date();
  const now = new Date();
  const joinDay = joiningDate.getUTCDate();

  // Compute current monthly cycle anchored to joining-date anniversary
  let cycleStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), Math.min(joinDay, 28)));
  if (cycleStart > now) {
    cycleStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, Math.min(joinDay, 28)));
  }
  const cycleEnd = new Date(Date.UTC(cycleStart.getUTCFullYear(), cycleStart.getUTCMonth() + 1, cycleStart.getUTCDate()));
  const elapsedDays = Math.max(1, Math.min(31, Math.floor((now.getTime() - cycleStart.getTime()) / (24 * 60 * 60 * 1000)) + 1));

  const dailyRateRupees = 100;
  const fixedMonthlyRupees = elapsedDays * dailyRateRupees;

  const [dailyReportsCount, auditActionsCount, payouts] = await Promise.all([
    DailyClosingReport.countDocuments({ submittedBy: adminId, submittedAt: { $gte: cycleStart, $lte: now } }),
    AuditLog.countDocuments({ actorId: adminId, createdAt: { $gte: cycleStart, $lte: now } }),
    PayoutRecord.find({ beneficiaryId: adminId, beneficiaryType: 'city_admin' }).sort({ createdAt: -1 }).limit(24).lean(),
  ]);

  // Incentive percentage lookup (PRD confirmed: 1-2★ = 0%, 3★ = 2%, 4★ = 4%, 5★ = 5%)
  const incentivePctForRating = (stars: number | null): number => {
    if (!stars || stars <= 2) return 0;
    if (stars === 3) return 2;
    if (stars === 4) return 4;
    return 5;
  };

  // Current cycle rating remains pending until finalized & locked by Super Admin
  const ratingStars: number | null = null;
  const incentivePercent = incentivePctForRating(ratingStars);
  const incentiveRupees = Number(((fixedMonthlyRupees * incentivePercent) / 100).toFixed(2));
  const totalApprovedRupees = Number((fixedMonthlyRupees + incentiveRupees).toFixed(2));

  sendData(res, {
    city,
    adminName: admin.name || 'City Admin',
    joiningDate,
    cycleStart,
    cycleEnd,
    dailyRateRupees,
    eligibleDays: elapsedDays,
    fixedMonthlyRupees,
    ratingStars,
    ratingLocked: false,
    incentivePercent,
    incentiveRupees,
    totalApprovedRupees,
    paymentStatus: 'pending',
    performance: {
      dailyReportsSubmitted: dailyReportsCount,
      operationalActionsLogged: auditActionsCount,
    },
    payoutHistory: payouts.map((p) => ({
      _id: String(p._id),
      amountPaise: p.netPaidPaise,
      paymentMethod: p.paymentMethod,
      transactionReference: p.utrReference || 'Pending',
      status: p.status,
      paidAt: p.disbursedAt || p.createdAt,
    })),
  });
};

// Priority-based District Notification Centre
export const listCityAdminNotifications: RequestHandler = async (req, res) => {
  const city = cityScope(req);
  const scope = { 'address.city': cityFilter(city) };

  const [
    failedDeliveries,
    unassignedReady,
    pendingReturns,
    pendingPartnerApps,
    pendingSellerApps,
    pendingProducts,
    openTickets,
  ] = await Promise.all([
    Order.find({ ...scope, fulfilmentStatus: 'delivery_failed' }).select('_id orderReference customerName updatedAt').sort({ updatedAt: -1 }).limit(10).lean(),
    Order.find({ ...scope, fulfilmentMethod: 'delivery', fulfilmentStatus: 'ready_for_pickup', 'deliveryPartner.name': { $exists: false } }).select('_id orderReference customerName createdAt').sort({ createdAt: -1 }).limit(10).lean(),
    Order.find({ ...scope, fulfilmentStatus: { $in: ['return_requested', 'return_delivered_to_seller'] } }).select('_id orderReference fulfilmentStatus updatedAt').sort({ updatedAt: -1 }).limit(10).lean(),
    DeliveryPartnerApplication.find({ city: cityFilter(city), status: { $in: ['pending', 'needs_info'] } }).select('_id name phoneE164 createdAt').sort({ createdAt: -1 }).limit(10).lean(),
    SellerApplication.find({ city: cityFilter(city), status: 'pending' }).select('_id shgName representative createdAt').sort({ createdAt: -1 }).limit(10).lean(),
    Product.find({ approvalStatus: 'pending' }).select('_id name createdAt').sort({ createdAt: -1 }).limit(10).lean(),
    SupportTicket.find({ city: cityFilter(city), status: { $in: ['open', 'under_review'] } }).select('_id ticketReference subject priority createdAt').sort({ createdAt: -1 }).limit(10).lean(),
  ]);

  const items: Array<{
    id: string;
    priority: 'critical' | 'high' | 'medium';
    category: string;
    title: string;
    detail: string;
    link: string;
    createdAt: Date;
  }> = [];

  for (const o of failedDeliveries) {
    items.push({
      id: `failed-${o._id}`,
      priority: 'critical',
      category: 'Delivery Failure',
      title: `Delivery failed for #${o.orderReference}`,
      detail: `Customer: ${o.customerName} — requires City Admin resolution or RTO tracking.`,
      link: `/city-admin/orders/${o._id}`,
      createdAt: o.updatedAt ?? new Date(),
    });
  }
  for (const o of unassignedReady) {
    items.push({
      id: `unassigned-${o._id}`,
      priority: 'high',
      category: 'Assignment Needed',
      title: `Order #${o.orderReference} ready for pickup`,
      detail: `Awaiting Delivery Partner assignment for ${o.customerName}.`,
      link: `/city-admin/orders/${o._id}`,
      createdAt: o.createdAt ?? new Date(),
    });
  }
  for (const o of pendingReturns) {
    items.push({
      id: `return-${o._id}`,
      priority: 'high',
      category: 'Return & Refund',
      title: `Return review needed on #${o.orderReference}`,
      detail: `Status: ${o.fulfilmentStatus.replaceAll('_', ' ')} — review fault & verification.`,
      link: `/city-admin/orders/${o._id}`,
      createdAt: o.updatedAt ?? new Date(),
    });
  }
  for (const t of openTickets) {
    items.push({
      id: `ticket-${t._id}`,
      priority: t.priority === 'critical' || t.priority === 'high' ? 'high' : 'medium',
      category: 'Support / Escalation',
      title: `Ticket ${t.ticketReference}: ${t.subject}`,
      detail: `Priority: ${t.priority.toUpperCase()}`,
      link: '/city-admin',
      createdAt: t.createdAt ?? new Date(),
    });
  }
  for (const app of pendingPartnerApps) {
    items.push({
      id: `dp-app-${app._id}`,
      priority: 'medium',
      category: 'Delivery Partner',
      title: `Partner verification pending: ${app.name}`,
      detail: `Mobile: ${app.phoneE164} — review documents & hub induction.`,
      link: '/city-admin/delivery-partners',
      createdAt: app.createdAt ?? new Date(),
    });
  }
  for (const app of pendingSellerApps) {
    items.push({
      id: `seller-app-${app._id}`,
      priority: 'medium',
      category: 'Seller Approval',
      title: `Seller application pending: ${app.shgName || app.representative}`,
      detail: `Representative: ${app.representative}`,
      link: '/city-admin/sellers',
      createdAt: app.createdAt ?? new Date(),
    });
  }
  for (const p of pendingProducts) {
    items.push({
      id: `product-${p._id}`,
      priority: 'medium',
      category: 'Product Approval',
      title: `Product awaiting approval: ${p.name}`,
      detail: 'Inspect photos, price, and stock before publishing.',
      link: '/city-admin/products',
      createdAt: p.createdAt ?? new Date(),
    });
  }

  sendData(res, { city, totalUnread: items.length, items });
};
