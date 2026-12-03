import React, { useCallback, useEffect, useState } from 'react';
import {
  api,
  type CityAdminDailySettlementRecord,
  type SuperAdminCashSettlementsResponse,
} from '../../api';

function fmtInr(paise?: number): string {
  return `₹${((paise || 0) / 100).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function formatLabel(val?: string): string {
  if (!val) return 'Pending';
  return val.replaceAll('_', ' ').replace(/\b\w/g, (m) => m.toUpperCase());
}

function StatusTag({ status }: { status?: string }) {
  const palette: Record<string, { bg: string; color: string }> = {
    completed: { bg: '#dcfce7', color: '#15803d' },
    verified: { bg: '#dcfce7', color: '#15803d' },
    discrepancy_detected: { bg: '#fee2e2', color: '#b91c1c' },
    rejected: { bg: '#fee2e2', color: '#b91c1c' },
    failed: { bg: '#fee2e2', color: '#b91c1c' },
    correction_required: { bg: '#fef3c7', color: '#b45309' },
    partially_settled: { bg: '#fef3c7', color: '#b45309' },
    deposit_submitted: { bg: '#ede9fe', color: '#6d28d9' },
    transfer_submitted: { bg: '#ede9fe', color: '#6d28d9' },
    under_super_admin_verification: { bg: '#e0f2fe', color: '#0369a1' },
    awaiting_quicky_transfer: { bg: '#e0f2fe', color: '#0369a1' },
  };
  const cfg = palette[status || ''] || { bg: '#f1f5f9', color: '#475569' };
  return (
    <span
      style={{
        display: 'inline-flex',
        padding: '3px 9px',
        borderRadius: 999,
        fontSize: 11,
        fontWeight: 700,
        backgroundColor: cfg.bg,
        color: cfg.color,
        whiteSpace: 'nowrap',
      }}
    >
      {formatLabel(status)}
    </span>
  );
}

export function SuperAdminCashSettlementsPanel() {
  const [data, setData] = useState<SuperAdminCashSettlementsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [cityFilter, setCityFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [busyId, setBusyId] = useState('');
  const [previewProof, setPreviewProof] = useState<{ title: string; url: string } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.superAdminCashSettlements({
        city: cityFilter.trim() || undefined,
        status: statusFilter || undefined,
      });
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load City Admin cash settlements.');
    } finally {
      setLoading(false);
    }
  }, [cityFilter, statusFilter]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleDecision = async (
    row: CityAdminDailySettlementRecord,
    target: 'deposit' | 'transfer',
    decision: 'verified' | 'rejected' | 'correction_required',
  ) => {
    setError('');
    setNotice('');
    let note = '';
    if (decision !== 'verified') {
      const prompted = window.prompt(
        `Enter mandatory reason to mark ${row.city} (${row.settlementDate}) ${target} as "${formatLabel(decision)}":`,
      );
      if (!prompted?.trim()) return;
      note = prompted.trim();
    } else {
      const optional = window.prompt(
        `Optional verification note for ${row.city} (${row.settlementDate}) ${target} (leave blank to proceed):`,
      );
      if (optional === null) return;
      note = optional.trim();
    }

    setBusyId(`${row._id}:${target}`);
    try {
      await api.verifySuperAdminCashSettlement(row._id, {
        target,
        decision,
        note: note || undefined,
      });
      setNotice(`Updated ${row.city} (${row.settlementDate}) ${target} → ${formatLabel(decision)}.`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Verification action failed.');
    } finally {
      setBusyId('');
    }
  };

  const summary = data?.summary;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div
        style={{
          background: '#fff',
          border: '1px solid #e2e8f0',
          borderRadius: 16,
          padding: 20,
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 12,
        }}
      >
        <div>
          <div style={{ fontSize: 11, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.07em', color: '#7c3aed' }}>
            Super Admin Finance Reconciliation
          </div>
          <h2 style={{ margin: '4px 0', fontSize: 22, fontWeight: 800, color: '#0f172a' }}>
            City Admin Cash Deposits &amp; Quicky Main Account Transfers
          </h2>
          <p style={{ margin: 0, fontSize: 13, color: '#475569' }}>
            Verify Step 1 (Bank Deposit slips) and Step 2 (UTR transfers into Quicky Main Bank Account). Only Super Admin can mark settlements verified or completed.
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <input
            type="text"
            placeholder="Filter District..."
            value={cityFilter}
            onChange={(e) => setCityFilter(e.target.value)}
            style={{ padding: '8px 12px', borderRadius: 10, border: '1px solid #cbd5e1', fontSize: 13 }}
          />
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            style={{ padding: '8px 12px', borderRadius: 10, border: '1px solid #cbd5e1', fontSize: 13 }}
          >
            <option value="">All Statuses</option>
            <option value="deposit_submitted">Deposit Submitted</option>
            <option value="awaiting_quicky_transfer">Awaiting Quicky Transfer</option>
            <option value="under_super_admin_verification">Under Verification</option>
            <option value="discrepancy_detected">Discrepancy Detected</option>
            <option value="partially_settled">Partially Settled</option>
            <option value="completed">Completed</option>
          </select>
          <button
            type="button"
            onClick={() => void load()}
            style={{ padding: '8px 14px', borderRadius: 10, border: '1px solid #cbd5e1', background: '#f8fafc', fontWeight: 700, cursor: 'pointer' }}
          >
            Refresh
          </button>
        </div>
      </div>

      {error && (
        <div style={{ padding: '12px 16px', borderRadius: 12, background: '#fee2e2', color: '#991b1b', fontSize: 13, fontWeight: 600 }}>
          {error}
        </div>
      )}
      {notice && (
        <div style={{ padding: '12px 16px', borderRadius: 12, background: '#dcfce7', color: '#166534', fontSize: 13, fontWeight: 600 }}>
          {notice}
        </div>
      )}

      {/* KPI Strip */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: 12 }}>
        {[
          { label: 'Total Cash Awaiting Settlement', value: fmtInr(summary?.totalCashAwaitingPaise), color: '#7c3aed' },
          { label: 'Deposits Awaiting Verification', value: String(summary?.depositsAwaitingVerification ?? 0), color: '#0369a1' },
          { label: 'Transfers Awaiting Verification', value: String(summary?.transfersAwaitingVerification ?? 0), color: '#b45309' },
          { label: 'Completed Settlements', value: String(summary?.completedSettlements ?? 0), color: '#15803d' },
          { label: 'Discrepancies Flagged', value: String(summary?.discrepanciesCount ?? 0), color: '#b91c1c' },
        ].map((kpi) => (
          <div key={kpi.label} style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 14, padding: 16 }}>
            <div style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', color: '#64748b' }}>{kpi.label}</div>
            <div style={{ fontSize: 24, fontWeight: 800, color: kpi.color, marginTop: 6 }}>{loading && !data ? '…' : kpi.value}</div>
          </div>
        ))}
      </div>

      {/* District-wise Settlement Verification Table */}
      <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 16, overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
          <thead>
            <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0', textAlign: 'left' }}>
              <th style={{ padding: '12px 14px' }}>District / Date</th>
              <th style={{ padding: '12px 14px' }}>Cash Held</th>
              <th style={{ padding: '12px 14px' }}>Step 1: Bank Deposit</th>
              <th style={{ padding: '12px 14px' }}>Step 2: Quicky Transfer</th>
              <th style={{ padding: '12px 14px' }}>Discrepancy</th>
              <th style={{ padding: '12px 14px' }}>Overall Status</th>
              <th style={{ padding: '12px 14px' }}>Super Admin Actions</th>
            </tr>
          </thead>
          <tbody>
            {(data?.settlements || []).length === 0 ? (
              <tr>
                <td colSpan={7} style={{ padding: 28, textAlign: 'center', color: '#64748b' }}>
                  No City Admin daily cash settlement submissions found.
                </td>
              </tr>
            ) : (
              data!.settlements.map((row) => {
                const dep = row.deposit;
                const tr = row.transfer;
                const depBusy = busyId === `${row._id}:deposit`;
                const trBusy = busyId === `${row._id}:transfer`;
                return (
                  <tr key={row._id} style={{ borderBottom: '1px solid #f1f5f9', verticalAlign: 'top' }}>
                    <td style={{ padding: '12px 14px' }}>
                      <div style={{ fontWeight: 800, color: '#0f172a' }}>{row.city}</div>
                      <div style={{ fontSize: 12, color: '#64748b' }}>{row.settlementDate}</div>
                      <div style={{ fontSize: 11.5, color: '#64748b' }}>By {row.cityAdminName}</div>
                    </td>
                    <td style={{ padding: '12px 14px', fontWeight: 800 }}>
                      {fmtInr(row.totalCashHeldPaise)}
                      <div style={{ fontSize: 11, fontWeight: 500, color: '#64748b' }}>
                        Open: {fmtInr(row.openingBalancePaise)} | New: {fmtInr(row.cashCollectedPaise)}
                      </div>
                    </td>
                    <td style={{ padding: '12px 14px' }}>
                      {dep?.submittedAt ? (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                          <div style={{ fontWeight: 700 }}>{fmtInr(dep.amountPaise)} • {dep.method}</div>
                          <div style={{ fontSize: 11.5, color: '#475569' }}>{dep.bankAccountUsed} {dep.referenceNumber ? `(${dep.referenceNumber})` : ''}</div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                            <StatusTag status={dep.status} />
                            {dep.proofUrl && (
                              <button
                                type="button"
                                onClick={() => setPreviewProof({ title: `${row.city} Deposit Slip (${row.settlementDate})`, url: dep.proofUrl! })}
                                style={{ fontSize: 11.5, color: '#7c3aed', background: 'none', border: 'none', cursor: 'pointer', fontWeight: 700, padding: 0 }}
                              >
                                View Slip
                              </button>
                            )}
                          </div>
                        </div>
                      ) : (
                        <span style={{ color: '#94a3b8' }}>Not submitted</span>
                      )}
                    </td>
                    <td style={{ padding: '12px 14px' }}>
                      {tr?.submittedAt ? (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                          <div style={{ fontWeight: 700 }}>{fmtInr(tr.amountPaise)} • {tr.method}</div>
                          <div style={{ fontSize: 11.5, color: '#475569', fontFamily: 'monospace' }}>UTR: {tr.utrNumber}</div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                            <StatusTag status={tr.status} />
                            {tr.proofUrl && (
                              <button
                                type="button"
                                onClick={() => setPreviewProof({ title: `${row.city} Quicky Transfer Proof (${row.settlementDate})`, url: tr.proofUrl! })}
                                style={{ fontSize: 11.5, color: '#7c3aed', background: 'none', border: 'none', cursor: 'pointer', fontWeight: 700, padding: 0 }}
                              >
                                View Receipt
                              </button>
                            )}
                          </div>
                        </div>
                      ) : (
                        <span style={{ color: '#94a3b8' }}>Not submitted</span>
                      )}
                    </td>
                    <td style={{ padding: '12px 14px' }}>
                      {(row.discrepancyPaise ?? 0) !== 0 ? (
                        <div>
                          <div style={{ fontWeight: 800, color: '#b91c1c' }}>{fmtInr(row.discrepancyPaise)}</div>
                          {row.discrepancyExplanation && (
                            <div style={{ fontSize: 11.5, color: '#7f1d1d', maxWidth: 200 }}>{row.discrepancyExplanation}</div>
                          )}
                        </div>
                      ) : (
                        <span style={{ color: '#15803d', fontWeight: 600 }}>Matched</span>
                      )}
                    </td>
                    <td style={{ padding: '12px 14px' }}>
                      <StatusTag status={row.settlementStatus} />
                    </td>
                    <td style={{ padding: '12px 14px' }}>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                        {dep?.submittedAt && dep.status !== 'verified' && (
                          <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                            <button
                              type="button"
                              disabled={depBusy}
                              onClick={() => void handleDecision(row, 'deposit', 'verified')}
                              style={{ padding: '4px 8px', borderRadius: 7, border: 'none', background: '#16a34a', color: '#fff', fontSize: 11.5, fontWeight: 700, cursor: 'pointer' }}
                            >
                              Verify Deposit
                            </button>
                            <button
                              type="button"
                              disabled={depBusy}
                              onClick={() => void handleDecision(row, 'deposit', 'correction_required')}
                              style={{ padding: '4px 8px', borderRadius: 7, border: '1px solid #f59e0b', background: '#fffbeb', color: '#b45309', fontSize: 11.5, fontWeight: 700, cursor: 'pointer' }}
                            >
                              Correction
                            </button>
                            <button
                              type="button"
                              disabled={depBusy}
                              onClick={() => void handleDecision(row, 'deposit', 'rejected')}
                              style={{ padding: '4px 8px', borderRadius: 7, border: '1px solid #ef4444', background: '#fef2f2', color: '#b91c1c', fontSize: 11.5, fontWeight: 700, cursor: 'pointer' }}
                            >
                              Reject
                            </button>
                          </div>
                        )}
                        {tr?.submittedAt && tr.status !== 'verified' && (
                          <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                            <button
                              type="button"
                              disabled={trBusy || dep?.status !== 'verified'}
                              title={dep?.status !== 'verified' ? 'Verify Step 1 Deposit first' : 'Verify transfer into Quicky Main Account'}
                              onClick={() => void handleDecision(row, 'transfer', 'verified')}
                              style={{
                                padding: '4px 8px',
                                borderRadius: 7,
                                border: 'none',
                                background: dep?.status === 'verified' ? '#7c3aed' : '#cbd5e1',
                                color: '#fff',
                                fontSize: 11.5,
                                fontWeight: 700,
                                cursor: dep?.status === 'verified' ? 'pointer' : 'not-allowed',
                              }}
                            >
                              Verify Transfer
                            </button>
                            <button
                              type="button"
                              disabled={trBusy}
                              onClick={() => void handleDecision(row, 'transfer', 'correction_required')}
                              style={{ padding: '4px 8px', borderRadius: 7, border: '1px solid #f59e0b', background: '#fffbeb', color: '#b45309', fontSize: 11.5, fontWeight: 700, cursor: 'pointer' }}
                            >
                              Correction
                            </button>
                            <button
                              type="button"
                              disabled={trBusy}
                              onClick={() => void handleDecision(row, 'transfer', 'rejected')}
                              style={{ padding: '4px 8px', borderRadius: 7, border: '1px solid #ef4444', background: '#fef2f2', color: '#b91c1c', fontSize: 11.5, fontWeight: 700, cursor: 'pointer' }}
                            >
                              Reject
                            </button>
                          </div>
                        )}
                        {row.settlementStatus === 'completed' && (
                          <span style={{ fontSize: 11.5, color: '#15803d', fontWeight: 700 }}>Fully Reconciled</span>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {previewProof && (
        <div
          onClick={() => setPreviewProof(null)}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 1200,
            background: 'rgba(15, 23, 42, 0.72)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 20,
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{ background: '#fff', borderRadius: 16, padding: 20, maxWidth: 680, width: '100%', maxHeight: '85vh', overflow: 'auto', display: 'flex', flexDirection: 'column', gap: 12 }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800, color: '#0f172a' }}>{previewProof.title}</h3>
              <button
                type="button"
                onClick={() => setPreviewProof(null)}
                style={{ padding: '6px 12px', borderRadius: 8, border: '1px solid #cbd5e1', background: '#f8fafc', cursor: 'pointer', fontWeight: 700 }}
              >
                Close
              </button>
            </div>
            {previewProof.url.startsWith('data:application/pdf') ? (
              <iframe title={previewProof.title} src={previewProof.url} style={{ width: '100%', height: 500, border: 'none', borderRadius: 10 }} />
            ) : (
              <img src={previewProof.url} alt={previewProof.title} style={{ width: '100%', borderRadius: 10, objectFit: 'contain', maxHeight: 540 }} />
            )}
          </div>
        </div>
      )}
    </div>
  );
}
