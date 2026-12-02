import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import {
  AlertCircle,
  Bell,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Heart,
  Info,
  PackageCheck,
  RotateCcw,
  ShieldCheck,
  ShoppingCart,
  Store,
  Truck,
  X,
  ZoomIn,
} from 'lucide-react';
import { api, resolveProductImageUrl } from '../../api';
import { useAuth } from '../../AuthContext';
import type { Product } from '../../types';
import { QuickyStatePanel, QuickyStatusBadge } from './QuickyPrimitives';
import {
  displayQuickyError,
  formatINR,
  getProductId,
  isCustomerProfileComplete,
} from './quickyFormat';

interface QuickyProductDetailPageProps {
  onAddToCart: (product: Product, quantity: number, variantId?: string) => void;
}

export function QuickyProductDetailPage({ onAddToCart }: QuickyProductDetailPageProps) {
  const { slug } = useParams<{ slug: string }>();
  const { user, reloadUser } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [product, setProduct] = useState<Product | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [activeImgIdx, setActiveImgIdx] = useState(0);
  const [failedImgs, setFailedImgs] = useState<Record<number, boolean>>({});
  const [zoomOpen, setZoomOpen] = useState(false);
  const [selectedVariantId, setSelectedVariantId] = useState<string | undefined>(undefined);
  const [quantity, setQuantity] = useState(1);

  const [cartFeedback, setCartFeedback] = useState('');
  const [notifyLoading, setNotifyLoading] = useState(false);
  const [notifyDone, setNotifyDone] = useState(false);
  const [saveLoading, setSaveLoading] = useState(false);
  const [isSaved, setIsSaved] = useState(false);
  const [actionError, setActionError] = useState('');

  const loadProduct = async () => {
    if (!slug) return;
    setLoading(true);
    setError('');
    try {
      const data = await api.product(slug);
      setProduct(data);
      setActiveImgIdx(0);
      setFailedImgs({});
      const firstInStockVariant = data.variants?.find((v) => v.stock > 0) ?? data.variants?.[0];
      setSelectedVariantId(firstInStockVariant?._id);
      const minQty = Math.max(1, data.effectiveMinQuantity ?? data.minOrderQuantity ?? 1);
      setQuantity(minQty);
    } catch (err) {
      setError(displayQuickyError(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadProduct();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slug]);

  useEffect(() => {
    if (!product || !user?.savedProductIds) return;
    setIsSaved(user.savedProductIds.includes(getProductId(product)));
  }, [product, user?.savedProductIds]);

  const activeVariant = useMemo(() => {
    if (!product?.variants?.length) return undefined;
    return product.variants.find((v) => v._id === selectedVariantId) ?? product.variants[0];
  }, [product, selectedVariantId]);

  const unitPricePaise = activeVariant?.pricePaise ?? product?.pricePaise ?? 0;
  const mrpPaise = product?.printedUnitMrpPaise && product.printedUnitMrpPaise > unitPricePaise
    ? product.printedUnitMrpPaise
    : undefined;
  const discountPct = mrpPaise ? Math.round(((mrpPaise - unitPricePaise) / mrpPaise) * 100) : 0;

  const availableStock = activeVariant ? activeVariant.stock : (product?.stock ?? 0);
  const isShopOpen = product?.isShopOpen !== false;
  const isOutOfStock = availableStock <= 0 || product?.isOutOfStock === true;
  const effectiveMinQty = Math.max(
    1,
    product?.minOrderQuantity ?? 1,
    unitPricePaise > 0 && unitPricePaise < 3000 ? Math.ceil(3000 / unitPricePaise) : 1,
  );
  const canPurchase = isShopOpen && !isOutOfStock;

  useEffect(() => {
    setQuantity((prev) => Math.max(effectiveMinQty, Math.min(Math.max(availableStock, effectiveMinQty), prev)));
  }, [effectiveMinQty, availableStock]);

  const handleAddToCart = () => {
    if (!product || !canPurchase) return;
    setActionError('');
    if (!user) {
      navigate('/sign-in', {
        state: {
          from: location.pathname,
          intent: 'add_to_cart',
          productName: product.name,
          pendingCartItem: {
            product: { ...product, pricePaise: unitPricePaise },
            quantity,
            ...(activeVariant?._id ? { variantId: activeVariant._id } : {}),
          },
        },
      });
      return;
    }
    onAddToCart(product, quantity, activeVariant?._id);
    void api.addCartItem({
      productId: getProductId(product),
      ...(activeVariant?._id ? { variantId: activeVariant._id } : {}),
      quantity,
    }).catch(() => {});
    setCartFeedback(`Added ${quantity} × ${product.name} to your cart.`);
    window.setTimeout(() => setCartFeedback(''), 3500);
  };

  const handleBuyNow = () => {
    if (!product || !canPurchase) return;
    setActionError('');
    const checkoutState = {
      buyNow: {
        product: { ...product, pricePaise: unitPricePaise },
        quantity,
        variantId: activeVariant?._id,
      },
    };
    if (!user) {
      navigate('/sign-in', {
        state: {
          from: '/checkout',
          checkoutState,
          intent: 'buy_now',
          productName: product.name,
        },
      });
      return;
    }
    if (!isCustomerProfileComplete(user)) {
      navigate('/complete-profile', {
        state: {
          onboarding: true,
          requireForPurchase: true,
          from: '/checkout',
          checkoutState,
        },
      });
      return;
    }
    navigate('/checkout', { state: checkoutState });
  };

  const handleNotifyMe = async () => {
    if (!product) return;
    setActionError('');
    if (!user) {
      navigate('/sign-in', {
        state: {
          from: location.pathname,
          intent: 'notify',
          productName: product.name,
        },
      });
      return;
    }
    setNotifyLoading(true);
    try {
      await api.subscribeNotifyMe(getProductId(product), !isShopOpen ? 'closed_shop' : 'out_of_stock');
      setNotifyDone(true);
    } catch (err) {
      setActionError(displayQuickyError(err));
    } finally {
      setNotifyLoading(false);
    }
  };

  const handleToggleSave = async () => {
    if (!product) return;
    setActionError('');
    if (!user) {
      navigate('/sign-in', { state: { from: location.pathname } });
      return;
    }
    setSaveLoading(true);
    try {
      const res = await api.toggleSavedProduct(getProductId(product));
      setIsSaved(res.saved);
      void reloadUser().catch(() => {});
    } catch (err) {
      setActionError(displayQuickyError(err));
    } finally {
      setSaveLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="q-page">
        <div className="q-pdp-grid">
          <div className="q-skeleton" style={{ height: 420, borderRadius: 20 }} />
          <div style={{ display: 'grid', gap: '1rem' }}>
            <div className="q-skeleton" style={{ height: 24, width: '40%' }} />
            <div className="q-skeleton" style={{ height: 44, width: '85%' }} />
            <div className="q-skeleton" style={{ height: 32, width: '35%' }} />
            <div className="q-skeleton" style={{ height: 120 }} />
          </div>
        </div>
      </div>
    );
  }

  if (error || !product) {
    return (
      <div className="q-page-narrow">
        <QuickyStatePanel
          variant="error"
          title="Product not available"
          description={error || 'We could not find this product.'}
          actionLabel="Browse Local Shops"
          onAction={() => navigate('/shop')}
        />
      </div>
    );
  }

  const images = (product.imageUrls ?? []).filter(Boolean).map(resolveProductImageUrl);
  const currentImg = images[activeImgIdx];
  const shopName = product.shopName || product.sellerName || 'Local Quicky Shop';

  const specRows: Array<{ label: string; value: string }> = [
    ...(product.brand ? [{ label: 'Brand', value: product.brand }] : []),
    { label: 'Category', value: product.categoryName || product.category || 'Local Finds' },
    ...(product.subcategoryName ? [{ label: 'Subcategory', value: product.subcategoryName }] : []),
    ...(product.productType ? [{ label: 'Product Type', value: product.productType }] : []),
    ...(activeVariant?.sku || product.masterSku ? [{ label: 'SKU', value: activeVariant?.sku || product.masterSku || '' }] : []),
    ...(product.bestBeforeDate ? [{ label: 'Best Before', value: new Date(product.bestBeforeDate).toLocaleDateString('en-IN') }] : []),
    ...Object.entries(product.specifications ?? {}).map(([k, v]) => ({ label: k, value: String(v) })),
  ];

  return (
    <div className="q-page">
      {/* Fullscreen Image Zoom Lightbox (§6) */}
      {zoomOpen && currentImg && !failedImgs[activeImgIdx] && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Enlarged view of ${product.name}`}
          onClick={() => setZoomOpen(false)}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 9999,
            background: 'rgba(14, 10, 27, 0.88)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '1.25rem',
          }}
        >
          <button
            type="button"
            aria-label="Close zoom view"
            onClick={() => setZoomOpen(false)}
            style={{
              position: 'absolute',
              top: '1rem',
              right: '1rem',
              width: 42,
              height: 42,
              borderRadius: 999,
              border: '1px solid rgba(255,255,255,0.25)',
              background: 'rgba(255,255,255,0.14)',
              color: '#FFFFFF',
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <X size={20} />
          </button>

          {images.length > 1 && (
            <button
              type="button"
              aria-label="Previous image"
              onClick={(e) => { e.stopPropagation(); setActiveImgIdx((idx) => (idx - 1 + images.length) % images.length); }}
              style={{
                position: 'absolute',
                left: '1rem',
                width: 42,
                height: 42,
                borderRadius: 999,
                border: '1px solid rgba(255,255,255,0.25)',
                background: 'rgba(255,255,255,0.14)',
                color: '#FFFFFF',
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <ChevronLeft size={22} />
            </button>
          )}

          <img
            src={currentImg}
            alt={product.name}
            onClick={(e) => e.stopPropagation()}
            style={{ maxWidth: '90vw', maxHeight: '86vh', borderRadius: 16, objectFit: 'contain', boxShadow: '0 24px 64px rgba(0,0,0,0.6)' }}
          />

          {images.length > 1 && (
            <button
              type="button"
              aria-label="Next image"
              onClick={(e) => { e.stopPropagation(); setActiveImgIdx((idx) => (idx + 1) % images.length); }}
              style={{
                position: 'absolute',
                right: '1rem',
                width: 42,
                height: 42,
                borderRadius: 999,
                border: '1px solid rgba(255,255,255,0.25)',
                background: 'rgba(255,255,255,0.14)',
                color: '#FFFFFF',
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <ChevronRight size={22} />
            </button>
          )}
        </div>
      )}

      {/* Breadcrumb (Reference PDF pp. 4–6) */}
      <nav className="q-breadcrumb" aria-label="Breadcrumb">
        <Link to="/shop">Shop</Link>
        <span>/</span>
        <Link to={`/shop?quickyCategory=${encodeURIComponent(product.categoryId || product.category || '')}`}>
          {product.categoryName || product.category || 'Local Market'}
        </Link>
        {product.subcategoryName && (
          <>
            <span>/</span>
            <span style={{ color: 'var(--q-text-heading)', fontWeight: 600 }}>{product.subcategoryName}</span>
          </>
        )}
      </nav>

      <div className="q-pdp-grid">
        {/* Left: Main Image + Thumbnails + Closed/OOS Overlay Pill (PDF pp. 4–6 & 12–13) */}
        <div>
          <div className="q-pdp-stage">
            {currentImg && !failedImgs[activeImgIdx] ? (
              <>
                <img
                  src={currentImg}
                  alt={product.name}
                  style={{ cursor: 'zoom-in' }}
                  onClick={() => setZoomOpen(true)}
                  onError={() => setFailedImgs((prev) => ({ ...prev, [activeImgIdx]: true }))}
                />
                <button
                  type="button"
                  aria-label="Zoom product image"
                  onClick={() => setZoomOpen(true)}
                  style={{
                    position: 'absolute',
                    right: '0.85rem',
                    bottom: '0.85rem',
                    width: 38,
                    height: 38,
                    borderRadius: 999,
                    border: '1px solid var(--q-border)',
                    background: 'var(--q-surface)',
                    color: 'var(--q-text-heading)',
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    boxShadow: '0 4px 12px rgba(0,0,0,0.14)',
                  }}
                >
                  <ZoomIn size={17} />
                </button>
              </>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.5rem', color: 'var(--q-text-muted)' }}>
                <Store size={42} />
                <span style={{ fontSize: '0.88rem', fontWeight: 600 }}>{shopName}</span>
              </div>
            )}

            {(!isShopOpen || isOutOfStock) && (
              <div style={{ position: 'absolute', top: '0.9rem', left: '0.9rem' }}>
                <QuickyStatusBadge
                  variant={!isShopOpen ? 'closed' : 'out_of_stock'}
                  label={
                    !isShopOpen
                      ? product.nextOpenTime
                        ? `Closed • Opens ${product.nextOpenTime}`
                        : 'Shop Closed'
                      : 'Out of Stock'
                  }
                />
              </div>
            )}
          </div>

          {images.length > 1 && (
            <div className="q-pdp-thumbs">
              {images.map((imgUrl, idx) => (
                <button
                  key={`${imgUrl}-${idx}`}
                  type="button"
                  className={`q-pdp-thumb ${idx === activeImgIdx ? 'active' : ''}`}
                  onClick={() => setActiveImgIdx(idx)}
                  aria-label={`View image ${idx + 1}`}
                >
                  {!failedImgs[idx] ? (
                    <img
                      src={imgUrl}
                      alt={`${product.name} preview ${idx + 1}`}
                      onError={() => setFailedImgs((prev) => ({ ...prev, [idx]: true }))}
                    />
                  ) : (
                    <Store size={18} style={{ color: 'var(--q-text-muted)' }} />
                  )}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Right: Product Info, Variants, Stock, Purchase / Notify Me Controls */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.1rem' }}>
          <div>
            <span className="q-eyebrow">
              {product.categoryName || product.category}
              {product.masterSku ? ` • SKU: ${product.masterSku}` : ''}
              {!isShopOpen ? ' • SHOP CLOSED' : ''}
            </span>
            <h1 className="q-display-title" style={{ margin: 0, fontSize: 'clamp(1.65rem, 3vw, 2.35rem)', lineHeight: 1.15 }}>
              {product.name}
            </h1>
          </div>

          {/* Price Block */}
          <div style={{ display: 'flex', alignItems: 'baseline', gap: '0.75rem', flexWrap: 'wrap' }}>
            <span style={{ fontSize: '1.85rem', fontWeight: 800, color: 'var(--q-price-accent)' }}>
              {formatINR(unitPricePaise)}
            </span>
            {mrpPaise && (
              <span style={{ fontSize: '1.05rem', color: 'var(--q-text-muted)', textDecoration: 'line-through' }}>
                {formatINR(mrpPaise)}
              </span>
            )}
            {discountPct > 0 && (
              <QuickyStatusBadge variant="success" label={`${discountPct}% OFF`} />
            )}
          </div>

          {/* Seller / Storefront Attribution */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap', fontSize: '0.88rem', color: 'var(--q-text-body)' }}>
            <Store size={15} style={{ color: 'var(--q-purple)' }} />
            <span>
              Sold by{' '}
              {product.sellerId ? (
                <Link to={`/shops/${product.sellerId}`} style={{ fontWeight: 700, color: 'var(--q-purple)', textDecoration: 'underline', textUnderlineOffset: 3 }}>
                  {shopName}
                </Link>
              ) : (
                <strong>{shopName}</strong>
              )}
              {product.shopLocality ? ` • ${product.shopLocality}` : ''}
              {typeof product.distanceKm === 'number' ? ` (~${product.distanceKm.toFixed(1)} km)` : ''}
            </span>
            {product.sellerId && (
              <Link to={`/shops/${product.sellerId}`} style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--q-purple)', marginLeft: '0.25rem' }}>
                Visit storefront →
              </Link>
            )}
          </div>

          {/* Variant Selector Pills (still selectable when closed so customer can inspect specs, PDF pp. 12–13) */}
          {product.variants && product.variants.length > 0 && (
            <div className="q-card" style={{ padding: '0.95rem 1.05rem', boxShadow: 'none' }}>
              <div style={{ fontSize: '0.74rem', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--q-text-muted)', marginBottom: '0.6rem' }}>
                Select Option / Variant
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.55rem' }}>
                {product.variants.map((variant) => {
                  const label = Object.values(variant.attributes ?? {}).join(' / ') || variant.sku || 'Standard';
                  const selected = variant._id === activeVariant?._id;
                  return (
                    <button
                      key={variant._id}
                      type="button"
                      className={`q-variant-pill ${selected ? 'active' : ''}`}
                      onClick={() => setSelectedVariantId(variant._id)}
                    >
                      <span>{label}</span>
                      {typeof variant.pricePaise === 'number' && variant.pricePaise !== product.pricePaise && (
                        <span style={{ marginLeft: '0.35rem', opacity: 0.85 }}>{formatINR(variant.pricePaise)}</span>
                      )}
                      {variant.stock <= 0 && <span style={{ marginLeft: '0.3rem', color: 'var(--q-error)' }}>(OOS)</span>}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Stock / Closed Shop Status Line */}
          {canPurchase ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', color: 'var(--q-success)', fontSize: '0.88rem', fontWeight: 700 }}>
              <CheckCircle2 size={16} />
              <span>
                In Stock ({availableStock} {availableStock === 1 ? 'unit' : 'units'} ready)
              </span>
            </div>
          ) : (
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', color: 'var(--q-closed)', fontSize: '0.88rem', fontWeight: 700 }}>
              <Info size={16} />
              <span>
                {!isShopOpen
                  ? `Shop closed${product.nextOpenTime ? ` • Opens at ${product.nextOpenTime}` : ''} (Save or get notified when open)`
                  : 'Currently out of stock • Get notified as soon as this shop restocks'}
              </span>
            </div>
          )}

          {/* ₹30 Minimum Line Subtotal Notice (Spec §5) */}
          {effectiveMinQty > 1 && canPurchase && (
            <div className="q-alert q-alert-brand" style={{ padding: '0.65rem 0.9rem', fontSize: '0.82rem' }}>
              <Info size={16} style={{ flexShrink: 0, marginTop: 1 }} />
              <span>
                Minimum order for this item is <strong>{effectiveMinQty} units</strong> (to meet Quicky’s ₹30 minimum per product line).
              </span>
            </div>
          )}

          {/* Action Row: Open -> Stepper + Add to Cart + Buy Now; Closed/OOS -> Disabled status + Notify Me + Save */}
          {canPurchase ? (
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.75rem' }}>
              <div className="q-stepper" aria-label="Quantity selector">
                <button
                  type="button"
                  aria-label="Decrease quantity"
                  disabled={quantity <= effectiveMinQty}
                  onClick={() => setQuantity((q) => Math.max(effectiveMinQty, q - 1))}
                >
                  −
                </button>
                <span>{quantity}</span>
                <button
                  type="button"
                  aria-label="Increase quantity"
                  disabled={quantity >= Math.min(99, availableStock)}
                  onClick={() => setQuantity((q) => Math.min(Math.min(99, availableStock), q + 1))}
                >
                  +
                </button>
              </div>

              <button
                type="button"
                className="q-btn q-btn-primary q-btn-lg"
                style={{ flex: '1 1 160px' }}
                onClick={handleAddToCart}
              >
                <ShoppingCart size={17} />
                <span>Add to cart</span>
              </button>

              <button
                type="button"
                className="q-btn q-btn-secondary q-btn-lg"
                style={{ flex: '1 1 130px' }}
                onClick={handleBuyNow}
              >
                Buy now
              </button>

              <button
                type="button"
                className="q-icon-btn"
                style={{ width: 44, height: 44 }}
                aria-label={isSaved ? 'Remove from saved items' : 'Save item'}
                disabled={saveLoading}
                onClick={() => void handleToggleSave()}
              >
                <Heart size={18} fill={isSaved ? 'var(--q-purple)' : 'none'} color={isSaved ? 'var(--q-purple)' : 'currentColor'} />
              </button>
            </div>
          ) : (
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.7rem' }}>
              <div className="q-stepper" aria-disabled="true" style={{ opacity: 0.5 }}>
                <button type="button" disabled>−</button>
                <span>{quantity}</span>
                <button type="button" disabled>+</button>
              </div>

              <button type="button" className="q-btn q-btn-secondary q-btn-lg" disabled>
                <Clock size={16} />
                <span>
                  {!isShopOpen
                    ? product.nextOpenTime
                      ? `Closed (Opens ${product.nextOpenTime})`
                      : 'Shop Closed'
                    : 'Out of Stock'}
                </span>
              </button>

              <button
                type="button"
                className="q-btn q-btn-primary q-btn-lg"
                disabled={notifyLoading || notifyDone}
                onClick={() => void handleNotifyMe()}
              >
                <Bell size={16} />
                <span>{notifyDone ? 'Notification Set ✓' : notifyLoading ? 'Saving…' : 'Notify Me'}</span>
              </button>

              <button
                type="button"
                className="q-btn q-btn-secondary q-btn-lg"
                disabled={saveLoading}
                onClick={() => void handleToggleSave()}
              >
                <Heart size={16} fill={isSaved ? 'var(--q-purple)' : 'none'} color={isSaved ? 'var(--q-purple)' : 'currentColor'} />
                <span>{isSaved ? 'Saved' : 'Save'}</span>
              </button>
            </div>
          )}

          {cartFeedback && (
            <div className="q-alert q-alert-success" role="status">
              <CheckCircle2 size={18} style={{ flexShrink: 0, marginTop: 1 }} />
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flex: 1, gap: '0.75rem', flexWrap: 'wrap' }}>
                <span>{cartFeedback}</span>
                <Link to="/cart" style={{ fontWeight: 800, color: 'inherit', textDecoration: 'underline' }}>
                  View Cart →
                </Link>
              </div>
            </div>
          )}

          {actionError && (
            <div className="q-alert q-alert-error" role="alert">
              <AlertCircle size={18} style={{ flexShrink: 0, marginTop: 1 }} />
              <span>{actionError}</span>
            </div>
          )}

          {/* Warm Amber Closed Shop Operating Hours Banner (PDF pp. 12–13) */}
          {!isShopOpen && (
            <div className="q-alert q-alert-warning">
              <Clock size={18} style={{ flexShrink: 0, marginTop: 2 }} />
              <div>
                <strong>Shop is currently closed:</strong>{' '}
                {product.operatingHoursLabel ? `Operating hours ${product.operatingHoursLabel}. ` : ''}
                You can browse full specifications, save this product, and get notified as soon as the shop opens.
              </div>
            </div>
          )}

          {/* Description & Product Details / Specifications Card (PDF pp. 4–6 & 12–13) */}
          <div className="q-card" style={{ padding: '1.2rem 1.3rem', boxShadow: 'none' }}>
            <div style={{ fontSize: '0.76rem', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--q-text-muted)', marginBottom: '0.75rem' }}>
              Product Details & Specifications
            </div>
            {product.description && (
              <p style={{ margin: '0 0 1rem', fontSize: '0.9rem', lineHeight: 1.6, color: 'var(--q-text-body)' }}>
                {product.description}
              </p>
            )}
            <div className="q-spec-grid">
              {specRows.map((row) => (
                <div key={row.label} style={{ borderTop: '1px solid var(--q-border)', paddingTop: '0.55rem' }}>
                  <div style={{ fontSize: '0.74rem', color: 'var(--q-text-muted)', fontWeight: 600 }}>{row.label}</div>
                  <div style={{ fontSize: '0.88rem', color: 'var(--q-text-heading)', fontWeight: 700, marginTop: '0.15rem' }}>{row.value}</div>
                </div>
              ))}
            </div>
          </div>

          {/* Delivery & Trust Highlights */}
          <div style={{ display: 'grid', gap: '0.5rem', fontSize: '0.84rem', color: 'var(--q-text-body)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <Truck size={15} style={{ color: 'var(--q-purple)' }} />
              <span>Combined local delivery across multiple nearby shops in one order</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <PackageCheck size={15} style={{ color: 'var(--q-purple)' }} />
              <span>Doorstep delivery verification & transparent return review</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <RotateCcw size={15} style={{ color: 'var(--q-purple)' }} />
              <span>
                Seller-wise return requests with photo verification &amp; full-quantity line rule ·{' '}
                <Link to="/returns-policy" style={{ color: 'var(--q-purple)', fontWeight: 700 }}>Return Policy</Link>
              </span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <ShieldCheck size={15} style={{ color: 'var(--q-purple)' }} />
              <span>Pay Online (UPI/Cards/NetBanking), Cash on Delivery, or Doorstep UPI</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
