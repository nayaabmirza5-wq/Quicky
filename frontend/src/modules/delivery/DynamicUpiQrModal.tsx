import React, { useState } from 'react';

interface DynamicUpiQrModalProps {
  orderReference: string;
  amountRupees: number;
  customerName: string;
  onClose: () => void;
  onConfirmPayment: (upiUtr: string) => Promise<void> | void;
  onFallbackCash?: () => void;
}

export const DynamicUpiQrModal: React.FC<DynamicUpiQrModalProps> = ({
  orderReference,
  amountRupees,
  customerName,
  onClose,
  onConfirmPayment,
  onFallbackCash,
}) => {
  const [upiUtr, setUpiUtr] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [copied, setCopied] = useState(false);
  const [utrError, setUtrError] = useState('');

  // Official NPCI UPI Standard Deep Link
  const upiVpa = '9399716375@axl';
  const merchantName = 'Quicky Marketplace';
  const upiString = `upi://pay?pa=${encodeURIComponent(upiVpa)}&pn=${encodeURIComponent(merchantName)}&am=${amountRupees.toFixed(2)}&tr=${encodeURIComponent(orderReference)}&tn=${encodeURIComponent(`Quicky Order ${orderReference}`)}&cu=INR`;
  const qrImageUrl = `https://api.qrserver.com/v1/create-qr-code/?size=260x260&margin=10&data=${encodeURIComponent(upiString)}`;

  const handleCopyLink = () => {
    void navigator.clipboard?.writeText(upiString);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleConfirm = async () => {
    const cleanUtr = upiUtr.trim();
    if (cleanUtr.length < 6) {
      setUtrError('Enter the valid UPI UTR / gateway transaction reference before confirming payment.');
      return;
    }
    setUtrError('');
    setSubmitting(true);
    try {
      await onConfirmPayment(cleanUtr);
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        backgroundColor: 'rgba(15, 23, 42, 0.75)',
        backdropFilter: 'blur(4px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 9999,
        padding: '1rem',
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        style={{
          background: 'var(--dp-card, #ffffff)',
          color: 'var(--dp-text, #0f172a)',
          borderRadius: '20px',
          width: '100%',
          maxWidth: '420px',
          padding: 'clamp(1rem, 4vw, 1.75rem)',
          boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.4)',
          border: '1px solid var(--dp-border-strong, #e2e8f0)',
          position: 'relative',
          boxSizing: 'border-box',
        }}
      >
        <button
          onClick={onClose}
          style={{
            position: 'absolute',
            top: '1rem',
            right: '1rem',
            background: 'var(--dp-card-subtle, #f1f5f9)',
            border: '1px solid var(--dp-border, transparent)',
            width: '32px',
            height: '32px',
            borderRadius: '16px',
            fontSize: '1.1rem',
            cursor: 'pointer',
            display: 'grid',
            placeItems: 'center',
            color: 'var(--dp-text-muted, #64748b)',
          }}
          aria-label="Close"
        >
          ✕
        </button>

        <div style={{ textAlign: 'center', marginBottom: '1.25rem' }}>
          <span
            style={{
              display: 'inline-block',
              background: 'var(--dp-surface-purple, rgba(107, 33, 92, 0.1))',
              color: 'var(--dp-surface-purple-text, #6b215c)',
              padding: '0.25rem 0.75rem',
              borderRadius: '999px',
              fontSize: '0.75rem',
              fontWeight: 800,
              letterSpacing: '0.04em',
              textTransform: 'uppercase',
              marginBottom: '0.5rem',
            }}
          >
            Doorstep Digital COD
          </span>
          <h2 style={{ fontSize: '1.35rem', fontWeight: 800, color: 'var(--dp-text, #0f172a)', margin: '0.2rem 0' }}>
            Scan to Pay via UPI
          </h2>
          <p style={{ fontSize: '0.86rem', color: 'var(--dp-text-muted, #64748b)', margin: 0 }}>
            Customer: <strong style={{ color: 'var(--dp-text, #0f172a)' }}>{customerName}</strong> · #{orderReference}
          </p>
        </div>

        {/* Dynamic Locked Amount Display */}
        <div
          style={{
            background: 'var(--dp-card-subtle, #f8fafc)',
            border: '1.5px solid var(--dp-border, #e2e8f0)',
            borderRadius: '14px',
            padding: '0.85rem',
            textAlign: 'center',
            marginBottom: '1.25rem',
          }}
        >
          <small style={{ display: 'block', fontSize: '0.74rem', textTransform: 'uppercase', color: 'var(--dp-text-muted, #64748b)', fontWeight: 700 }}>
            EXACT LOCKED AMOUNT
          </small>
          <strong style={{ fontSize: '2rem', color: '#22c55e', fontWeight: 800 }}>
            ₹{amountRupees.toFixed(2)}
          </strong>
          <small style={{ display: 'block', fontSize: '0.75rem', color: 'var(--dp-text-muted, #64748b)', marginTop: '0.15rem' }}>
            Amount auto-fills on customer phone · Zero over/underpayment risk
          </small>
        </div>

        {/* Dynamic QR Code Card (Always white for camera scan reliability) */}
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            background: '#ffffff',
            padding: '1rem',
            borderRadius: '16px',
            border: '2px solid var(--dp-accent, #6b215c)',
            boxShadow: '0 4px 12px rgba(107, 33, 92, 0.12)',
            marginBottom: '1.25rem',
          }}
        >
          <img
            src={qrImageUrl}
            alt={`UPI QR Code for Order ${orderReference}`}
            style={{ width: '220px', maxWidth: '100%', aspectRatio: '1/1', height: 'auto', borderRadius: '8px' }}
          />
          <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', marginTop: '0.75rem' }}>
            <span style={{ fontSize: '0.76rem', color: '#475569', fontWeight: 600 }}>
              Works with:
            </span>
            <span style={{ fontSize: '0.78rem', fontWeight: 700, color: '#2563eb' }}>GPay</span>
            <span style={{ fontSize: '0.78rem', fontWeight: 700, color: '#5f259f' }}>PhonePe</span>
            <span style={{ fontSize: '0.78rem', fontWeight: 700, color: '#00baf2' }}>Paytm</span>
            <span style={{ fontSize: '0.78rem', fontWeight: 700, color: '#16a34a' }}>BHIM</span>
          </div>
        </div>

        {/* Verification Reference Input */}
        <div style={{ marginBottom: '1.25rem' }}>
          <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 700, color: 'var(--dp-text, #334155)', marginBottom: '0.35rem' }}>
            UPI UTR / Gateway Reference ID (Required):
          </label>
          <input
            type="text"
            placeholder="Enter 12-digit UTR reference"
            value={upiUtr}
            onChange={(e) => {
              setUtrError('');
              setUpiUtr(e.target.value.replace(/[^a-zA-Z0-9-]/g, '').slice(0, 24));
            }}
            style={{
              width: '100%',
              padding: '0.65rem 0.85rem',
              borderRadius: '8px',
              background: 'var(--dp-input-bg, #ffffff)',
              color: 'var(--dp-text, #0f172a)',
              border: `1px solid ${utrError ? '#ef4444' : 'var(--dp-border-strong, #cbd5e1)'}`,
              fontSize: '0.9rem',
              letterSpacing: '0.04em',
              boxSizing: 'border-box',
            }}
          />
          {utrError ? (
            <small style={{ display: 'block', fontSize: '0.74rem', color: '#ef4444', fontWeight: 700, marginTop: '0.3rem' }}>
              {utrError}
            </small>
          ) : (
            <small style={{ display: 'block', fontSize: '0.72rem', color: 'var(--dp-text-muted, #64748b)', marginTop: '0.25rem' }}>
              Confirm gateway settlement &amp; UTR before completing delivery. Never rely on screenshots alone.
            </small>
          )}
        </div>

        {/* Actions */}
        <div style={{ display: 'grid', gap: '0.65rem' }}>
          <button
            type="button"
            disabled={submitting}
            onClick={() => void handleConfirm()}
            className="dp-btn-gradient"
            style={{
              width: '100%',
              padding: '0.85rem',
              fontSize: '0.95rem',
              cursor: submitting ? 'wait' : 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '0.5rem',
            }}
          >
            {submitting ? 'Verifying...' : '✓ Complete Delivery'}
          </button>

          {onFallbackCash && (
            <button
              type="button"
              onClick={() => {
                onFallbackCash();
                onClose();
              }}
              style={{
                width: '100%',
                padding: '0.65rem',
                backgroundColor: 'var(--dp-surface-amber, #fef3c7)',
                color: 'var(--dp-surface-amber-text, #92400e)',
                border: '1px solid var(--dp-surface-amber-border, #f59e0b)',
                borderRadius: '8px',
                fontSize: '0.82rem',
                fontWeight: 800,
                cursor: 'pointer',
              }}
            >
              💵 UPI Failed? Switch to Pay via Cash
            </button>
          )}

          <button
            type="button"
            onClick={handleCopyLink}
            style={{
              width: '100%',
              padding: '0.5rem',
              backgroundColor: 'transparent',
              color: 'var(--dp-text-muted, #64748b)',
              border: '1px solid var(--dp-border-strong, #e2e8f0)',
              borderRadius: '8px',
              fontSize: '0.78rem',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            {copied ? '✓ UPI Link Copied' : '🔗 Copy UPI Deep Link'}
          </button>
        </div>
      </div>
    </div>
  );
};
