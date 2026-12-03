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
          <span style={{ fontSize: '0.84rem', color: 'var(--q-text-body)' }}>Live shop hours, stock checks, SMS/message OTP verification for prepaid orders, and clear return tracking.</span>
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
        <div><strong>4. Payments &amp; Verification:</strong> Online payments are verified by the backend before confirmation. Prepaid deliveries require sharing the Delivery OTP sent to your registered mobile number via SMS or message at the doorstep.</div>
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
        <div><strong>1. Account Identity:</strong> Your verified Indian mobile number and verified email address saved in your profile link to the same unified Quicky account for OTP sign-in (no passwords), orders, saved addresses, notifications, and support history.</div>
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
      eyebrow="Returns & Refunds · PRD v1.1"
      title="Return and Refund Policy"
      subtitle="Confirmed Quicky rules for 2-day return eligibility, two-stage product authentication, 5-attempt online return limit, and T+2 refund processing."
    >
      <section className="q-card" style={{ padding: '1.35rem', display: 'grid', gap: '0.9rem', fontSize: '0.9rem', color: 'var(--q-text-body)', lineHeight: 1.65 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: 'var(--q-purple)', fontWeight: 800 }}>
          <RotateCcw size={17} /> 1. Return Window &amp; Category Eligibility
        </div>
        <div>
          <strong>Maximum Return Window:</strong> Return requests can be submitted within <strong>2 days after delivery</strong>, subject to product category and return reason.
        </div>
        <ul style={{ margin: 0, paddingLeft: '1.2rem', display: 'grid', gap: '0.4rem' }}>
          <li><strong>Fashion &amp; Clothing:</strong> Change of mind, size, or fit may be accepted if unused, unwashed, and with original tags and packaging.</li>
          <li><strong>Innerwear:</strong> Non-returnable under confirmed category rules.</li>
          <li><strong>Packaged Grocery:</strong> Normally no change-of-mind returns; opened or used items are generally non-returnable. Wrong, damaged, or expired products can be reported.</li>
          <li><strong>Electronics &amp; Accessories:</strong> Defective, damaged, or wrong products are eligible; change-of-mind depends on product eligibility.</li>
          <li><strong>Beauty &amp; Personal Care:</strong> Opened, used, or seal-broken products are generally non-returnable. Wrong, damaged, or leaking products can be reported.</li>
        </ul>
        <div>
          <strong>Legitimate Issue Protection:</strong> Non-returnable status never prevents you from reporting genuine issues such as a <strong>damaged, wrong, defective, expired, or missing product/quantity</strong>.
        </div>
      </section>

      <section className="q-card" style={{ padding: '1.35rem', display: 'grid', gap: '0.85rem', fontSize: '0.9rem', color: 'var(--q-text-body)', lineHeight: 1.65 }}>
        <strong style={{ color: 'var(--q-text-heading)', fontSize: '0.96rem' }}>2. Seller-Wise &amp; Full-Quantity Return Rules</strong>
        <div><strong>Separate by Seller:</strong> Returns cannot be combined across different sellers. Each seller&apos;s product return creates a separate return request with its own Return ID and delivery partner assignment.</div>
        <div><strong>Full-Quantity Rule:</strong> If you ordered multiple units of the same product from one seller (for example, 5 units), all units of that product must be returned together or none. Partial quantity returns of the same product line are not permitted.</div>
        <div><strong>Mandatory Refund Details:</strong> Before submitting a return, complete your Full Name, verified Registered Mobile Number, and Bank Account details (holder name, account number, IFSC) or UPI ID in your <Link to="/account" style={{ color: 'var(--q-purple)', fontWeight: 700 }}>Profile</Link>.</div>
      </section>

      <section className="q-card" style={{ padding: '1.35rem', display: 'grid', gap: '0.85rem', fontSize: '0.9rem', color: 'var(--q-text-body)', lineHeight: 1.65 }}>
        <strong style={{ color: 'var(--q-text-heading)', fontSize: '0.96rem' }}>3. Two-Stage Product Authentication &amp; 5-Attempt Limit</strong>
        <div><strong>Original Seller Evidence:</strong> Before packing, sellers upload clear photographs of the actual product, logo/brand/identifying marks, variant/model/size/colour, and condition. These original dispatch photos are preserved permanently for return comparison.</div>
        <div><strong>Authentication 1 — City Admin Verification:</strong> When you submit a return request with full product details and clear photographs (actual product, logo/brand/marks, and current condition), City Admin compares your evidence side by side with the seller&apos;s original dispatch photos. If disapproved, City Admin shares the exact reason and correction instructions so you can update and resubmit.</div>
        <div><strong>Authentication 2 — Delivery Partner Doorstep Verification:</strong> City Admin approval alone does not guarantee collection. At your doorstep, the Delivery Partner physically inspects the product against the original dispatch photos and approved return details (identity, logo/marks, variant/model/size/colour, quantity, condition, packaging/tags/accessories). If a mismatch is found, pickup is refused (<em>Unable to Collect Return</em>) with the specific reason recorded.</div>
        <div><strong>Maximum 5 Online Return Attempts per Product:</strong> Each product in an order allows up to <strong>5 online return attempts</strong> (counting both City Admin disapprovals and doorstep pickup refusals). After 5 unsuccessful online attempts, online return pickup is disabled for that product and you must visit the original seller&apos;s shop for a manual return.</div>
      </section>

      <section className="q-card" style={{ padding: '1.35rem', display: 'grid', gap: '0.85rem', fontSize: '0.9rem', color: 'var(--q-text-body)', lineHeight: 1.65 }}>
        <strong style={{ color: 'var(--q-text-heading)', fontSize: '0.96rem' }}>4. Return Charges &amp; Refund Calculation</strong>
        <div><strong>Return Pickup Charges:</strong> ₹10 up to 3 km, plus ₹5 per started additional kilometre beyond 3 km. Quicky charges a ₹5 commission per return request on customer-fault returns.</div>
        <div><strong>Seller-Fault Returns:</strong> You receive a <strong>100% full eligible product refund</strong> with zero pickup fee deduction. The seller bears the return pickup charge.</div>
        <div><strong>Customer-Fault Returns:</strong> Your refund is calculated as <em>Eligible Product Refund − Return Pickup Fee − ₹5 Quicky commission</em>.</div>
        <div><strong>Direct Return to Shop:</strong> No return pickup fee is charged; refund is based on approved return and fault determination.</div>
      </section>

      <section className="q-card" style={{ padding: '1.35rem', display: 'grid', gap: '0.85rem', fontSize: '0.9rem', color: 'var(--q-text-body)', lineHeight: 1.65 }}>
        <strong style={{ color: 'var(--q-text-heading)', fontSize: '0.96rem' }}>5. Verification Sequence &amp; T+2 Refund Timeline</strong>
        <ol style={{ margin: 0, paddingLeft: '1.2rem', display: 'grid', gap: '0.35rem' }}>
          <li>Submit your return request with complete product details and photographs from <Link to="/orders" style={{ color: 'var(--q-purple)', fontWeight: 700 }}>My Orders</Link>.</li>
          <li><strong>Authentication 1:</strong> City Admin verifies your evidence against the seller&apos;s original dispatch photos, determines responsibility, and approves or disapproves (with correction instructions).</li>
          <li><strong>Authentication 2:</strong> Upon approval, an assigned Quicky Delivery Partner physically verifies the product at your doorstep before collection (1 additional pickup attempt is allowed if unavailable; otherwise the return is cancelled).</li>
          <li>The Delivery Partner returns the verified item to the original seller, and the seller confirms <strong>Received</strong>.</li>
          <li>City Admin completes final verification and approves the refund, and Super Admin executes payout to your saved Bank Account or UPI ID.</li>
        </ol>
        <div><strong>Refund Target:</strong> <strong>T+2 days</strong> after required verification and approval, subject to bank or payment-gateway processing.</div>
        <div><strong>Seller Pickup Failure (Unable to Deliver):</strong> If a seller cannot hand over a confirmed product to our delivery partner, that product is marked <em>Unable to Deliver</em>—prepaid orders initiate a full refund automatically, and no payment is collected on COD or Doorstep UPI for the cancelled order.</div>
      </section>

      <div>
        <Link to="/orders" className="q-btn q-btn-primary">Go to My Orders</Link>
      </div>
    </InfoPageShell>
  );
}
