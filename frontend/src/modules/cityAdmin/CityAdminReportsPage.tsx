import React, { useCallback, useEffect, useState } from 'react';
import { api } from '../../api';

type DailyClosingData = Awaited<ReturnType<typeof api.cityAdminDailyClosing>>;
type AuditLogItem = Awaited<ReturnType<typeof api.cityAdminAuditLogs>>[number];

export const CityAdminReportsPage: React.FC = () => {
  const [tab, setTab] = useState<'closing' | 'audit'>('closing');
  const [closing, setClosing] = useState<DailyClosingData | null>(null);
  const [auditLogs, setAuditLogs] = useState<AuditLogItem[]>([]);
  const [notes, setNotes] = useState('');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [c, logs] = await Promise.all([
        api.cityAdminDailyClosing(),
        api.cityAdminAuditLogs(),
      ]);
      setClosing(c);
      setAuditLogs(logs);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Failed to load reports & audit logs.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleSubmitClosing = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError('');
    setSuccess('');
    try {
      await api.submitCityAdminDailyClosing(notes.trim() || undefined);
      setNotes('');
      setSuccess('Daily operational closing report submitted and recorded in the District audit log.');
      await loadAll();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not submit daily closing report.');
    } finally {
      setSubmitting(false);
    }
  };

  const summary = closing?.summary;

  return (
    <div className="city-admin-page">
      <div className="city-admin-page-heading">
        <div>
          <p className="city-admin-eyebrow">{closing?.city ?? 'DISTRICT'} OPERATIONS · CLOSING &amp; AUDIT</p>
          <h1>Reports &amp; Daily Closing</h1>
          <p>Review live District closing figures, submit daily operational reports, and inspect read-only audit history.</p>
        </div>
        <div className="city-admin-page-actions">
          <button type="button" className="city-admin-secondary-button" onClick={() => void loadAll()}>
            Refresh ⟳
          </button>
        </div>
      </div>

      <div className="city-admin-tabs" role="tablist">
        <button type="button" role="tab" aria-selected={tab === 'closing'} className={tab === 'closing' ? 'active' : ''} onClick={() => setTab('closing')}>
          Daily Closing Report
        </button>
        <button type="button" role="tab" aria-selected={tab === 'audit'} className={tab === 'audit' ? 'active' : ''} onClick={() => setTab('audit')}>
          District Audit Log ({auditLogs.length})
        </button>
      </div>

      {error && (
        <div className="city-admin-error" role="alert">
          <span>{error}</span>
          <button type="button" onClick={() => void loadAll()}>Retry</button>
        </div>
      )}
      {success && (
        <div style={{ marginTop: 14, padding: '12px 14px', borderRadius: 10, background: 'var(--ca-green-soft)', border: '1px solid var(--ca-green-border)', color: 'var(--ca-green-text)', fontWeight: 700, fontSize: '0.84rem' }}>
          ✓ {success}
        </div>
      )}

      {loading ? (
        <div className="city-admin-empty" style={{ marginTop: 24 }}>Loading District closing data…</div>
      ) : tab === 'closing' && closing && summary ? (
        <div style={{ marginTop: 18, display: 'grid', gap: 18 }}>
          <div className="city-admin-metrics">
            <div className="city-admin-metric">
              <div><span>Orders Today</span><span>📦</span></div>
              <strong>{summary.totalOrders}</strong>
              <small>{summary.deliveredOrders} delivered · {summary.pendingOrders} active</small>
            </div>
            <div className="city-admin-metric">
              <div><span>Exceptions &amp; Returns</span><span>⚠️</span></div>
              <strong>{summary.failedDeliveries + summary.returnRequests}</strong>
              <small>{summary.failedDeliveries} failed · {summary.returnRequests} returns · {summary.cancelledOrders} cancelled</small>
            </div>
            <div className="city-admin-metric">
              <div><span>COD Collected Today</span><span>💵</span></div>
              <strong>₹{(summary.codCollectedPaise / 100).toFixed(2)}</strong>
              <small>Hub remitted: ₹{(summary.hubRemittedPaise / 100).toFixed(2)}</small>
            </div>
            <div className="city-admin-metric">
              <div><span>Open Escalations</span><span>🎫</span></div>
              <strong>{summary.openTickets}</strong>
              <small>Report date: {closing.reportDate}</small>
            </div>
          </div>

          <section className="city-admin-panel">
            <div className="city-admin-panel-heading">
              <div>
                <h2>Submit Daily Operational Closing ({closing.reportDate})</h2>
                <p>Snapshot today&apos;s verified orders, COD cash, returns, and unresolved exceptions for {closing.city}.</p>
              </div>
            </div>
            <form onSubmit={handleSubmitClosing} style={{ padding: 18, display: 'grid', gap: 12 }}>
              <label style={{ display: 'grid', gap: 6, fontSize: '0.82rem', fontWeight: 700, color: 'var(--ca-text)' }}>
                <span>Operational Notes / Handover Remarks (optional)</span>
                <textarea
                  rows={3}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Note any unresolved delivery issues, seller problems, cash discrepancies, or next-shift handovers…"
                  style={{ padding: '10px 12px', fontSize: '0.84rem', width: '100%', boxSizing: 'border-box' }}
                />
              </label>
              <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                <button type="submit" disabled={submitting} className="city-admin-gradient-button">
                  {submitting ? 'Submitting…' : 'Submit Daily Closing Report'}
                </button>
              </div>
            </form>
          </section>

          <section className="city-admin-panel">
            <div className="city-admin-panel-heading">
              <div>
                <h2>Submitted Closing History</h2>
                <p>Shared District operational closing reports submitted by assigned City Admins.</p>
              </div>
            </div>
            {closing.history.length ? (
              <div className="city-admin-table-wrap">
                <table className="city-admin-table">
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Submitted By</th>
                      <th>Orders</th>
                      <th>Delivered</th>
                      <th>Failed / Returns</th>
                      <th>COD / Hub Remitted</th>
                      <th>Notes</th>
                    </tr>
                  </thead>
                  <tbody>
                    {closing.history.map((item) => (
                      <tr key={item._id}>
                        <td><strong>{item.reportDate}</strong><small>{new Date(item.submittedAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}</small></td>
                        <td>{item.submittedByName}</td>
                        <td>{item.summary.totalOrders}</td>
                        <td>{item.summary.deliveredOrders}</td>
                        <td>{item.summary.failedDeliveries} / {item.summary.returnRequests}</td>
                        <td>₹{(item.summary.codCollectedPaise / 100).toFixed(2)} / ₹{(item.summary.hubRemittedPaise / 100).toFixed(2)}</td>
                        <td style={{ maxWidth: 260 }}>{item.notes || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="city-admin-empty">No daily closing reports submitted yet.</div>
            )}
          </section>
        </div>
      ) : (
        <section className="city-admin-panel" style={{ marginTop: 18 }}>
          <div className="city-admin-panel-heading">
            <div>
              <h2>District Audit Log (Read-Only)</h2>
              <p>Permanent record of City Admin actions in this District. Audit entries cannot be edited or deleted.</p>
            </div>
          </div>
          {auditLogs.length ? (
            <div className="city-admin-table-wrap">
              <table className="city-admin-table">
                <thead>
                  <tr>
                    <th>Timestamp</th>
                    <th>City Admin</th>
                    <th>Action</th>
                    <th>Resource</th>
                    <th>Details</th>
                  </tr>
                </thead>
                <tbody>
                  {auditLogs.map((log) => (
                    <tr key={log._id}>
                      <td style={{ whiteSpace: 'nowrap' }}>{new Date(log.createdAt).toLocaleString('en-IN')}</td>
                      <td><strong>{log.actorName}</strong></td>
                      <td><span className="status-pill">{log.action.replaceAll('_', ' ')}</span></td>
                      <td>{log.resourceType} <small>{log.resourceId.slice(-8)}</small></td>
                      <td style={{ maxWidth: 320, fontSize: '0.76rem' }}>
                        {Object.keys(log.metadata || {}).length
                          ? Object.entries(log.metadata).slice(0, 4).map(([k, v]) => `${k}: ${String(v)}`).join(' · ')
                          : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="city-admin-empty">No City Admin audit actions recorded yet.</div>
          )}
        </section>
      )}
    </div>
  );
};
