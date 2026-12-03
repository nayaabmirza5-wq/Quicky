import { randomInt } from 'node:crypto';
import type { RequestHandler } from 'express';
import { z } from 'zod';
import { AppError } from '../../utils/AppError.js';
import { authenticatedUserId } from '../../utils/authenticatedUser.js';
import { sendData } from '../../utils/apiResponse.js';
import { AuditLog } from '../audit/auditLog.model.js';
import { User } from '../auth/user.model.js';
import { CashRemittance } from '../orders/cashRemittance.model.js';
import { CityAdminCashCollection, CityAdminDailySettlement } from './cashSettlement.model.js';

function cityScope(req: Parameters<RequestHandler>[0]): string {
  const city = req.user?.assignedCity?.trim();
  if (!city) throw new AppError(403, 'CITY_SCOPE_REQUIRED', 'This City Admin account has no assigned District.');
  return city;
}

function cityFilter(city: string): RegExp {
  return new RegExp(`^${city.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i');
}

function getIstDateString(date = new Date()): string {
  const ist = new Date(date.getTime() + 5.5 * 60 * 60 * 1000);
  return ist.toISOString().slice(0, 10);
}

function getIstDayBounds(dateStr: string): { start: Date; end: Date } {
  const start = new Date(`${dateStr}T00:00:00.000+05:30`);
  const end = new Date(start.getTime() + 24 * 60 * 60 * 1000);
  return { start, end };
}

function getQuickyMainBankDetails() {
  const rawAcc = (process.env.QUICKY_MAIN_BANK_ACCOUNT || '').trim();
  const maskedAcc = rawAcc.length >= 4 ? `•••• •••• ${rawAcc.slice(-4)}` : 'Configured by Super Admin';
  return {
    accountHolderName: (process.env.QUICKY_MAIN_BANK_HOLDER || 'Quicky Marketplace Official Account').trim(),
    bankName: (process.env.QUICKY_MAIN_BANK_NAME || 'State Bank of India').trim(),
    accountNumberMasked: maskedAcc,
    ifscCode: (process.env.QUICKY_MAIN_BANK_IFSC || 'SBIN0000364').trim(),
    instructions:
      (process.env.QUICKY_MAIN_BANK_INSTRUCTIONS ||
        'Transfer the full verified Quicky cash balance via NEFT / IMPS / RTGS / UPI and upload the bank transaction receipt with UTR reference.').trim(),
    isConfigured: Boolean(rawAcc),
  };
}

function computeSettlementStatus(doc: {
  totalCashHeldPaise: number;
  deposit?: { status?: string; amountPaise?: number };
  transfer?: { status?: string; amountPaise?: number };
  discrepancyPaise?: number;
}): string {
  const held = doc.totalCashHeldPaise || 0;
  const depStatus = doc.deposit?.status || 'pending_deposit';
  const trStatus = doc.transfer?.status || 'transfer_pending';
  const depAmt = doc.deposit?.amountPaise || 0;
  const trAmt = doc.transfer?.amountPaise || 0;

  if ((doc.discrepancyPaise ?? 0) !== 0 && trStatus !== 'verified') {
    return 'discrepancy_detected';
  }
  if (depStatus === 'verified' && trStatus === 'verified') {
    return trAmt >= held ? 'completed' : 'partially_settled';
  }
  if (trStatus === 'transfer_submitted' || trStatus === 'under_verification') {
    return 'under_super_admin_verification';
  }
  if (depStatus === 'verified' && trStatus === 'transfer_pending') {
    return 'awaiting_quicky_transfer';
  }
  if (depStatus === 'deposit_submitted' || depStatus === 'under_verification') {
    return 'deposit_submitted';
  }
  if (held > 0) return 'awaiting_bank_deposit';
  return 'not_started';
}

async function computeDistrictCashSummary(city: string, dateStr: string) {
  const { start, end } = getIstDayBounds(dateStr);
  const cFilter = cityFilter(city);

  const [
    hubCashToday,
    manualCashToday,
    hubCashAllBefore,
    manualCashAllBefore,
    priorSettlements,
    todaySettlement,
  ] = await Promise.all([
    CashRemittance.find({ city: cFilter, method: 'physical_hub_cash', settledAt: { $gte: start, $lt: end } })
      .sort({ settledAt: -1 })
      .lean(),
    CityAdminCashCollection.find({ city: cFilter, collectedAt: { $gte: start, $lt: end } })
      .sort({ collectedAt: -1 })
      .lean(),
    CashRemittance.find({ city: cFilter, method: 'physical_hub_cash', settledAt: { $lt: start } })
      .select('amountPaise')
      .lean(),
    CityAdminCashCollection.find({ city: cFilter, collectedAt: { $lt: start } })
      .select('amountPaise')
      .lean(),
    CityAdminDailySettlement.find({ city: cFilter, settlementDate: { $lt: dateStr } })
      .sort({ settlementDate: -1 })
      .limit(30)
      .lean(),
    CityAdminDailySettlement.findOne({ city: cFilter, settlementDate: dateStr }).lean(),
  ]);

  const cashReceivedTodayPaise =
    hubCashToday.reduce((sum, r) => sum + (r.amountPaise || 0), 0) +
    manualCashToday.reduce((sum, c) => sum + (c.amountPaise || 0), 0);

  const totalPriorCashPaise =
    hubCashAllBefore.reduce((sum, r) => sum + (r.amountPaise || 0), 0) +
    manualCashAllBefore.reduce((sum, c) => sum + (c.amountPaise || 0), 0);

  const totalPriorVerifiedDepositsPaise = priorSettlements.reduce(
    (sum, s) => sum + (s.deposit?.status === 'verified' ? (s.deposit.amountPaise || 0) : 0),
    0,
  );

  const openingBalancePaise = Math.max(0, totalPriorCashPaise - totalPriorVerifiedDepositsPaise);
  const totalCashHeldPaise = openingBalancePaise + cashReceivedTodayPaise;

  const verifiedDepositPaise = todaySettlement?.deposit?.status === 'verified' ? (todaySettlement.deposit.amountPaise || 0) : 0;
  const verifiedTransferPaise = todaySettlement?.transfer?.status === 'verified' ? (todaySettlement.transfer.amountPaise || 0) : 0;

  const remainingCashInHandPaise = Math.max(0, totalCashHeldPaise - verifiedDepositPaise);
  const outstandingQuickyPaise = Math.max(0, verifiedDepositPaise - verifiedTransferPaise);
  const unreconciledPaise = Math.max(0, totalCashHeldPaise - verifiedTransferPaise);

  // Unified non-duplicated collection register for today
  const register = [
    ...hubCashToday.map((r) => ({
      id: String(r._id),
      ref: r.receiptNumber,
      collectedAt: r.settledAt,
      amountPaise: r.amountPaise,
      source: 'Hub Cash Remittance (Rider)',
      relatedOrderRef: r.orderReferences?.slice(0, 3).join(', ') || `${r.orderIds?.length || 0} orders`,
      relatedPartyName: `${r.riderName} (${r.riderPhone})`,
      notes: r.notes || '',
      recordedByName: r.settledByAdminName,
    })),
    ...manualCashToday.map((c) => ({
      id: String(c._id),
      ref: c.collectionRef,
      collectedAt: c.collectedAt,
      amountPaise: c.amountPaise,
      source: c.source.replaceAll('_', ' '),
      relatedOrderRef: c.relatedOrderRef || '—',
      relatedPartyName: c.relatedPartyName || '—',
      notes: c.notes || '',
      recordedByName: c.recordedByName,
    })),
  ].sort((a, b) => new Date(b.collectedAt).getTime() - new Date(a.collectedAt).getTime());

  return {
    dateStr,
    openingBalancePaise,
    cashReceivedTodayPaise,
    totalCashHeldPaise,
    verifiedDepositPaise,
    verifiedTransferPaise,
    remainingCashInHandPaise,
    outstandingQuickyPaise,
    unreconciledPaise,
    todaySettlement,
    priorSettlements,
    register,
  };
}

export const getCityAdminCashSettlement: RequestHandler = async (req, res) => {
  const city = cityScope(req);
  const dateStr = typeof req.query.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.date)
    ? req.query.date
    : getIstDateString();
  const state = await computeDistrictCashSummary(city, dateStr);
  const currentStatus = state.todaySettlement
    ? state.todaySettlement.settlementStatus
    : state.totalCashHeldPaise > 0
      ? 'awaiting_bank_deposit'
      : 'not_started';

  sendData(res, {
    city,
    settlementDate: dateStr,
    settlementStatus: currentStatus,
    balances: {
      openingBalancePaise: state.openingBalancePaise,
      cashReceivedTodayPaise: state.cashReceivedTodayPaise,
      totalCashHeldPaise: state.totalCashHeldPaise,
      verifiedDepositPaise: state.verifiedDepositPaise,
      verifiedTransferPaise: state.verifiedTransferPaise,
      remainingCashInHandPaise: state.remainingCashInHandPaise,
      outstandingQuickyPaise: state.outstandingQuickyPaise,
      unreconciledPaise: state.unreconciledPaise,
    },
    quickyMainAccount: getQuickyMainBankDetails(),
    todaySettlement: state.todaySettlement,
    register: state.register,
    history: state.priorSettlements,
  });
};

const addCollectionSchema = z.object({
  amountRupees: z.coerce.number().positive('Amount must be greater than ₹0.'),
  source: z.enum(['hub_cash_other', 'seller_cash', 'customer_hub_payment', 'other_authorized']).default('other_authorized'),
  relatedOrderRef: z.string().trim().max(80).optional(),
  relatedPartyName: z.string().trim().max(120).optional(),
  notes: z.string().trim().max(600).optional(),
}).strict();

export const recordCityAdminCashCollection: RequestHandler = async (req, res) => {
  const city = cityScope(req);
  const adminId = authenticatedUserId(req);
  const input = addCollectionSchema.parse(req.body);
  const admin = await User.findById(adminId).select('name').lean();
  const adminName = admin?.name || 'City Admin';
  const amountPaise = Math.round(input.amountRupees * 100);
  const dateCompact = getIstDateString().replaceAll('-', '');
  const collectionRef = `COL-${city.slice(0, 3).toUpperCase()}-${dateCompact}-${randomInt(1000, 9999)}`;

  const entry = await CityAdminCashCollection.create({
    collectionRef,
    city,
    amountPaise,
    source: input.source,
    ...(input.relatedOrderRef ? { relatedOrderRef: input.relatedOrderRef } : {}),
    ...(input.relatedPartyName ? { relatedPartyName: input.relatedPartyName } : {}),
    ...(input.notes ? { notes: input.notes } : {}),
    recordedBy: adminId as any,
    recordedByName: adminName,
    collectedAt: new Date(),
  });

  await AuditLog.create([{
    actorType: 'user',
    actorId: adminId,
    action: 'CITY_ADMIN_CASH_COLLECTION_RECORDED',
    resourceType: 'city_admin_cash_collection',
    resourceId: String(entry._id),
    metadata: { city, collectionRef, amountRupees: input.amountRupees.toFixed(2), source: input.source },
  }]);

  sendData(res, entry, 201);
};

const bankDepositSchema = z.object({
  depositDate: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/, 'Enter deposit date (YYYY-MM-DD).'),
  amountRupees: z.coerce.number().positive('Deposit amount must be greater than ₹0.'),
  bankAccountUsed: z.string().trim().min(2, 'Specify designated bank account used.').max(120),
  method: z.string().trim().min(2, 'Specify bank deposit method.').max(60),
  referenceNumber: z.string().trim().max(100).optional(),
  proofUrl: z.string().trim().min(1, 'Upload bank deposit receipt or slip.'),
  remarks: z.string().trim().max(1000).optional(),
  confirmedMatchesCash: z.literal(true, { message: 'Confirm that entered amount matches actual cash deposited.' }),
  discrepancyExplanation: z.string().trim().max(1000).optional(),
}).strict();

export const submitCityAdminBankDeposit: RequestHandler = async (req, res) => {
  const city = cityScope(req);
  const adminId = authenticatedUserId(req);
  const input = bankDepositSchema.parse(req.body);
  const admin = await User.findById(adminId).select('name').lean();
  const adminName = admin?.name || 'City Admin';
  const dateStr = input.depositDate;
  const state = await computeDistrictCashSummary(city, dateStr);

  const amountPaise = Math.round(input.amountRupees * 100);
  const discrepancyPaise = amountPaise - state.totalCashHeldPaise;
  if (discrepancyPaise !== 0 && !input.discrepancyExplanation?.trim()) {
    throw new AppError(
      400,
      'DISCREPANCY_EXPLANATION_REQUIRED',
      `Deposit amount (₹${(amountPaise / 100).toFixed(2)}) differs from recorded cash held (₹${(state.totalCashHeldPaise / 100).toFixed(2)}). An explanation is mandatory.`,
    );
  }

  let doc = await CityAdminDailySettlement.findOne({ city: cityFilter(city), settlementDate: dateStr });
  if (doc?.deposit?.status === 'verified') {
    throw new AppError(409, 'DEPOSIT_ALREADY_VERIFIED', 'This bank deposit is already verified by Super Admin and cannot be modified.');
  }

  const prevStatus = doc?.settlementStatus || 'not_started';
  if (!doc) {
    doc = new CityAdminDailySettlement({
      city,
      settlementDate: dateStr,
      cityAdminId: adminId,
      cityAdminName: adminName,
    });
  }

  doc.openingBalancePaise = state.openingBalancePaise;
  doc.cashCollectedPaise = state.cashReceivedTodayPaise;
  doc.totalCashHeldPaise = state.totalCashHeldPaise;
  doc.discrepancyPaise = discrepancyPaise;
  if (input.discrepancyExplanation) doc.discrepancyExplanation = input.discrepancyExplanation;

  doc.deposit = {
    depositDate: input.depositDate,
    amountPaise,
    bankAccountUsed: input.bankAccountUsed,
    method: input.method,
    referenceNumber: input.referenceNumber || '',
    proofUrl: input.proofUrl,
    remarks: input.remarks || '',
    confirmedMatchesCash: true,
    submittedAt: new Date(),
    status: 'deposit_submitted',
  } as any;

  doc.settlementStatus = computeSettlementStatus(doc as any) as any;
  doc.auditTrail.push({
    actorId: adminId,
    actorName: adminName,
    actorRole: 'city_admin',
    action: 'BANK_DEPOSIT_SUBMITTED',
    previousStatus: prevStatus,
    newStatus: doc.settlementStatus,
    amountPaise,
    referenceNumber: input.referenceNumber || '',
    note: input.discrepancyExplanation || input.remarks || 'Submitted bank deposit proof for Super Admin verification',
    timestamp: new Date(),
  } as any);

  await doc.save();

  await AuditLog.create([{
    actorType: 'user',
    actorId: adminId,
    action: 'CITY_ADMIN_BANK_DEPOSIT_SUBMITTED',
    resourceType: 'city_admin_daily_settlement',
    resourceId: String(doc._id),
    metadata: { city, settlementDate: dateStr, amountRupees: input.amountRupees.toFixed(2), discrepancyPaise },
  }]);

  sendData(res, doc, 201);
};

const quickyTransferSchema = z.object({
  transferDate: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/, 'Enter transfer date (YYYY-MM-DD).'),
  settlementDate: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  amountRupees: z.coerce.number().positive('Transfer amount must be greater than ₹0.'),
  method: z.string().trim().min(2, 'Specify transfer method (NEFT / IMPS / RTGS / UPI).').max(60),
  utrNumber: z.string().trim().min(6, 'Enter valid UTR / bank transaction reference number.').max(100),
  proofUrl: z.string().trim().min(1, 'Upload bank transfer proof or receipt.'),
  remarks: z.string().trim().max(1000).optional(),
}).strict();

export const submitCityAdminQuickyTransfer: RequestHandler = async (req, res) => {
  const city = cityScope(req);
  const adminId = authenticatedUserId(req);
  const input = quickyTransferSchema.parse(req.body);
  const admin = await User.findById(adminId).select('name').lean();
  const adminName = admin?.name || 'City Admin';
  const dateStr = input.settlementDate || input.transferDate;

  const doc = await CityAdminDailySettlement.findOne({ city: cityFilter(city), settlementDate: dateStr });
  if (!doc || !doc.deposit?.submittedAt) {
    throw new AppError(400, 'DEPOSIT_REQUIRED_FIRST', 'Submit Step 1 (Bank Deposit into designated account) before submitting the Quicky Main Account Transfer.');
  }
  if (doc.transfer?.status === 'verified') {
    throw new AppError(409, 'TRANSFER_ALREADY_VERIFIED', 'This Quicky Main Account transfer is already verified and locked.');
  }

  const prevStatus = doc.settlementStatus;
  const amountPaise = Math.round(input.amountRupees * 100);
  const diff = amountPaise - (doc.deposit.amountPaise || doc.totalCashHeldPaise);
  if (diff !== 0) {
    doc.discrepancyPaise = diff;
  }

  doc.transfer = {
    transferDate: input.transferDate,
    amountPaise,
    method: input.method,
    utrNumber: input.utrNumber,
    proofUrl: input.proofUrl,
    remarks: input.remarks || '',
    submittedAt: new Date(),
    status: 'transfer_submitted',
  } as any;

  doc.settlementStatus = computeSettlementStatus(doc as any) as any;
  doc.auditTrail.push({
    actorId: adminId,
    actorName: adminName,
    actorRole: 'city_admin',
    action: 'QUICKY_MAIN_TRANSFER_SUBMITTED',
    previousStatus: prevStatus,
    newStatus: doc.settlementStatus,
    amountPaise,
    referenceNumber: input.utrNumber,
    note: input.remarks || 'Submitted transfer to Quicky Main Bank Account for Super Admin verification',
    timestamp: new Date(),
  } as any);

  await doc.save();

  await AuditLog.create([{
    actorType: 'user',
    actorId: adminId,
    action: 'CITY_ADMIN_QUICKY_TRANSFER_SUBMITTED',
    resourceType: 'city_admin_daily_settlement',
    resourceId: String(doc._id),
    metadata: { city, settlementDate: dateStr, amountRupees: input.amountRupees.toFixed(2), utrNumber: input.utrNumber },
  }]);

  sendData(res, doc, 201);
};

// SUPER ADMIN RECONCILIATION ENDPOINTS
export const listSuperAdminCashSettlements: RequestHandler = async (req, res) => {
  const statusFilter = typeof req.query.status === 'string' && req.query.status ? req.query.status : undefined;
  const cityQuery = typeof req.query.city === 'string' && req.query.city.trim() ? req.query.city.trim() : undefined;

  const filter: Record<string, unknown> = {
    ...(statusFilter ? { settlementStatus: statusFilter } : {}),
    ...(cityQuery ? { city: cityFilter(cityQuery) } : {}),
  };

  const settlements = await CityAdminDailySettlement.find(filter)
    .sort({ settlementDate: -1, updatedAt: -1 })
    .limit(100)
    .lean();

  const summary = {
    totalCashAwaitingPaise: settlements.reduce((sum, s) => {
      if (s.settlementStatus === 'completed') return sum;
      const verifiedTransfer = s.transfer?.status === 'verified' ? (s.transfer.amountPaise || 0) : 0;
      return sum + Math.max(0, (s.totalCashHeldPaise || 0) - verifiedTransfer);
    }, 0),
    depositsAwaitingVerification: settlements.filter((s) => ['deposit_submitted', 'under_verification'].includes(s.deposit?.status || '')).length,
    transfersAwaitingVerification: settlements.filter((s) => ['transfer_submitted', 'under_verification'].includes(s.transfer?.status || '')).length,
    completedSettlements: settlements.filter((s) => s.settlementStatus === 'completed').length,
    discrepanciesCount: settlements.filter((s) => s.settlementStatus === 'discrepancy_detected' || (s.discrepancyPaise ?? 0) !== 0).length,
  };

  sendData(res, { summary, settlements, quickyMainAccount: getQuickyMainBankDetails() });
};

const superAdminVerifySchema = z.object({
  target: z.enum(['deposit', 'transfer']),
  decision: z.enum(['verified', 'rejected', 'correction_required']),
  note: z.string().trim().max(1000).optional(),
}).strict().superRefine((input, ctx) => {
  if (input.decision !== 'verified' && !input.note?.trim()) {
    ctx.addIssue({ code: 'custom', path: ['note'], message: 'A reason is mandatory when rejecting or requesting correction.' });
  }
});

export const verifySuperAdminCashSettlement: RequestHandler = async (req, res) => {
  const superAdminId = authenticatedUserId(req);
  const { settlementId } = z.object({ settlementId: z.string().regex(/^[a-f\d]{24}$/i) }).parse(req.params);
  const input = superAdminVerifySchema.parse(req.body);
  const superAdmin = await User.findById(superAdminId).select('name').lean();
  const superAdminName = superAdmin?.name || 'Super Admin';

  const doc = await CityAdminDailySettlement.findById(settlementId);
  if (!doc) throw new AppError(404, 'NOT_FOUND', 'Cash settlement record not found.');

  const prevStatus = doc.settlementStatus;
  const now = new Date();

  if (input.target === 'deposit') {
    if (!doc.deposit?.submittedAt) throw new AppError(400, 'NO_DEPOSIT', 'No bank deposit has been submitted yet.');
    doc.deposit.status = input.decision;
    doc.deposit.verifiedBy = superAdminId as any;
    doc.deposit.verifiedByName = superAdminName;
    doc.deposit.verifiedAt = now;
    doc.deposit.verificationNote = input.note || '';
  } else {
    if (!doc.transfer?.submittedAt) throw new AppError(400, 'NO_TRANSFER', 'No Quicky Main Account transfer has been submitted yet.');
    if (input.decision === 'verified' && doc.deposit?.status !== 'verified') {
      throw new AppError(409, 'VERIFY_DEPOSIT_FIRST', 'Verify Step 1 (Bank Deposit) before marking the Quicky Main Account transfer verified.');
    }
    doc.transfer.status = input.decision === 'rejected' ? 'failed' : input.decision;
    doc.transfer.verifiedBy = superAdminId as any;
    doc.transfer.verifiedByName = superAdminName;
    doc.transfer.verifiedAt = now;
    doc.transfer.verificationNote = input.note || '';
    if (input.decision === 'verified' && input.note) {
      doc.discrepancyResolutionNote = input.note;
    }
  }

  doc.settlementStatus = computeSettlementStatus(doc as any) as any;
  doc.auditTrail.push({
    actorId: superAdminId,
    actorName: superAdminName,
    actorRole: 'super_admin',
    action: `${input.target.toUpperCase()}_${input.decision.toUpperCase()}`,
    previousStatus: prevStatus,
    newStatus: doc.settlementStatus,
    amountPaise: input.target === 'deposit' ? doc.deposit?.amountPaise : doc.transfer?.amountPaise,
    referenceNumber: input.target === 'deposit' ? doc.deposit?.referenceNumber : doc.transfer?.utrNumber,
    note: input.note || `Super Admin marked ${input.target} as ${input.decision}`,
    timestamp: now,
  } as any);

  await doc.save();

  await AuditLog.create([{
    actorType: 'user',
    actorId: superAdminId,
    action: `SUPER_ADMIN_SETTLEMENT_${input.target.toUpperCase()}_${input.decision.toUpperCase()}`,
    resourceType: 'city_admin_daily_settlement',
    resourceId: String(doc._id),
    metadata: { city: doc.city, settlementDate: doc.settlementDate, newStatus: doc.settlementStatus, note: input.note },
  }]);

  sendData(res, doc);
};
