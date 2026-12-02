import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Clock, MapPin, Store } from 'lucide-react';
import type { PublicShop } from '../../types';
import { resolveProductImageUrl } from '../../api';
import { QuickyStatusBadge } from './QuickyPrimitives';

export function QuickyShopCard({ shop }: { shop: PublicShop }) {
  const [imgFailed, setImgFailed] = useState(false);
  const imageUrl = !imgFailed && shop.imageUrl ? resolveProductImageUrl(shop.imageUrl) : '';
  const initial = (shop.shopName.trim()[0] || 'S').toUpperCase();

  return (
    <article className="q-shop-card">
      <div className="q-shop-card-top">
        <div className="q-shop-avatar" aria-hidden="true">
          {imageUrl ? (
            <img src={imageUrl} alt="" loading="lazy" onError={() => setImgFailed(true)} />
          ) : (
            <span>{initial}</span>
          )}
        </div>
        <div style={{ minWidth: 0, flex: 1 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.4rem', marginBottom: '0.25rem' }}>
            <span className="q-shop-cat">{shop.category}</span>
            {shop.isShopOpen ? (
              <QuickyStatusBadge variant="success" label="Open" />
            ) : (
              <QuickyStatusBadge variant="closed" label="Closed" />
            )}
          </div>
          <h3 className="q-shop-name">{shop.shopName}</h3>
        </div>
      </div>

      <div className="q-shop-meta">
        <span>
          <MapPin size={13} aria-hidden="true" />
          <span className="q-truncate">{shop.locality}, {shop.city}</span>
        </span>
        {shop.distanceKm != null && (
          <strong style={{ color: 'var(--q-purple)', whiteSpace: 'nowrap' }}>
            {shop.distanceKm.toFixed(1)} km
          </strong>
        )}
      </div>

      <div className="q-shop-hours">
        <Clock size={12} aria-hidden="true" />
        <span>
          {shop.isShopOpen
            ? `Hours: ${shop.operatingHoursLabel}`
            : shop.nextOpenTime
              ? `Opens ${shop.nextOpenTime} • Browse only while closed`
              : 'Currently closed • Browse only'}
        </span>
      </div>

      <div className="q-shop-footer">
        <span style={{ fontSize: '0.8rem', color: 'var(--q-text-muted)', display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
          <Store size={13} aria-hidden="true" />
          {shop.productCount} {shop.productCount === 1 ? 'product' : 'products'}
        </span>
        <Link
          to={`/shop?sellerId=${encodeURIComponent(shop.sellerId)}`}
          className="q-btn q-btn-secondary q-btn-sm"
        >
          <span>Explore Shop</span>
          <ArrowRight size={14} aria-hidden="true" />
        </Link>
      </div>
    </article>
  );
}
