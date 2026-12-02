import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { Bell, ChevronDown, Globe, HelpCircle, MapPin, Menu, Package, Search, ShoppingCart, Store, User as UserIcon, X } from 'lucide-react';
import { useAuth } from '../../AuthContext';
import { useBazaar } from '../bazaar/BazaarContext';
import { QuickyLogo } from './QuickyLogo';
import { QuickyThemeToggle } from './QuickyPrimitives';
import { QUICKY_MORE_CATEGORIES, QUICKY_PRIMARY_CATEGORIES } from './quickyCategories';

interface QuickyHeaderProps {
  theme: string;
  setTheme: (value: string) => void;
  cartCount: number;
}

export function QuickyHeader({ theme, setTheme, cartCount }: QuickyHeaderProps) {
  const { user } = useAuth();
  const { selectedLocality, setSelectedLocality, searchScope, setSearchScope, localities } = useBazaar();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();

  const [query, setQuery] = useState(() => searchParams.get('q') || '');
  const [moreOpen, setMoreOpen] = useState(false);
  const [localityOpen, setLocalityOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const moreRef = useRef<HTMLDivElement>(null);
  const localityRef = useRef<HTMLDivElement>(null);

  const activeCategory = searchParams.get('quickyCategory') || '';

  useEffect(() => {
    setQuery(searchParams.get('q') || '');
  }, [searchParams]);

  useEffect(() => {
    setMobileMenuOpen(false);
  }, [location.pathname, location.search]);

  useEffect(() => {
    function handleOutsideClick(e: MouseEvent) {
      if (moreRef.current && !moreRef.current.contains(e.target as Node)) setMoreOpen(false);
      if (localityRef.current && !localityRef.current.contains(e.target as Node)) setLocalityOpen(false);
    }
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  const handleSearch = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = query.trim();
    const params = new URLSearchParams();
    if (trimmed) params.set('q', trimmed);
    if (activeCategory) params.set('quickyCategory', activeCategory);
    navigate(`/shop${params.toString() ? `?${params.toString()}` : ''}`);
  };

  const handleCategoryClick = (categoryId: string) => {
    setMoreOpen(false);
    setMobileMenuOpen(false);
    const params = new URLSearchParams();
    params.set('quickyCategory', categoryId);
    if (query.trim()) params.set('q', query.trim());
    navigate(`/shop?${params.toString()}`);
  };

  const toggleScope = () => {
    setSearchScope(searchScope === 'entire_damoh' ? 'my_area' : 'entire_damoh');
  };

  const isEntireCity = searchScope === 'entire_damoh';
  const accountDestination = !user
    ? '/sign-in'
    : user.role === 'super_admin'
      ? '/super-admin'
      : user.role === 'city_admin'
        ? '/city-admin'
        : user.role === 'seller'
          ? '/seller'
          : user.role === 'delivery_partner'
            ? '/delivery-partner'
            : '/account';

  return (
    <header className="q-header" role="banner">
      <div className="q-header-inner">
        <div className="q-header-top">
          {/* Mobile Hamburger Menu Button + Official Quicky Logo (§3) */}
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', flexShrink: 0 }}>
            <button
              type="button"
              className="q-icon-btn q-mobile-menu-btn"
              aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              aria-expanded={mobileMenuOpen}
              onClick={() => setMobileMenuOpen((v) => !v)}
            >
              {mobileMenuOpen ? <X size={18} aria-hidden="true" /> : <Menu size={18} aria-hidden="true" />}
            </button>
            <Link to="/" aria-label="Quicky Home" style={{ display: 'inline-flex', alignItems: 'center', textDecoration: 'none', flexShrink: 0 }}>
              <QuickyLogo theme={theme} height={32} />
            </Link>
          </div>

          {/* Desktop Inline Categories */}
          <nav className="q-nav-desktop" aria-label="Primary categories">
            {QUICKY_PRIMARY_CATEGORIES.map((cat) => (
              <button
                key={cat.id}
                type="button"
                className={`q-nav-link ${activeCategory === cat.id ? 'active' : ''}`}
                onClick={() => handleCategoryClick(cat.id)}
              >
                {cat.label}
              </button>
            ))}
            <div ref={moreRef} style={{ position: 'relative' }}>
              <button
                type="button"
                className={`q-nav-link ${QUICKY_MORE_CATEGORIES.some((c) => c.id === activeCategory) ? 'active' : ''}`}
                aria-expanded={moreOpen}
                aria-haspopup="menu"
                onClick={() => setMoreOpen((v) => !v)}
              >
                More <ChevronDown size={15} aria-hidden="true" />
              </button>
              {moreOpen && (
                <div className="q-dropdown-menu" role="menu">
                  {QUICKY_MORE_CATEGORIES.map((cat) => (
                    <button
                      key={cat.id}
                      type="button"
                      role="menuitem"
                      className="q-dropdown-item"
                      onClick={() => handleCategoryClick(cat.id)}
                    >
                      <span>{cat.label}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </nav>

          {/* Location Scope Pill */}
          <div ref={localityRef} style={{ position: 'relative' }}>
            <button
              type="button"
              className={`q-scope-pill ${isEntireCity ? 'entire-city' : ''}`}
              onClick={toggleScope}
              onContextMenu={(e) => {
                e.preventDefault();
                setLocalityOpen((v) => !v);
              }}
              title="Click to switch between My Area (your locality) and Entire City"
              aria-label={isEntireCity ? 'Search in entire city — click to switch to your locality' : `Search in ${selectedLocality.name} — click to switch to entire city`}
            >
              {isEntireCity ? (
                <>
                  <Globe size={13} aria-hidden="true" style={{ flexShrink: 0 }} />
                  <span className="q-scope-label-full">Search in entire city</span>
                  <span className="q-scope-label-short">Entire City</span>
                </>
              ) : (
                <>
                  <MapPin size={13} aria-hidden="true" style={{ color: 'var(--q-purple)', flexShrink: 0 }} />
                  <span className="q-scope-label-full">Search in your locality</span>
                  <span className="q-scope-label-short">My Area</span>
                </>
              )}
            </button>
            {!isEntireCity && (
              <button
                type="button"
                onClick={() => setLocalityOpen((v) => !v)}
                aria-label="Choose locality"
                title={`Current locality: ${selectedLocality.name}`}
                style={{
                  marginLeft: '0.2rem',
                  border: 'none',
                  background: 'transparent',
                  color: 'var(--q-text-muted)',
                  cursor: 'pointer',
                  padding: '0.15rem',
                  verticalAlign: 'middle',
                }}
              >
                <ChevronDown size={14} />
              </button>
            )}
            {localityOpen && (
              <div className="q-dropdown-menu" style={{ minWidth: 230, maxHeight: 280, overflowY: 'auto' }} role="menu">
                <div style={{ padding: '0.4rem 0.65rem', fontSize: '0.72rem', fontWeight: 700, color: 'var(--q-text-muted)', textTransform: 'uppercase' }}>
                  Select Locality
                </div>
                {localities.map((loc) => (
                  <button
                    key={loc.id}
                    type="button"
                    role="menuitem"
                    className="q-dropdown-item"
                    onClick={() => {
                      setSelectedLocality(loc);
                      setSearchScope('my_area');
                      setLocalityOpen(false);
                    }}
                    style={loc.id === selectedLocality.id ? { background: 'var(--q-purple-soft)', color: 'var(--q-purple)' } : undefined}
                  >
                    <span>{loc.name}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Desktop Search Bar */}
          <form className="q-search-form q-search-desktop" onSubmit={handleSearch} role="search">
            <Search size={16} style={{ color: 'var(--q-text-muted)', flexShrink: 0 }} aria-hidden="true" />
            <input
              type="search"
              className="q-search-input"
              placeholder="Search products, brands, shops..."
              aria-label="Search products, categories, brands, or shops"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </form>

          {/* Right Action Controls */}
          <div className="q-header-actions">
            <QuickyThemeToggle theme={theme} onChange={(next) => setTheme(next)} />

            <Link
              to="/cart"
              className="q-icon-btn"
              aria-label={`Shopping cart with ${cartCount} items`}
              title="Shopping Cart"
            >
              <ShoppingCart size={18} aria-hidden="true" />
              {cartCount > 0 && <span className="q-cart-badge">{cartCount}</span>}
            </Link>

            {user ? (
              <Link
                to={accountDestination}
                className="q-icon-btn"
                aria-label="My Profile"
                title={user.name || 'My Profile'}
                style={{
                  background: 'var(--q-purple-soft)',
                  borderColor: 'var(--q-purple)',
                  color: 'var(--q-purple)',
                  fontWeight: 800,
                  fontSize: '0.82rem',
                }}
              >
                {(user.name?.trim()?.[0] || 'U').toUpperCase()}
              </Link>
            ) : (
              <Link
                to="/sign-in"
                state={{ from: location.pathname + location.search }}
                className="q-btn q-btn-secondary q-btn-sm"
                aria-label="Sign In"
              >
                <UserIcon size={15} aria-hidden="true" />
                <span>Sign In</span>
              </Link>
            )}
          </div>
        </div>

        {/* Mobile Search Bar */}
        <form className="q-search-form q-search-mobile" onSubmit={handleSearch} role="search">
          <Search size={16} style={{ color: 'var(--q-text-muted)', flexShrink: 0 }} aria-hidden="true" />
          <input
            type="search"
            className="q-search-input"
            placeholder="Search products, brands, shops..."
            aria-label="Search products, categories, brands, or shops"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </form>

        {/* Mobile Category Pills */}
        <div className="q-mobile-cats" role="navigation" aria-label="Categories">
          {QUICKY_PRIMARY_CATEGORIES.map((cat) => (
            <button
              key={cat.id}
              type="button"
              className={`q-cat-chip ${activeCategory === cat.id ? 'active' : ''}`}
              onClick={() => handleCategoryClick(cat.id)}
            >
              {cat.label}
            </button>
          ))}
          {QUICKY_MORE_CATEGORIES.map((cat) => (
            <button
              key={cat.id}
              type="button"
              className={`q-cat-chip ${activeCategory === cat.id ? 'active' : ''}`}
              onClick={() => handleCategoryClick(cat.id)}
            >
              {cat.label}
            </button>
          ))}
        </div>

        {/* Mobile / Tablet Expandable Navigation Drawer (§3) */}
        {mobileMenuOpen && (
          <nav className="q-mobile-drawer" aria-label="Mobile menu">
            <div style={{ display: 'grid', gap: '0.6rem', paddingBottom: '0.8rem', borderBottom: '1px solid var(--q-border)' }}>
              <div style={{ fontSize: '0.72rem', fontWeight: 800, textTransform: 'uppercase', color: 'var(--q-text-muted)' }}>
                Browsing Scope
              </div>
              <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className={`q-btn q-btn-sm ${!isEntireCity ? 'q-btn-primary' : 'q-btn-secondary'}`}
                  onClick={() => setSearchScope('my_area')}
                >
                  <MapPin size={13} /> My Area ({selectedLocality.name})
                </button>
                <button
                  type="button"
                  className={`q-btn q-btn-sm ${isEntireCity ? 'q-btn-primary' : 'q-btn-secondary'}`}
                  onClick={() => setSearchScope('entire_damoh')}
                >
                  <Globe size={13} /> Entire City
                </button>
              </div>
              {!isEntireCity && localities.length > 0 && (
                <select
                  aria-label="Choose locality"
                  className="q-select"
                  style={{ padding: '0.45rem 0.7rem', fontSize: '0.84rem' }}
                  value={selectedLocality.id}
                  onChange={(e) => {
                    const found = localities.find((l) => l.id === e.target.value);
                    if (found) setSelectedLocality(found);
                  }}
                >
                  {localities.map((loc) => (
                    <option key={loc.id} value={loc.id}>{loc.name}</option>
                  ))}
                </select>
              )}
            </div>

            <div style={{ display: 'grid', gap: '0.35rem', padding: '0.75rem 0', borderBottom: '1px solid var(--q-border)' }}>
              <div style={{ fontSize: '0.72rem', fontWeight: 800, textTransform: 'uppercase', color: 'var(--q-text-muted)', marginBottom: '0.2rem' }}>
                Categories
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '0.35rem' }}>
                {[...QUICKY_PRIMARY_CATEGORIES, ...QUICKY_MORE_CATEGORIES].map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    className="q-dropdown-item"
                    onClick={() => handleCategoryClick(cat.id)}
                  >
                    {cat.label}
                  </button>
                ))}
              </div>
            </div>

            <div style={{ display: 'grid', gap: '0.25rem', paddingTop: '0.65rem' }}>
              <Link to="/orders" className="q-dropdown-item" style={{ textDecoration: 'none' }}>
                <Package size={15} /> My Orders &amp; Tracking
              </Link>
              <Link to="/notifications" className="q-dropdown-item" style={{ textDecoration: 'none' }}>
                <Bell size={15} /> Notifications
              </Link>
              <Link to="/help" className="q-dropdown-item" style={{ textDecoration: 'none' }}>
                <HelpCircle size={15} /> Help, FAQs &amp; Support
              </Link>
              <Link to="/seller/apply" className="q-dropdown-item" style={{ textDecoration: 'none', color: 'var(--q-purple)' }}>
                <Store size={15} /> Local Shopkeeper? Sell on Quicky
              </Link>
            </div>
          </nav>
        )}
      </div>
    </header>
  );
}
