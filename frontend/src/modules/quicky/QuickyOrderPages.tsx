import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  CheckCircle2,
  ClipboardCopy,
  Clock,
  MapPin,
  Package,
  Printer,
  RefreshCw,
  ShieldCheck,
  Store,
  Truck,
} from 'lucide-react';
import { api } from '../../api';
import { useAuth } from '../../AuthContext';
import { MeeshoSlipModal } from '../../components/MeeshoSlipModal';
import { CustomerReturnAndCancelPanel } from '../../ReturnDisputeSystem';
import type { Order } from '../../types';
import { QuickyStatePanel, QuickyStatusBadge, type QuickyBadgeVariant } from './QuickyPrimitives';
import { displayQuickyError, formatINR } from './quickyFormat';

/* Spec §5: Full 8-step customer-visible Quicky Delivery Journey (NO separate Payment Completed step) */
const DELIVERY_JOURNEY_STEPS = [
  { key: 'confirmed', label: 'Order Confirmed' },
  { key: 'preparing', label: 'Preparing' },
  { key: 'ready_for_pickup', label: 'Ready for Pickup' },
  { key: 'partner_assigned', label: 'Rider Assigned' },
  { key: 'out_for_pickup', label: 'Out for Pickup' },
  { key: 'picked_up', label: 'Picked Up' },
  { key: 'out_for_delivery', label: 'Out for Delivery' },
  { key: 'delivered', label: 'Delivered' },
] as const;

function journeyIndexForOrder(status: string): number {
  const normalized = (status || '').toLowerCase();
  if (normalized === 'placed' || normalized === 'confirmed') return 0;
  if (normalized === 'preparing' || normalized === 'packing') return 1;
  if (normalized === 'ready_for_pickup' || normalized === 'ready_for_dispatch') return 2;
  if (normalized === 'partner_assigned' || normalized === 'assigned') return 3;
  if (normalized === 'out_for_pickup') return 4;
  if (normalized === 'picked_up' || normalized === 'in_transit') return 5;
  if (normalized === 'out_for_delivery') return 6;
  if (normalized === 'delivered' || normalized === 'completed' || normalized.startsWith('return_') || normalized.includes('refund')) return 7;
  return 0;
}

function badgeVariantForStatus(status: string): QuickyBadgeVariant {
  const s = (status || '').toLowerCase();
  if (s === 'delivered' || s === 'completed' || s === 'refund_completed') return 'success';
  if (s === 'cancelled' || s === 'rejected' || s === 'delivery_failed') return 'error';
  if (s.startsWith('return_')) return 'brand';
  return 'pending';
}

