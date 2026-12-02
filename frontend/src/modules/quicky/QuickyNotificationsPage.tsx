import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Bell, CheckCheck, RefreshCw } from 'lucide-react';
import { api } from '../../api';
import { useAuth } from '../../AuthContext';
import type { CustomerNotificationItem } from '../../types';
import { QuickyStatePanel, QuickyStatusBadge } from './QuickyPrimitives';
import { displayQuickyError } from './quickyFormat';

const CATEGORIES = ['all', 'order', 'delivery', 'return', 'refund', 'shop', 'system'] as const;

export function QuickyNotificationsPage() {
  const { user, ready } = useAuth();
  const navigate = useNavigate();

  const [items, setItems] = useState<CustomerNotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [category, setCategory] = useState<(typeof CATEGORIES)[number]>('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadNotifications = async () => {
    if (!user) return;
    setLoading(true);
    setError('');
    try {
      const res = await api.myNotifications(3, category === 'all' ? undefined : category);
      setItems(res.items);
      setUnreadCount(res.unreadCount);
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
    void loadNotifications();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, user?.id, category]);

  const handleMarkRead = async (id: string) => {
    try {
      await api.markNotificationRead(id);
      setItems((prev) => prev.map((n) => (n.id === id ? { ...n, readAt: new Date().toISOString() } : n)));
      setUnreadCount((c) => Math.max(0, c - 1));
    } catch {
      // Ignore transient mark-read errors
    }
  };

  const handleMarkAllRead = async () => {
    try {
      await api.markAllNotificationsRead();
      const now = new Date().toISOString();
      setItems((prev) => prev.map((n) => ({ ...n, readAt: n.readAt || now })));
      setUnreadCount(0);
    } catch (err) {
      setError(displayQuickyError(err));
    }
  };

  if (!ready || loading) {
    return (
      <div className="q-page-narrow">
        <div className="q-skeleton" style={{ height: 42, width: 240, marginBottom: '1.25rem' }} />
        <div className="q-skeleton" style={{ height: 180 }} />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="q-page-narrow">
        <QuickyStatePanel
          variant="empty"
          title="Sign in to view notifications"
          description="Order confirmations, rider dispatch updates, return decisions, and shop alerts appear here for 3 days."
          actionLabel="Sign In"
          onAction={() => navigate('/sign-in', { state: { from: '/notifications' } })}
        />
      </div>
    );
  }

  return (
    <div className="q-page-narrow">
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'flex-end', justifyContent: 'space-between', gap: '1rem', marginBottom: '1.25rem' }}>
        <div>
          <span className="q-eyebrow">3-Day Activity Inbox</span>
          <h1 className="q-display-title" style={{ margin: 0, fontSize: 'clamp(1.65rem, 3vw, 2.25rem)' }}>
            Notifications {unreadCount > 0 ? `(${unreadCount} unread)` : ''}
          </h1>
        </div>
        <div style={{ display: 'flex', gap: '0.55rem', flexWrap: 'wrap' }}>
          {unreadCount > 0 && (
            <button type="button" className="q-btn q-btn-primary q-btn-sm" onClick={() => void handleMarkAllRead()}>
              <CheckCheck size={14} />
              <span>Mark All Read</span>
            </button>
          )}
          <button type="button" className="q-btn q-btn-secondary q-btn-sm" onClick={() => void loadNotifications()}>
            <RefreshCw size={14} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* Category Filter Pills */}
      <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap', marginBottom: '1.25rem' }}>
        {CATEGORIES.map((cat) => (
          <button
            key={cat}
            type="button"
            className={`q-btn q-btn-sm ${category === cat ? 'q-btn-primary' : 'q-btn-secondary'}`}
            onClick={() => setCategory(cat)}
          >
            {cat.charAt(0).toUpperCase() + cat.slice(1)}
          </button>
        ))}
      </div>

      {error ? (
        <QuickyStatePanel
          variant="error"
          title="Could not load notifications"
          description={error}
          actionLabel="Retry"
          onAction={() => void loadNotifications()}
        />
      ) : items.length === 0 ? (
        <QuickyStatePanel
          variant="empty"
          title="You are all caught up"
          description="No notifications from the last 3 days in this category."
          actionLabel="View My Orders"
          onAction={() => navigate('/orders')}
        />
      ) : (
        <div style={{ display: 'grid', gap: '0.85rem' }}>
          {items.map((item) => {
            const unread = !item.readAt;
            return (
              <div
                key={item.id}
                className="q-card"
                style={{
                  padding: '1.1rem 1.25rem',
                  borderLeft: unread ? '4px solid var(--q-purple)' : undefined,
                  display: 'grid',
                  gap: '0.45rem',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    <Bell size={15} style={{ color: unread ? 'var(--q-purple)' : 'var(--q-text-muted)' }} />
                    <strong>{item.title}</strong>
                    <QuickyStatusBadge variant={unread ? 'brand' : 'not_configured'} label={item.category.toUpperCase()} />
                  </div>
                  <span style={{ fontSize: '0.76rem', color: 'var(--q-text-muted)' }}>
                    {new Date(item.createdAt).toLocaleString('en-IN')}
                  </span>
                </div>
                <p style={{ margin: 0, fontSize: '0.88rem', color: 'var(--q-text-body)', lineHeight: 1.5 }}>
                  {item.body}
                </p>
                <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'center', marginTop: '0.2rem' }}>
                  {item.orderId && (
                    <Link
                      to={`/orders/${item.orderId}`}
                      onClick={() => { if (unread) void handleMarkRead(item.id); }}
                      style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--q-purple)' }}
                    >
                      View Order {item.orderReference || ''} →
                    </Link>
                  )}
                  {unread && (
                    <button
                      type="button"
                      className="q-btn q-btn-ghost q-btn-sm"
                      onClick={() => void handleMarkRead(item.id)}
                    >
                      Mark as read
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
