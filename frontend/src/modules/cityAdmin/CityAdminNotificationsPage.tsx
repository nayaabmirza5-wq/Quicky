import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../api';

type NotificationsResponse = Awaited<ReturnType<typeof api.cityAdminNotifications>>;

export const CityAdminNotificationsPage: React.FC = () => {
  const [data, setData] = useState<NotificationsResponse | null>(null);
  const [priorityFilter, setPriorityFilter] = useState<'all' | 'critical' | 'high' | 'medium'>('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setData(await api.cityAdminNotifications());
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Failed to load notifications.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const items = (data?.items ?? []).filter((item) => priorityFilter === 'all' || item.priority === priorityFilter);

  const badgeColors = (priority: 'critical' | 'high' | 'medium') =>
    priority === 'critical'
      ? { bg: 'var(--ca-red-soft)', border: 'var(--ca-red-border)', text: 'var(--ca-red-text)' }
      : priority === 'high'
        ? { bg: 'var(--ca-amber-soft)', border: 'var(--ca-amber-border)', text: 'var(--ca-amber-text)' }
        : { bg: 'var(--ca-blue-soft)', border: 'var(--ca-blue-border)', text: 'var(--ca-blue-text)' };

  return (
    <div className="city-admin-page">
      <div className="city-admin-page-heading">
        <div>
          <p className="city-admin-eyebrow">{data?.city ?? 'DISTRICT'} PRIORITY QUEUE</p>
          <h1>Notification Centre</h1>
          <p>Live operational alerts ordered by priority: delivery failures, unassigned pickups, returns, and pending approvals.</p>
        </div>
        <button type="button" className="city-admin-secondary-button" onClick={() => void load()}>
          Refresh ⟳
        </button>
      </div>

      <div className="city-admin-tabs" role="tablist">
        {(['all', 'critical', 'high', 'medium'] as const).map((p) => (
          <button
            key={p}
            type="button"
            role="tab"
            aria-selected={priorityFilter === p}
            className={priorityFilter === p ? 'active' : ''}
            onClick={() => setPriorityFilter(p)}
            style={{ textTransform: 'capitalize' }}
          >
            {p === 'all' ? `All Alerts (${data?.totalUnread ?? 0})` : p}
          </button>
        ))}
      </div>

      {error && (
        <div className="city-admin-error" role="alert">
          <span>{error}</span>
          <button type="button" onClick={() => void load()}>Retry</button>
        </div>
      )}

      <section className="city-admin-panel" style={{ marginTop: 16 }}>
        {loading ? (
          <div className="city-admin-empty">Checking live District alerts…</div>
        ) : items.length ? (
          <div style={{ display: 'grid' }}>
            {items.map((item) => {
              const c = badgeColors(item.priority);
              return (
                <div
                  key={item.id}
                  style={{
                    padding: '14px 18px',
                    borderBottom: '1px solid var(--ca-border)',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: 14,
                    flexWrap: 'wrap',
                  }}
                >
                  <div style={{ display: 'grid', gap: 4, minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <span
                        style={{
                          padding: '2px 8px',
                          borderRadius: 999,
                          fontSize: '0.68rem',
                          fontWeight: 800,
                          textTransform: 'uppercase',
                          background: c.bg,
                          border: `1px solid ${c.border}`,
                          color: c.text,
                        }}
                      >
                        {item.priority}
                      </span>
                      <span style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--ca-muted)' }}>{item.category}</span>
                      <small style={{ color: 'var(--ca-muted)', fontSize: '0.72rem' }}>
                        · {new Date(item.createdAt).toLocaleString('en-IN')}
                      </small>
                    </div>
                    <strong style={{ fontSize: '0.9rem', color: 'var(--ca-text)' }}>{item.title}</strong>
                    <span style={{ fontSize: '0.8rem', color: 'var(--ca-muted)' }}>{item.detail}</span>
                  </div>
                  <Link to={item.link} className="city-admin-primary-button" style={{ minHeight: 32, padding: '0 14px', fontSize: '0.76rem' }}>
                    Open →
                  </Link>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="city-admin-empty">All clear — no pending operational alerts in this priority bucket.</div>
        )}
      </section>
    </div>
  );
};