function formatStatusLabel(status: string): string {
  return (status || 'confirmed')
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export function QuickyOrdersPage() {
  const { user, ready } = useAuth();
  const navigate = useNavigate();

  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState<'all' | 'active' | 'delivered' | 'cancelled'>('all');

  const loadOrders = async () => {
    if (!user) return;
    setLoading(true);
    setError('');
    try {
      const page = await api.myOrders(1, 30);
      setOrders(page.data ?? []);
    } catch (err) {
      setError(displayQuickyError(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!ready) return;
    if (!user) {
      setLoading(false);
      return;
    }
    void loadOrders();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, user?.id]);

  if (!ready || loading) {
    return (
      <div className="q-page-narrow">
        <div className="q-skeleton" style={{ height: 42, width: 220, marginBottom: '1.25rem' }} />
        <div style={{ display: 'grid', gap: '1rem' }}>
          <div className="q-skeleton" style={{ height: 120 }} />
          <div className="q-skeleton" style={{ height: 120 }} />
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="q-page-narrow">
        <QuickyStatePanel
          variant="empty"
          title="Sign in to view your orders"
          description="Track live deliveries, view handover codes, download tax invoices, and manage returns."
          actionLabel="Sign In"
          onAction={() => navigate('/sign-in', { state: { from: '/orders' } })}
        />
      </div>
    );
  }

  const filtered = orders.filter((order) => {
    const s = (order.fulfilmentStatus || '').toLowerCase();
    if (filter === 'delivered') return s === 'delivered' || s === 'completed';
    if (filter === 'cancelled') return s === 'cancelled';
    if (filter === 'active') return !['delivered', 'completed', 'cancelled'].includes(s);
    return true;
  });

  return (
    <div className="q-page-narrow">
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'flex-end', justifyContent: 'space-between', gap: '1rem', marginBottom: '1.25rem' }}>
        <div>
          <span className="q-eyebrow">Quicky Order History</span>
          <h1 className="q-display-title" style={{ margin: 0, fontSize: 'clamp(1.65rem, 3vw, 2.25rem)' }}>
            My Orders
          </h1>
        </div>

        <button type="button" className="q-btn q-btn-secondary q-btn-sm" onClick={() => void loadOrders()}>
          <RefreshCw size={14} />
          <span>Refresh</span>
        </button>
      </div>

      {/* Status Filter Tabs */}
      <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', marginBottom: '1.25rem' }}>
        {(['all', 'active', 'delivered', 'cancelled'] as const).map((tab) => (
          <button
            key={tab}
            type="button"
            className={`q-btn q-btn-sm ${filter === tab ? 'q-btn-primary' : 'q-btn-secondary'}`}
            onClick={() => setFilter(tab)}
          >
            {tab === 'all' ? `All (${orders.length})` : formatStatusLabel(tab)}
          </button>
        ))}
      </div>

      {error ? (
        <QuickyStatePanel
          variant="error"
          title="Could not load orders"
          description={error}
          actionLabel="Retry"
          onAction={() => void loadOrders()}
        />
      ) : filtered.length === 0 ? (
        <QuickyStatePanel
          variant="empty"
          title="No orders in this view"
          description="Place an order from your nearby local shops and track every step live right here."
          actionLabel="Explore Nearby Shops"
          onAction={() => navigate('/shop')}
        />
      ) : (
        <div style={{ display: 'grid', gap: '1rem' }}>
          {filtered.map((order) => (
            <Link
              key={order._id}
              to={`/orders/${order._id}`}
              className="q-card"
              style={{
                padding: '1.15rem 1.25rem',
                textDecoration: 'none',
                color: 'inherit',
                display: 'grid',
                gap: '0.75rem',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
                <div>
                  <strong style={{ fontSize: '0.98rem' }}>{order.orderReference}</strong>
                  <span style={{ marginLeft: '0.65rem', fontSize: '0.8rem', color: 'var(--q-text-muted)' }}>
                    {order.createdAt ? new Date(order.createdAt).toLocaleString('en-IN') : ''}
                  </span>
                </div>
                <QuickyStatusBadge
                  variant={badgeVariantForStatus(order.fulfilmentStatus)}
                  label={formatStatusLabel(order.fulfilmentStatus)}
                />
              </div>

              <div style={{ fontSize: '0.88rem', color: 'var(--q-text-body)' }}>
                {order.items.slice(0, 3).map((i) => `${i.productName} × ${i.quantity}`).join(' • ')}
                {order.items.length > 3 ? ` +${order.items.length - 3} more` : ''}
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem', paddingTop: '0.65rem', borderTop: '1px solid var(--q-border)', flexWrap: 'wrap' }}>
                <span style={{ fontSize: '0.82rem', color: 'var(--q-text-muted)' }}>
                  Payment: <strong>{order.paymentMethod.toUpperCase()}</strong> ({formatStatusLabel(order.paymentStatus)})
                </span>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                  <strong style={{ color: 'var(--q-price-accent)', fontSize: '1.05rem' }}>
                    {formatINR(order.totalPaise)}
                  </strong>
                  <span style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--q-purple)' }}>
                    Track Order →
                  </span>
                </div>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

export function QuickyOrderDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { user, ready } = useAuth();
  const navigate = useNavigate();

  const [order, setOrder] = useState<Order | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const [showSlip, setShowSlip] = useState(false);

  const loadOrder = async (silent = false) => {
    if (!id || !user) return;
    if (!silent) setLoading(true);
    else setRefreshing(true);
    setError('');
    try {
      const data = await api.myOrder(id);
      setOrder(data);
    } catch (err) {
      setError(displayQuickyError(err));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    if (!ready) return;
    if (!user) {
      setLoading(false);
      return;
    }
    void loadOrder(false);
    // Live poll every 12s while viewing active order
    const timer = window.setInterval(() => { void loadOrder(true); }, 12_000);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, user?.id, id]);

  const handleCopyRef = () => {
    if (!order?.orderReference) return;
    void navigator.clipboard?.writeText(order.orderReference);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  };

  if (!ready || loading) {
    return (
      <div className="q-page-narrow">
        <div className="q-skeleton" style={{ height: 46, width: 280, marginBottom: '1.25rem' }} />
        <div className="q-skeleton" style={{ height: 220, marginBottom: '1rem' }} />
        <div className="q-skeleton" style={{ height: 220 }} />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="q-page-narrow">
        <QuickyStatePanel
          variant="empty"
          title="Sign in to track this order"
          description="Verify your account to see live delivery progress and invoice details."
          actionLabel="Sign In"
          onAction={() => navigate('/sign-in', { state: { from: `/orders/${id || ''}` } })}
        />
      </div>
    );
  }

  if (error || !order) {
    return (
      <div className="q-page-narrow">
        <QuickyStatePanel
          variant="error"
          title="Order not found"
          description={error || 'We could not load this order.'}
          actionLabel="Back to My Orders"
          onAction={() => navigate('/orders')}
        />
      </div>
    );
  }

  const isPrepaid = order.isPrepaid ?? (order.paymentMethod !== 'cash' && order.paymentMethod !== 'doorstep_upi');
  const showHandoverOtp = Boolean(
    isPrepaid &&
    order.deliveryOtp &&
    order.fulfilmentStatus !== 'delivered' &&
    order.fulfilmentStatus !== 'cancelled',
  );
  const currentStepIdx = journeyIndexForOrder(order.fulfilmentStatus);
  const isCancelled = (order.fulfilmentStatus || '').toLowerCase() === 'cancelled';

  return (
    <div className="q-page-narrow">
      {showSlip && (
        <MeeshoSlipModal
          order={order}
          onClose={() => setShowSlip(false)}
          sellerBusinessName={order.sellerPickup?.sellerName || 'Quicky Local Shop'}
          sellerAddress={order.sellerPickup?.address}
          sellerPhone={order.sellerPickup?.phoneE164}
          sellerGstin={order.sellerPickup?.gstin}
        />
      )}

      {/* Top Action Header (Matches Reference PDF p. 9) */}
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '0.75rem', marginBottom: '1rem' }}>
        <Link to="/orders" className="q-btn q-btn-ghost q-btn-sm">
          <ArrowLeft size={15} />
          <span>Back to My Orders</span>
        </Link>

        <div style={{ display: 'flex', gap: '0.55rem', flexWrap: 'wrap' }}>
          <button type="button" className="q-btn q-btn-secondary q-btn-sm" onClick={() => setShowSlip(true)}>
            <Printer size={14} />
            <span>Print Invoice & Slip</span>
          </button>
          <button type="button" className="q-btn q-btn-secondary q-btn-sm" onClick={handleCopyRef}>
            <ClipboardCopy size={14} />
            <span>{copied ? 'Copied!' : 'Copy Order ID'}</span>
          </button>
          <button type="button" className="q-btn q-btn-secondary q-btn-sm" disabled={refreshing} onClick={() => void loadOrder(true)}>
            <RefreshCw size={14} className={refreshing ? 'animate-spin' : ''} />
            <span>Refresh Live</span>
          </button>
        </div>
      </div>

      {/* Hero Order Title Banner */}
      <section className="q-card" style={{ padding: '1.4rem 1.5rem', marginBottom: '1.25rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '1rem', flexWrap: 'wrap' }}>
          <div>
            <span className="q-eyebrow">Live Order Status</span>
            <h1 className="q-display-title" style={{ margin: '0 0 0.35rem', fontSize: 'clamp(1.6rem, 3vw, 2.25rem)' }}>
              {isCancelled ? 'Order Cancelled' : order.fulfilmentStatus === 'delivered' ? 'Order Delivered!' : 'Order Placed & Confirmed!'}
            </h1>
            <div style={{ fontSize: '0.88rem', color: 'var(--q-text-body)' }}>
              Order Reference: <strong>{order.orderReference}</strong>
              {order.createdAt ? ` • Placed on ${new Date(order.createdAt).toLocaleString('en-IN')}` : ''}
            </div>
          </div>

          <QuickyStatusBadge
            variant={badgeVariantForStatus(order.fulfilmentStatus)}
            label={formatStatusLabel(order.fulfilmentStatus)}
          />
        </div>

        {/* Prepaid ONLY: 4-Digit Secure Delivery Handover Code (Reference PDF p. 9) */}
        {showHandoverOtp && order.deliveryOtp && (
          <div
            style={{
              marginTop: '1.25rem',
              padding: '1.1rem 1.25rem',
              borderRadius: 16,
              background: 'var(--q-purple-soft)',
              border: '1.5px solid rgba(94, 63, 163, 0.3)',
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '1rem',
            }}
          >
            <div>
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.75rem', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.07em', color: 'var(--q-purple)' }}>
                <ShieldCheck size={15} />
                <span>Secure Delivery Handover Code</span>
              </div>
              <p style={{ margin: '0.3rem 0 0', fontSize: '0.84rem', color: 'var(--q-text-body)', maxWidth: 440 }}>
                Share this 6-digit code with your Quicky delivery partner only when your order arrives at your doorstep.
              </p>
            </div>
            <div className="q-otp-box-row" aria-label={`Delivery handover code ${order.deliveryOtp}`}>
              {order.deliveryOtp.split('').map((digit, idx) => (
                <span key={idx} className="q-otp-digit">{digit}</span>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* 8-Stage Quicky Delivery Journey Stepper (Spec §5) */}
      {!isCancelled && (
        <section className="q-card" style={{ padding: '1.25rem 1.4rem', marginBottom: '1.25rem' }}>
          <h2 style={{ margin: '0 0 1rem', fontSize: '1rem', fontWeight: 800, display: 'inline-flex', alignItems: 'center', gap: '0.45rem' }}>
            <Truck size={17} style={{ color: 'var(--q-purple)' }} />
            <span>Delivery Journey</span>
          </h2>
          <div className="q-journey-track">
            {DELIVERY_JOURNEY_STEPS.map((step, idx) => {
              const stateClass = idx < currentStepIdx ? 'done' : idx === currentStepIdx ? 'current' : '';
              return (
                <div key={step.key} className={`q-journey-step ${stateClass}`}>
                  <CheckCircle2 size={16} />
                  <span>{step.label}</span>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Transit Route & Multi-Shop Pickup Stops */}
      <section className="q-card" style={{ padding: '1.25rem 1.4rem', marginBottom: '1.25rem' }}>
        <h2 style={{ margin: '0 0 0.9rem', fontSize: '1rem', fontWeight: 800 }}>
          Transit Route & Dispatch Details
        </h2>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '1rem' }}>
          <div style={{ padding: '0.9rem 1rem', borderRadius: 12, background: 'var(--q-surface-muted)', border: '1px solid var(--q-border)' }}>
            <div style={{ fontSize: '0.74rem', fontWeight: 800, textTransform: 'uppercase', color: 'var(--q-purple)', marginBottom: '0.35rem', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
              <Store size={13} /> Pickup Origin
            </div>
            {order.pickupStops && order.pickupStops.length > 1 ? (
              <ul style={{ margin: 0, paddingLeft: '1.1rem', fontSize: '0.84rem', display: 'grid', gap: '0.3rem' }}>
                {order.pickupStops.map((stop) => (
                  <li key={stop.stopIndex}>
                    <strong>{stop.sellerName}</strong> — {stop.address}
                  </li>
                ))}
              </ul>
            ) : (
              <div style={{ fontSize: '0.86rem', color: 'var(--q-text-body)' }}>
                <strong style={{ display: 'block', color: 'var(--q-text-heading)' }}>
                  {order.sellerPickup?.sellerName || 'Verified Local Quicky Shop'}
                </strong>
                <span>{order.sellerPickup?.address || 'Local Neighborhood Store'}</span>
              </div>
            )}
          </div>

          <div style={{ padding: '0.9rem 1rem', borderRadius: 12, background: 'var(--q-surface-muted)', border: '1px solid var(--q-border)' }}>
            <div style={{ fontSize: '0.74rem', fontWeight: 800, textTransform: 'uppercase', color: 'var(--q-success)', marginBottom: '0.35rem', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
              <MapPin size={13} /> Delivery Destination
            </div>
            <div style={{ fontSize: '0.86rem', color: 'var(--q-text-body)' }}>
              <strong style={{ display: 'block', color: 'var(--q-text-heading)' }}>
                {order.address?.name || order.customerName}
              </strong>
              <span>
                {[order.address?.addressLine1, order.address?.locality, order.address?.city, order.address?.postalCode]
                  .filter(Boolean)
                  .join(', ')}
              </span>
            </div>
          </div>
        </div>

        {order.deliveryPartner && (
          <div style={{ marginTop: '0.9rem', padding: '0.8rem 1rem', borderRadius: 12, border: '1px solid var(--q-border)', display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem', fontSize: '0.86rem' }}>
            <span>
              Assigned Delivery Partner: <strong>{order.deliveryPartner.name}</strong>
            </span>
            {order.deliveryPartner.phoneE164 && (
              <a href={`tel:${order.deliveryPartner.phoneE164}`} style={{ color: 'var(--q-purple)', fontWeight: 700 }}>
                Call {order.deliveryPartner.phoneE164}
              </a>
            )}
          </div>
        )}
      </section>

      {/* Order Items & Payment Summary */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '1.25rem', marginBottom: '1.25rem' }}>
        <section className="q-card" style={{ padding: '1.25rem 1.4rem' }}>
          <h2 style={{ margin: '0 0 0.9rem', fontSize: '1rem', fontWeight: 800, display: 'inline-flex', alignItems: 'center', gap: '0.45rem' }}>
            <Package size={16} style={{ color: 'var(--q-purple)' }} />
            <span>Order Items ({order.items.length})</span>
          </h2>
          <div style={{ display: 'grid', gap: '0.7rem', paddingBottom: '0.85rem', borderBottom: '1px solid var(--q-border)' }}>
            {order.items.map((item, idx) => (
              <div key={`${item.productId}-${idx}`} style={{ display: 'flex', justifyContent: 'space-between', gap: '0.75rem', fontSize: '0.88rem' }}>
                <div>
                  <div style={{ fontWeight: 700 }}>{item.productName}</div>
                  <div style={{ fontSize: '0.78rem', color: 'var(--q-text-muted)' }}>
                    Qty {item.quantity} × {formatINR(item.unitPricePaise)}
                    {item.sellerName ? ` • ${item.sellerName}` : ''}
                  </div>
                </div>
                <strong>{formatINR(item.lineTotalPaise)}</strong>
              </div>
            ))}
          </div>
          <div style={{ display: 'grid', gap: '0.45rem', paddingTop: '0.8rem', fontSize: '0.88rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: 'var(--q-text-body)' }}>Items Subtotal</span>
              <span>{formatINR(order.subtotalPaise)}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: 'var(--q-text-body)' }}>Delivery Fee</span>
              <span>{order.deliveryFeePaise ? formatINR(order.deliveryFeePaise) : 'Free'}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '1.05rem', fontWeight: 800, paddingTop: '0.4rem', borderTop: '1px solid var(--q-border)' }}>
              <span>Total</span>
              <span style={{ color: 'var(--q-price-accent)' }}>{formatINR(order.totalPaise)}</span>
            </div>
          </div>
        </section>

        <section className="q-card" style={{ padding: '1.25rem 1.4rem', display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
          <h2 style={{ margin: 0, fontSize: '1rem', fontWeight: 800 }}>Payment Information</h2>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem', flexWrap: 'wrap' }}>
            <span style={{ fontSize: '0.9rem', fontWeight: 700 }}>
              {order.paymentMethod === 'cash'
                ? 'Cash on Delivery (COD)'
                : order.paymentMethod === 'doorstep_upi'
                  ? 'Doorstep UPI (Pay upon Arrival)'
                  : 'Paid Online (UPI / Card / NetBanking)'}
            </span>
            <QuickyStatusBadge
              variant={order.paymentStatus === 'confirmed' ? 'success' : order.paymentStatus === 'rejected' ? 'error' : 'pending'}
              label={order.paymentStatus === 'confirmed' ? 'Paid & Verified' : formatStatusLabel(order.paymentStatus)}
            />
          </div>
          <p style={{ margin: 0, fontSize: '0.84rem', color: 'var(--q-text-body)' }}>
            {order.paymentMethod === 'cash' || order.paymentMethod === 'doorstep_upi'
              ? `Amount to pay on arrival: ${formatINR(order.amountToCollectPaise ?? order.totalPaise)}`
              : 'Your payment is verified with Quicky and covered under Quicky Buyer Guarantee.'}
          </p>
          <button
            type="button"
            className="q-btn q-btn-secondary q-btn-sm"
            style={{ marginTop: 'auto', alignSelf: 'flex-start' }}
            onClick={() => setShowSlip(true)}
          >
            <Printer size={14} />
            <span>View / Print Tax Invoice & Package Slip</span>
          </button>
        </section>
      </div>

      {/* Order Activity & Verification Log */}
      {order.statusHistory && order.statusHistory.length > 0 && (
        <section className="q-card" style={{ padding: '1.25rem 1.4rem', marginBottom: '1.25rem' }}>
          <h2 style={{ margin: '0 0 0.85rem', fontSize: '1rem', fontWeight: 800, display: 'inline-flex', alignItems: 'center', gap: '0.45rem' }}>
            <Clock size={16} style={{ color: 'var(--q-purple)' }} />
            <span>Order Activity & Verification Log</span>
          </h2>
          <div style={{ display: 'grid', gap: '0.6rem' }}>
            {[...order.statusHistory].reverse().map((entry, idx) => (
              <div
                key={`${entry.status}-${idx}`}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'flex-start',
                  gap: '1rem',
                  paddingBottom: '0.55rem',
                  borderBottom: '1px solid var(--q-border)',
                  fontSize: '0.85rem',
                }}
              >
                <div>
                  <strong>{formatStatusLabel(entry.status)}</strong>
                  {entry.note && <div style={{ color: 'var(--q-text-body)', marginTop: '0.15rem' }}>{entry.note}</div>}
                </div>
                <span style={{ fontSize: '0.76rem', color: 'var(--q-text-muted)', whiteSpace: 'nowrap' }}>
                  {entry.changedAt ? new Date(entry.changedAt).toLocaleString('en-IN') : ''}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Pre-dispatch Direct Cancellation & Return/Refund Panel (existing verified backend workflow) */}
      <CustomerReturnAndCancelPanel
        order={order}
        onOrderUpdated={(updated) => setOrder(updated)}
      />
    </div>
  );
}
