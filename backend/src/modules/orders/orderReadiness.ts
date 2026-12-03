export type SubOrderPrepStatus =
  | 'placed'
  | 'confirmed'
  | 'preparing'
  | 'ready_for_pickup'
  | 'picked_up'
  | 'cancelled';

export interface SubOrderLike {
  _id?: unknown;
  sellerId?: unknown;
  sellerName?: string | null;
  shopAddress?: string | null;
  subtotalPaise?: number;
  itemCount?: number;
  prepStatus: string;
  confirmedAt?: Date | string | null;
  readyAt?: Date | string | null;
  pickedUpAt?: Date | string | null;
}

export interface OrderReadinessInput {
  fulfilmentMethod?: string | null;
  fulfilmentStatus?: string | null;
  deliveryPartner?: { userId?: unknown; name?: string | null } | null;
  subOrders?: SubOrderLike[] | null;
}

export interface ParentOrderReadiness {
  totalSellers: number;
  readySellers: number;
  pendingSellers: number;
  cancelledSellers: number;
  allSellersReady: boolean;
  hasActiveAssignment: boolean;
  isEligibleForPartnerAssignment: boolean;
  overallReadinessStatus:
    | 'cancelled'
    | 'assigned'
    | 'ready_for_assignment'
    | 'waiting_for_all_sellers'
    | 'preparing';
  sellerStatuses: Array<{
    sellerId: string;
    sellerName: string;
    prepStatus: string;
    isReady: boolean;
  }>;
}

const READY_PREP_STATUSES = new Set(['ready_for_pickup', 'picked_up']);
const TERMINAL_ORDER_STATUSES = new Set(['cancelled', 'delivered', 'completed']);

/**
 * Evaluates Quicky's strict rule:
 *   One Parent Order = One Delivery Partner
 *   ALL participating Sellers must be Ready for Pickup before ANY Delivery Partner is assigned.
 */
export function evaluateParentOrderReadiness(order: OrderReadinessInput): ParentOrderReadiness {
  const subs = Array.isArray(order.subOrders) ? order.subOrders : [];
  const hasActiveAssignment = Boolean(order.deliveryPartner?.userId) && order.fulfilmentStatus !== 'delivery_failed';
  const isTerminal = TERMINAL_ORDER_STATUSES.has(order.fulfilmentStatus || '');

  if (subs.length > 0) {
    const sellerStatuses = subs.map((sub) => {
      const prepStatus = sub.prepStatus || 'placed';
      return {
        sellerId: sub.sellerId ? String(sub.sellerId) : '',
        sellerName: sub.sellerName || 'Quicky Seller',
        prepStatus,
        isReady: READY_PREP_STATUSES.has(prepStatus),
      };
    });

    const totalSellers = sellerStatuses.length;
    const readySellers = sellerStatuses.filter((s) => s.isReady).length;
    const cancelledSellers = sellerStatuses.filter((s) => s.prepStatus === 'cancelled').length;
    const pendingSellers = totalSellers - readySellers - cancelledSellers;
    const allSellersReady = !isTerminal && cancelledSellers === 0 && totalSellers > 0 && readySellers === totalSellers;

    const isEligibleForPartnerAssignment =
      order.fulfilmentMethod === 'delivery' &&
      !isTerminal &&
      allSellersReady &&
      !hasActiveAssignment;

    let overallReadinessStatus: ParentOrderReadiness['overallReadinessStatus'] = 'preparing';
    if (isTerminal || cancelledSellers > 0) {
      overallReadinessStatus = 'cancelled';
    } else if (hasActiveAssignment) {
      overallReadinessStatus = 'assigned';
    } else if (allSellersReady) {
      overallReadinessStatus = 'ready_for_assignment';
    } else if (readySellers > 0) {
      overallReadinessStatus = 'waiting_for_all_sellers';
    }

    return {
      totalSellers,
      readySellers,
      pendingSellers,
      cancelledSellers,
      allSellersReady,
      hasActiveAssignment,
      isEligibleForPartnerAssignment,
      overallReadinessStatus,
      sellerStatuses,
    };
  }

  // Fallback for legacy single-seller orders created without subOrders[]
  const legacyReady =
    order.fulfilmentStatus === 'ready_for_pickup' ||
    order.fulfilmentStatus === 'delivery_failed' ||
    order.fulfilmentStatus === 'delivery_partner_assigned' ||
    order.fulfilmentStatus === 'out_for_pickup' ||
    order.fulfilmentStatus === 'picked_up' ||
    order.fulfilmentStatus === 'out_for_delivery';

  const allSellersReady = !isTerminal && legacyReady;
  const isEligibleForPartnerAssignment =
    order.fulfilmentMethod === 'delivery' &&
    !isTerminal &&
    (order.fulfilmentStatus === 'ready_for_pickup' || order.fulfilmentStatus === 'delivery_failed') &&
    !hasActiveAssignment;

  return {
    totalSellers: 1,
    readySellers: allSellersReady ? 1 : 0,
    pendingSellers: allSellersReady || isTerminal ? 0 : 1,
    cancelledSellers: isTerminal ? 1 : 0,
    allSellersReady,
    hasActiveAssignment,
    isEligibleForPartnerAssignment,
    overallReadinessStatus: isTerminal
      ? 'cancelled'
      : hasActiveAssignment
        ? 'assigned'
        : allSellersReady
          ? 'ready_for_assignment'
          : 'preparing',
    sellerStatuses: [],
  };
}

/**
 * Maps a Seller's action status to subOrder.prepStatus.
 */
export function toSubOrderPrepStatus(
  sellerActionStatus: 'accepted' | 'preparing' | 'ready_for_pickup' | 'completed',
): SubOrderPrepStatus {
  if (sellerActionStatus === 'accepted') return 'confirmed';
  if (sellerActionStatus === 'preparing') return 'preparing';
  if (sellerActionStatus === 'ready_for_pickup') return 'ready_for_pickup';
  return 'picked_up';
}
