import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, MapPin, MessageCircle, Phone, RotateCcw, ShieldCheck, Store, Truck } from 'lucide-react';
import { api } from '../../api';
import type { ServiceArea } from '../../types';
import { QuickyStatusBadge } from './QuickyPrimitives';

function InfoPageShell({
  eyebrow,
  title,
  subtitle,
  children,
}: {
  eyebrow: string;
  title: string;
  subtitle: string;
  children: React.ReactNode;
}) {
  return (
    <div className="q-page-narrow">
      <Link to="/" className="q-btn q-btn-ghost q-btn-sm" style={{ marginBottom: '0.75rem' }}>
        <ArrowLeft size={14} />
        <span>Back to Home</span>
      </Link>
      <div style={{ marginBottom: '1.4rem' }}>
        <span className="q-eyebrow">{eyebrow}</span>
        <h1 className="q-display-title" style={{ margin: '0 0 0.4rem', fontSize: 'clamp(1.7rem, 3vw, 2.3rem)' }}>
          {title}
        </h1>
        <p style={{ margin: 0, color: 'var(--q-text-body)', fontSize: '0.94rem', lineHeight: 1.6 }}>
          {subtitle}
        </p>
      </div>
      <div style={{ display: 'grid', gap: '1.1rem' }}>{children}</div>
    </div>
  );
}

export function QuickyAboutPage() {
  return (
    <InfoPageShell
      eyebrow="About Quicky"
      title="Your Local Market, Delivered to Your Doorstep"
      subtitle="Quicky is a hyperlocal multi-seller marketplace connecting neighbourhood retail shops directly with customers across your city."
    >
      <section className="q-card" style={{ padding: '1.35rem', display: 'grid', gap: '0.75rem', fontSize: '0.92rem', color: 'var(--q-text-body)', lineHeight: 1.65 }}>
        <p style={{ margin: 0 }}>
          Shop daily essentials, groceries, apparel, electronics, home &amp; living, beauty, hardware, toys, and books directly from verified local shops near your locality—or browse the entire city in one tap.
        </p>
        <p style={{ margin: 0 }}>
          Customers can combine items from multiple neighbourhood shops into a single Quicky cart and receive one combined doorstep delivery with live status tracking and transparent return arbitration.
        </p>
      </section>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '1rem' }}>
        <div className="q-card" style={{ padding: '1.15rem', display: 'grid', gap: '0.4rem' }}>
          <Store size={20} style={{ color: 'var(--q-purple)' }} />
          <strong>Verified Local Shops</strong>
          <span style={{ fontSize: '0.84rem', color: 'var(--q-text-body)' }}>Every storefront is reviewed and approved by the local City Admin before going live.</span>
        </div>
        <div className="q-card" style={{ padding: '1.15rem', display: 'grid', gap: '0.4rem' }}>
          <Truck size={20} style={{ color: 'var(--q-purple)' }} />
          <strong>Combined Doorstep Delivery</strong>
          <span style={{ fontSize: '0.84rem', color: 'var(--q-text-body)' }}>One forward delivery fee applies across all shops included in a single checkout.</span>
        </div>
        <div className="q-card" style={{ padding: '1.15rem', display: 'grid', gap: '0.4rem' }}>
          <ShieldCheck size={20} style={{ color: 'var(--q-success)' }} />
          <strong>Transparent Order Rules</strong>
          <span style={{ fontSize: '0.84rem', color: 'var(--q-text-body)' }}>Live shop hours, stock checks, handover codes for prepaid orders, and clear return tracking.</span>
        </div>
      </div>
      <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
        <Link to="/shop" className="q-btn q-btn-primary">Shop Local Products</Link>
        <Link to="/seller/apply" className="q-btn q-btn-secondary">Register Your Local Shop</Link>
      </div>
    </InfoPageShell>
  );
}

