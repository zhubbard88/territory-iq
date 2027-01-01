'use client';

import React, { useMemo, useState } from 'react';
import { Building2, Check, Loader2, MapPin, Search, Sparkles, X } from 'lucide-react';
import { MedTechProduct } from '@/lib/types';
import { getCategories, getCompanies } from '@/lib/productRepository';
import { formatMoney } from '@/lib/territoryMath';

const QUICK_TERRITORIES = [
  'Waco down to the Valley, TX',
  'Dallas–Fort Worth, TX',
  'Greater Houston, TX',
  'Phoenix Metro, AZ',
  'South Florida (Miami–Palm Beach)',
  'Denver & Front Range, CO',
  'Chicagoland, IL',
  'Atlanta Metro, GA',
  'San Francisco Bay Area, CA',
];

interface ProductRepositoryModalProps {
  isOpen: boolean;
  onClose: () => void;
  products: MedTechProduct[];
  selectedProduct: MedTechProduct;
  currentTerritoryLabel: string;
  isBuilding: boolean;
  buildError: string | null;
  onAddCustomProduct: (product: MedTechProduct) => void;
  onBuildTerritory: (product: MedTechProduct, geographyQuery: string) => void;
}

export default function ProductRepositoryModal({
  isOpen,
  onClose,
  products,
  selectedProduct,
  currentTerritoryLabel,
  isBuilding,
  buildError,
  onAddCustomProduct,
  onBuildTerritory,
}: ProductRepositoryModalProps) {
  const [search, setSearch] = useState('');
  const [selectedCompany, setSelectedCompany] = useState<string>('All');
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [pickedProduct, setPickedProduct] = useState<MedTechProduct>(selectedProduct);
  const [geoQuery, setGeoQuery] = useState<string>(currentTerritoryLabel || 'Waco down to the Valley, TX');

  // AI Custom Product lookup state
  const [showAiAdd, setShowAiAdd] = useState(false);
  const [aiProductInput, setAiProductInput] = useState('');
  const [aiCompanyInput, setAiCompanyInput] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

  const companies = useMemo(() => ['All', ...getCompanies(products)], [products]);
  const categories = useMemo(() => ['All', ...getCategories(products)], [products]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter(p => {
      if (selectedCompany !== 'All' && p.company !== selectedCompany) return false;
      if (selectedCategory !== 'All' && p.category !== selectedCategory) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.company.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        p.subcategory.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q) ||
        p.cptCodes.some(c => c.code.toLowerCase().includes(q) || c.label.toLowerCase().includes(q))
      );
    });
  }, [products, search, selectedCompany, selectedCategory]);

  if (!isOpen) return null;

  const handleAiLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!aiProductInput.trim()) return;
    setAiLoading(true);
    setAiError(null);
    try {
      const params = new URLSearchParams({
        query: aiProductInput.trim(),
        company: aiCompanyInput.trim(),
      });
      const res = await fetch(`/api/products/lookup?${params.toString()}`);
      const data = await res.json();
      if (!res.ok || !data.product) {
        setAiError(data.error || 'Could not resolve product.');
      } else {
        onAddCustomProduct(data.product);
        setPickedProduct(data.product);
        setShowAiAdd(false);
        setAiProductInput('');
        setAiCompanyInput('');
      }
    } catch {
      setAiError('Network error resolving product.');
    } finally {
      setAiLoading(false);
    }
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="MedTech Product Repository">
      <div className="modal-sheet">
        {/* Header */}
        <div className="modal-header">
          <div>
            <div className="eyebrow">Step 1 &amp; 2 · MedTech Product Repository</div>
            <h2 style={{ margin: '2px 0 0', fontSize: 20, fontWeight: 700, letterSpacing: '-0.025em' }}>
              Choose Product &amp; Territory
            </h2>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <button
              type="button"
              className="btn-chip"
              onClick={() => setShowAiAdd(v => !v)}
              style={{ color: 'var(--accent-blue)', borderColor: 'rgba(0,113,227,0.3)' }}
            >
              <Sparkles size={13} />
              {showAiAdd ? 'Close AI Lookup' : 'Add Any Product with AI'}
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              style={{
                width: 32,
                height: 32,
                borderRadius: '50%',
                border: '1px solid var(--border-hairline)',
                background: 'var(--bg-inset)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
                color: 'var(--text-secondary)',
              }}
            >
              <X size={16} />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="modal-body">
          {/* AI Any-Product Resolver Panel */}
          {showAiAdd && (
            <form onSubmit={handleAiLookup} className="ai-banner">
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                <div style={{ fontWeight: 700, fontSize: 13.5, display: 'flex', alignItems: 'center', gap: 6 }}>
                  <Sparkles size={15} color="var(--accent-blue)" />
                  AI Product-to-CPT Resolver
                </div>
                <span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                  Auto-maps any medical device to CMS CPT/DRG codes &amp; competitors
                </span>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1.5fr 1fr auto', gap: 8 }}>
                <input
                  className="apple-input"
                  value={aiProductInput}
                  onChange={e => setAiProductInput(e.target.value)}
                  placeholder="Product name (e.g., AtriClip, Aquablation, Axonics SNM, Tendyne)"
                  required
                />
                <input
                  className="apple-input"
                  value={aiCompanyInput}
                  onChange={e => setAiCompanyInput(e.target.value)}
                  placeholder="Company (optional)"
                />
                <button type="submit" className="btn-primary" disabled={aiLoading}>
                  {aiLoading ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />}
                  {aiLoading ? 'Resolving...' : 'Resolve & Add'}
                </button>
              </div>
              {aiError && <div style={{ fontSize: 12, color: 'var(--accent-red)' }}>{aiError}</div>}
            </form>
          )}

          {/* Search Bar */}
          <div className="search-box">
            <Search size={16} className="search-icon" />
            <input
              id="product-repo-search"
              type="text"
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Search by company, category, product, or CPT code (e.g. Edwards, FARAPULSE, Mako, 33418)..."
            />
          </div>

          {/* Company Filter Pills */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div className="filter-scroll">
              <Building2 size={13} style={{ color: 'var(--text-tertiary)', flexShrink: 0 }} />
              {companies.map(c => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setSelectedCompany(c)}
                  className={`btn-chip${selectedCompany === c ? ' active' : ''}`}
                  style={{ flexShrink: 0 }}
                >
                  {c}
                </button>
              ))}
            </div>

            {/* Category Filter Pills */}
            <div className="filter-scroll">
              {categories.map(cat => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setSelectedCategory(cat)}
                  className={`btn-chip${selectedCategory === cat ? ' active' : ''}`}
                  style={{ flexShrink: 0 }}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>

          {/* Product Grid */}
          <div className="product-grid">
            {filteredProducts.map(p => {
              const isPicked = pickedProduct.id === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setPickedProduct(p)}
                  className={`product-card${isPicked ? ' selected' : ''}`}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                    <span className="context-pill-company">{p.company}</span>
                    {isPicked ? (
                      <span
                        style={{
                          width: 20,
                          height: 20,
                          borderRadius: '50%',
                          background: 'var(--accent-blue)',
                          color: '#fff',
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                      >
                        <Check size={12} />
                      </span>
                    ) : (
                      <span style={{ fontSize: 11, color: 'var(--text-tertiary)', fontWeight: 500 }}>
                        {p.subcategory}
                      </span>
                    )}
                  </div>
                  <div style={{ fontWeight: 700, fontSize: 14, color: 'var(--text-primary)', lineHeight: 1.25 }}>
                    {p.name}
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--text-secondary)', lineHeight: 1.35 }}>
                    {p.description}
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, marginTop: 'auto', paddingTop: 4 }}>
                    {p.cptCodes.slice(0, 3).map(c => (
                      <span key={c.code} className="badge-pill tabular">
                        {c.code} · {c.label}
                      </span>
                    ))}
                    <span className="badge-pill tabular">ASP {formatMoney(p.defaultAsp)}</span>
                  </div>
                </button>
              );
            })}
            {filteredProducts.length === 0 && (
              <div style={{ gridColumn: '1 / -1', textAlign: 'center', padding: 28, color: 'var(--text-secondary)' }}>
                No matching products in catalog. Click <b>&ldquo;Add Any Product with AI&rdquo;</b> above to auto-map it!
              </div>
            )}
          </div>

          {/* Step 2: Territory Geography Selector */}
          <div className="geo-step-box">
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
              <div style={{ fontWeight: 700, fontSize: 13.5, display: 'flex', alignItems: 'center', gap: 6 }}>
                <MapPin size={15} color="var(--accent-blue)" />
                Target Territory Geography
              </div>
              <span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                Enter any US state, metro area, or corridor (live CMS 2024 + Open Payments 2025 pull)
              </span>
            </div>

            <input
              id="territory-geography-input"
              className="apple-input"
              value={geoQuery}
              onChange={e => setGeoQuery(e.target.value)}
              placeholder='e.g. "Waco down to the Valley, TX", "Phoenix Metro, AZ", "Tampa to Sarasota, FL", "Ohio"'
              style={{ background: 'var(--bg-surface)', padding: '10px 13px', fontSize: 14 }}
            />

            <div className="filter-scroll">
              {QUICK_TERRITORIES.map(t => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setGeoQuery(t)}
                  className={`btn-chip${geoQuery.toLowerCase() === t.toLowerCase() ? ' active' : ''}`}
                  style={{ flexShrink: 0 }}
                >
                  {t}
                </button>
              ))}
            </div>
            {buildError && <div style={{ fontSize: 12.5, color: 'var(--accent-red)', fontWeight: 500 }}>{buildError}</div>}
          </div>
        </div>

        {/* Footer CTA */}
        <div className="modal-footer">
          <div style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
            Selected: <b style={{ color: 'var(--text-primary)' }}>{pickedProduct.company} — {pickedProduct.name}</b> · CPT{' '}
            <span className="tabular">{pickedProduct.cptCodes.map(c => c.code).join(', ')}</span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <button type="button" className="btn-secondary" onClick={onClose} disabled={isBuilding}>
              Cancel
            </button>
            <button
              type="button"
              id="btn-build-live-territory"
              className="btn-primary"
              disabled={isBuilding || !geoQuery.trim()}
              onClick={() => onBuildTerritory(pickedProduct, geoQuery.trim())}
            >
              {isBuilding ? (
                <>
                  <Loader2 size={14} className="animate-spin" />
                  Pulling Live CMS Territory...
                </>
              ) : (
                <>
                  <MapPin size={14} />
                  Build Live Territory Map
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
