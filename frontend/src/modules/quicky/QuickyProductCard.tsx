import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Check, Clock, MapPin, Package, ShoppingCart, Store } from 'lucide-react';
import type { Product } from '../../types';
import { resolveProductImageUrl } from '../../api';
import { useAuth } from '../../AuthContext';
import { QuickyButton } from './QuickyPrimitives';

function formatInr(paise: number): string {
  const rupees = paise / 100;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: rupees % 1 === 0 ? 0 : 2,
  }).format(rupees);
}

export interface QuickyProductCardProps {
  product: Product;
  onAddToCart: (product: Product, quantity: number) => void;
}

export function QuickyProductCard({ product, onAddToCart }: QuickyProductCardProps) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [justAdded, setJustAdded] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);

  const imageUrl = !imgFailed && product.imageUrls?.[0] ? resolveProductImageUrl(product.imageUrls[0]) : '';
  const shopName = product.shopName || product.sellerName || 'Local Shop';
  const isShopOpen = product.isShopOpen !== false;
  const totalStock = product.totalStock ?? (product.variants?.length
    ? product.variants.reduce((sum, v) => sum + Math.max(0, v.stock), 0)
    : Math.max(0, product.stock));
  const isOutOfStock = product.isOutOfStock ?? totalStock <= 0;
  const minQty = Math.max(
    1,
    product.effectiveMinQuantity ?? product.minOrderQuantity ?? 1,
    product.pricePaise > 0 && product.pricePaise < 3000 ? Math.ceil(3000 / product.pricePaise) : 1,
  );

  const mrpPaise = product.printedUnitMrpPaise && product.printedUnitMrpPaise > product.pricePaise
    ? product.printedUnitMrpPaise
    : null;
  const discountPct = mrpPaise ? Math.round(((mrpPaise - product.pricePaise) / mrpPaise) * 100) : 0;

  const canPurchase = isShopOpen && !isOutOfStock;

  const handleAdd = () => {
    if (!canPurchase) return;
    // Spec §5: Add to Cart when signed out navigates to full Sign In page (not popup), then returns to intended action
    if (!user) {
      const hasVariants = Boolean(product.variants && product.variants.length > 0);
      navigate('/sign-in', {
        state: {
          from: hasVariants ? `/products/${encodeURIComponent(product.slug)}` : location.pathname + location.search,
          intent: 'add_to_cart',
          productName: product.name,
          ...(!hasVariants ? { pendingCartItem: { product, quantity: minQty } } : {}),
        },
      });
      return;
    }
    if (product.variants && product.variants.length > 0) {
      navigate(`/products/${encodeURIComponent(product.slug)}`);
      return;
    }
    onAddToCart(product, minQty);
    setJustAdded(true);
    window.setTimeout(() => setJustAdded(false), 1600);
  };

  return (
    <article className="q-product-card">
      <Link to={`/products/${encodeURIComponent(product.slug)}`} className="q-product-media" aria-label={product.name}>
        {imageUrl ? (
          <img src={imageUrl} alt={product.name} loading="lazy" onError={() => setImgFailed(true)} />
        ) : (
          <div className="q-media-fallback" aria-hidden="true">
            <Package size={32} />
          </div>
        )}

        {/* Status / Discount overlay pills */}
        <div className="q-media-badges">
          {!isShopOpen ? (
            <span className="q-badge q-badge-closed">
              <Clock size={12} aria-hidden="true" />
              <span>{product.nextOpenTime ? `Closed • Opens ${product.nextOpenTime}` : 'Shop Closed'}</span>
            </span>
          ) : isOutOfStock ? (
            <span className="q-badge q-badge-out_of_stock">Out of Stock</span>
          ) : discountPct >= 5 ? (
            <span className="q-badge q-badge-success">{discountPct}% OFF</span>
          ) : null}
        </div>
      </Link>

      <div className="q-product-body">
        <div className="q-product-shop">
          <Store size={12} aria-hidden="true" style={{ flexShrink: 0, color: 'var(--q-purple)' }} />
          <span className="q-truncate">{shopName}</span>
          {product.distanceKm != null && (
            <span className="q-product-dist">
              <MapPin size={11} aria-hidden="true" />
              {product.distanceKm.toFixed(1)} km
            </span>
          )}
        </div>

        <Link to={`/products/${encodeURIComponent(product.slug)}`} className="q-product-title">
          {product.name}
        </Link>

        <div className="q-product-price-row">
          <span className="q-price">{formatInr(product.pricePaise)}</span>
          {mrpPaise && <span className="q-mrp">{formatInr(mrpPaise)}</span>}
        </div>

        <div className="q-product-meta-row">
          {!isShopOpen ? (
            <span style={{ color: 'var(--q-closed)', fontWeight: 600 }}>Shop closed</span>
          ) : isOutOfStock ? (
            <span style={{ color: 'var(--q-error)', fontWeight: 600 }}>Out of stock</span>
          ) : totalStock <= 5 ? (
            <span style={{ color: 'var(--q-pending)', fontWeight: 600 }}>Only {totalStock} left</span>
          ) : (
            <span style={{ color: 'var(--q-success)', fontWeight: 600 }}>In stock</span>
          )}
          {minQty > 1 && canPurchase && (
            <span style={{ color: 'var(--q-text-muted)' }}>Min qty: {minQty}</span>
          )}
        </div>

        <div style={{ marginTop: 'auto', paddingTop: '0.6rem' }}>
          <QuickyButton
            variant={canPurchase ? 'primary' : 'secondary'}
            size="sm"
            fullWidth
            disabled={!canPurchase}
            onClick={handleAdd}
          >
            {!isShopOpen ? (
              <>
                <Clock size={14} aria-hidden="true" />
                <span>Shop Closed</span>
              </>
            ) : isOutOfStock ? (
              <span>Out of Stock</span>
            ) : justAdded ? (
              <>
                <Check size={14} aria-hidden="true" />
                <span>Added</span>
              </>
            ) : product.variants && product.variants.length > 0 ? (
              <span>Select Option</span>
            ) : (
              <>
                <ShoppingCart size={14} aria-hidden="true" />
                <span>Add to Cart</span>
              </>
            )}
          </QuickyButton>
        </div>
      </div>
    </article>
  );
}
