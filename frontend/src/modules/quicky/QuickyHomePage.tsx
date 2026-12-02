import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Check, Package } from 'lucide-react';
import { api, resolveProductImageUrl } from '../../api';
import { useAuth } from '../../AuthContext';
import type { Product } from '../../types';
import { useBazaar } from '../bazaar/BazaarContext';
import { QuickyStatePanel } from './QuickyPrimitives';

interface QuickyHomePageProps {
  onAddToCart: (product: Product, quantity: number) => void;
  theme?: string;
}

function HeroCompactProductCard({
  product,
  onAddToCart,
}: {
  product: Product;
  onAddToCart: (product: Product, quantity: number) => void;
}) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [imgFailed, setImgFailed] = useState(false);
  const [added, setAdded] = useState(false);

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
  const canPurchase = isShopOpen && !isOutOfStock;

  const rupees = (product.pricePaise ?? 0) / 100;
  const priceLabel = `INR ₹${rupees % 1 === 0 ? rupees.toLocaleString('en-IN') : rupees.toFixed(2)}`;

  const handleAdd = () => {
    if (!canPurchase) return;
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
    setAdded(true);
    window.setTimeout(() => setAdded(false), 1500);
  };

  return (
    <article className="q-mini-card">
      <Link to={`/products/${encodeURIComponent(product.slug)}`} className="q-mini-media" aria-label={product.name}>
        {imageUrl ? (
          <img src={imageUrl} alt={product.name} loading="lazy" onError={() => setImgFailed(true)} />
        ) : (
          <Package size={24} style={{ color: 'var(--q-text-muted)' }} />
        )}
      </Link>
      <Link to={`/products/${encodeURIComponent(product.slug)}`} className="q-mini-title" title={product.name}>
        {product.name}
      </Link>
      <div className="q-mini-shop" title={shopName}>{shopName}</div>
      <div className="q-mini-price">{priceLabel}</div>
      {canPurchase ? (
        <button
          type="button"
          className="q-btn q-btn-primary q-btn-sm q-btn-full"
          style={{ padding: '0.38rem 0.5rem', fontSize: '0.73rem' }}
          onClick={handleAdd}
        >
          {added ? <><Check size={12} /> Added</> : 'Add to Cart'}
        </button>
      ) : (
        <Link
          to={`/products/${encodeURIComponent(product.slug)}`}
          className="q-btn q-btn-secondary q-btn-sm q-btn-full"
          style={{ padding: '0.38rem 0.5rem', fontSize: '0.71rem', opacity: 0.72 }}
        >
          {!isShopOpen ? 'Closed' : 'Out of Stock'}
        </Link>
      )}
    </article>
  );
}

export function QuickyHomePage({ onAddToCart }: QuickyHomePageProps) {
  const { selectedLocality, searchScope, setSearchScope } = useBazaar();
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const isEntireCity = searchScope === 'entire_damoh';
  const browseMode = isEntireCity ? 'entire_city' : 'my_area';

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    const params = new URLSearchParams({
      page: '1',
      limit: '16',
      sort: 'nearby',
      browseMode,
      locality: selectedLocality.name,
      lat: String(selectedLocality.lat),
      lng: String(selectedLocality.lng),
    });
    api.products(params)
      .then((page) => { if (active) setProducts(page.data ?? []); })
      .catch((err) => { if (active) setError(err instanceof Error ? err.message : 'Could not load products.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [browseMode, selectedLocality]);

  return (
    <div>
      {/* 1. Hero Section — Exact Match to Provided UI Reference (PDF pp. 2–3) */}
      <section className="q-hero" aria-label="Welcome to Quicky">
        <div className="q-container">
          <div className="q-hero-grid">
            <div>
              <h1 className="q-hero-title">
                Welcome to Quicky: Your Local Market, Delivered to Your Doorstep
              </h1>

              <p className="q-hero-desc">
                Discover authentic products, daily essentials, and unique finds from trusted neighborhood shops near you.
              </p>

              <div className="q-hero-actions">
                <Link
                  to="/shop"
                  className="q-btn q-btn-primary q-btn-lg"
                  style={{ padding: '0.72rem 1.85rem', letterSpacing: '0.03em' }}
                >
                  <span>SHOP NOW</span>
                </Link>
              </div>

              <div className="q-hero-meta">
                <span>— Bringing your local market directly to your mobile</span>
                <span>
                  Local Shopkeeper? <Link to="/seller/apply">Sell on Quicky</Link>
                </span>
              </div>
            </div>

            <div className="q-hero-visual">
              <div className="q-hero-frame">
                <img
                  src="/images/quicky-hero-light.png"
                  alt="Traditional folded fabrics, decorative pottery, handmade craft objects, and baskets on Quicky"
                />
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 2. Product Strip Directly Beneath Hero — Exact Match to Provided UI Reference (PDF pp. 2–3) */}
      <section className="q-hero-strip-wrap" aria-label="Local marketplace products">
        <div className="q-container">
          {loading ? (
            <div className="q-hero-strip">
              {Array.from({ length: 8 }).map((_, i) => (
                <div key={i} className="q-mini-card">
                  <div className="q-skeleton" style={{ aspectRatio: '1 / 1', borderRadius: 10 }} />
                  <div className="q-skeleton" style={{ height: 14, width: '80%' }} />
                  <div className="q-skeleton" style={{ height: 11, width: '55%' }} />
                  <div className="q-skeleton" style={{ height: 28, borderRadius: 999 }} />
                </div>
              ))}
            </div>
          ) : error ? (
            <QuickyStatePanel
              kind="error"
              title="Could not load local products"
              description={error}
            />
          ) : products.length === 0 ? (
            <QuickyStatePanel
              kind="empty"
              title="No products in this locality yet"
              description={!isEntireCity ? `Switch to Entire City to browse shops across the whole city.` : 'Approved local shop products will appear here.'}
              actionLabel={!isEntireCity ? 'Search in entire city' : undefined}
              onAction={!isEntireCity ? () => setSearchScope('entire_damoh') : undefined}
            />
          ) : (
            <div className="q-hero-strip">
              {products.map((product) => (
                <HeroCompactProductCard
                  key={product._id || product.slug}
                  product={product}
                  onAddToCart={onAddToCart}
                />
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