export function QuickyContactPage() {
  const [area, setArea] = useState<ServiceArea | null>(null);
  useEffect(() => {
    let active = true;
    api.serviceArea().then((d) => { if (active) setArea(d); }).catch(() => {});
    return () => { active = false; };
  }, []);

  const phone = area?.phone?.trim();
  const whatsapp = area?.whatsapp?.trim();

  return (
    <InfoPageShell
      eyebrow="Contact Quicky"
      title="Reach Your City Support Team"
      subtitle="Contact our City Admin operations desk for order assistance, delivery queries, seller onboarding, or return support."
    >
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '1rem' }}>
        <section className="q-card" style={{ padding: '1.25rem', display: 'grid', gap: '0.5rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <Phone size={18} style={{ color: 'var(--q-purple)' }} />
            <QuickyStatusBadge variant={phone ? 'success' : 'not_configured'} label={phone ? 'Available' : 'Not configured'} />
          </div>
          <strong>City Support Phone</strong>
          {phone ? (
            <a href={`tel:${phone}`} style={{ color: 'var(--q-purple)', fontWeight: 800 }}>{phone}</a>
          ) : (
            <span style={{ fontSize: '0.84rem', color: 'var(--q-text-muted)' }}>Helpline number is not configured yet by City Admin.</span>
          )}
        </section>

        <section className="q-card" style={{ padding: '1.25rem', display: 'grid', gap: '0.5rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <MessageCircle size={18} style={{ color: 'var(--q-success)' }} />
            <QuickyStatusBadge variant={whatsapp ? 'success' : 'not_configured'} label={whatsapp ? 'Available' : 'Not configured'} />
          </div>
          <strong>WhatsApp Support</strong>
          {whatsapp ? (
            <a href={`https://wa.me/${whatsapp.replace(/\D/g, '')}`} target="_blank" rel="noreferrer" style={{ color: 'var(--q-success)', fontWeight: 800 }}>
              {whatsapp}
            </a>
          ) : (
            <span style={{ fontSize: '0.84rem', color: 'var(--q-text-muted)' }}>WhatsApp desk is not configured yet by City Admin.</span>
          )}
        </section>

        <section className="q-card" style={{ padding: '1.25rem', display: 'grid', gap: '0.5rem' }}>
          <MapPin size={18} style={{ color: 'var(--q-purple)' }} />
          <strong>Local City Office</strong>
          <span style={{ fontSize: '0.86rem', color: 'var(--q-text-body)' }}>
            {area?.address || `${area?.city || 'Damoh'}, ${area?.state || 'Madhya Pradesh'}`}
          </span>
        </section>
      </div>
      <div>
        <Link to="/help" className="q-btn q-btn-secondary">Browse Help &amp; FAQs</Link>
      </div>
    </InfoPageShell>
  );
}

export function QuickyTermsPage() {
  return (
    <InfoPageShell
      eyebrow="Legal & Marketplace Rules"
      title="Terms & Conditions"
      subtitle="Core operating terms governing customer browsing, multi-shop orders, payments, and deliveries on Quicky."
    >
      <section className="q-card" style={{ padding: '1.35rem', display: 'grid', gap: '0.85rem', fontSize: '0.9rem', color: 'var(--q-text-body)', lineHeight: 1.65 }}>
        <div><strong>1. Marketplace Role:</strong> Quicky connects local sellers with customers in supported cities. Products are fulfilled by the named local shop shown on each product and order line.</div>
        <div><strong>2. Minimum Product Subtotal:</strong> Each product/variant line requires a minimum ₹30 selling subtotal so local stores can pack and dispatch orders reliably.</div>
        <div><strong>3. Live Availability &amp; Shop Hours:</strong> Closed-shop and zero-stock items remain browsable but cannot be purchased until the shop reopens and stock is available.</div>
        <div><strong>4. Payments &amp; Verification:</strong> Online payments are verified by the backend before confirmation. Prepaid deliveries require sharing the 4-digit Secure Delivery Handover Code at the doorstep.</div>
        <div><strong>5. Cancellations:</strong> Direct customer cancellation is available prior to seller confirmation/dispatch according to live order status rules.</div>
      </section>
    </InfoPageShell>
  );
}

export function QuickyPrivacyPage() {
  return (
    <InfoPageShell
      eyebrow="Data & Security"
      title="Privacy Policy"
      subtitle="How Quicky handles your phone number, delivery addresses, order history, and optional refund bank/UPI details."
    >
      <section className="q-card" style={{ padding: '1.35rem', display: 'grid', gap: '0.85rem', fontSize: '0.9rem', color: 'var(--q-text-body)', lineHeight: 1.65 }}>
        <div><strong>1. Account Identity:</strong> Your verified Indian mobile number (and optional email) links your orders, saved addresses, notifications, and support history.</div>
        <div><strong>2. Delivery Information:</strong> Your delivery address and phone number are shared strictly with the fulfilling shop(s) and assigned Quicky delivery partner for completing delivery or approved return pickup.</div>
        <div><strong>3. Refund Banking Details:</strong> Bank account or UPI details saved in your profile are used solely to process approved refunds and are masked across customer-facing summaries.</div>
        <div><strong>4. Notification Preferences:</strong> You can manage order and promotional notification preferences at any time from your Profile page.</div>
      </section>
    </InfoPageShell>
  );
}

export function QuickyReturnsPolicyPage() {
  return (
    <InfoPageShell
      eyebrow="Returns & Refunds"
      title="Return and Refund Policy"
      subtitle="Transparent seller-wise return requests, evidence verification, reverse pickup, and refund tracking on Quicky."
    >
      <section className="q-card" style={{ padding: '1.35rem', display: 'grid', gap: '0.85rem', fontSize: '0.9rem', color: 'var(--q-text-body)', lineHeight: 1.65 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: 'var(--q-purple)', fontWeight: 800 }}>
          <RotateCcw size={17} /> How Quicky Returns Work
        </div>
        <div><strong>1. Seller-Wise Requests:</strong> Open any eligible delivered order in <Link to="/orders" style={{ color: 'var(--q-purple)', fontWeight: 700 }}>My Orders</Link> to submit a return request with reason and required product/package photos. Products from different shops are submitted separately.</div>
        <div><strong>2. Full-Quantity Rule:</strong> When multiple units of a single product line were purchased, returns follow Quicky’s full-quantity return policy for that line.</div>
        <div><strong>3. Review &amp; Reverse Pickup:</strong> City Admin reviews submitted evidence and assigns a reverse delivery partner when approved. Progress is tracked step by step from Request Submitted through Received by Seller.</div>
        <div><strong>4. Refund Processing:</strong> Refunds are initiated only after required verification and seller receipt stages are completed, credited to your original payment method or saved refund Bank/UPI account with transaction reference.</div>
      </section>
      <div>
        <Link to="/orders" className="q-btn q-btn-primary">Go to My Orders</Link>
      </div>
    </InfoPageShell>
  );
}
