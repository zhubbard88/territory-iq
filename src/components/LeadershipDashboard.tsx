'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import {
  ArrowUpRight,
  Building2,
  CheckCircle2,
  MapPin,
  Plus,
  Trash2,
  TrendingUp,
  UserCheck,
  Users,
} from 'lucide-react';
import { MedTechProduct, RepPacingStatus, TeamRep, VolumeCadence } from '@/lib/types';
import { formatCadence, formatMoney } from '@/lib/territoryMath';

interface LeadershipDashboardProps {
  reps: TeamRep[];
  products: MedTechProduct[];
  activeProduct: MedTechProduct;
  cadence: VolumeCadence;
  isBuildingTerritory: boolean;
  onUpdateRep: (repId: string, patch: Partial<TeamRep>) => void;
  onAddRep: (rep: TeamRep) => void;
  onDeleteRep: (repId: string) => void;
  onInspectRepTerritory: (rep: TeamRep) => void;
}

const STATUS_META: Record<RepPacingStatus, { label: string; color: string; bg: string }> = {
  overachieving: { label: 'Overachieving', color: '#0071e3', bg: 'rgba(0, 113, 227, 0.12)' },
  on_track: { label: 'On Track', color: '#24a148', bg: 'rgba(36, 161, 72, 0.13)' },
  watch: { label: 'Watch', color: '#d97706', bg: 'rgba(217, 119, 6, 0.14)' },
  at_risk: { label: 'At Risk', color: '#dc2626', bg: 'rgba(220, 38, 38, 0.12)' },
};

const CITY_COORDS: Array<[RegExp, [number, number]]> = [
  [/houston|gulf|galveston/i, [29.76, -95.37]],
  [/dallas|fort worth|dfw|plano/i, [32.78, -96.8]],
  [/austin|round rock/i, [30.27, -97.74]],
  [/san antonio|valley|waco|laredo|mcallen/i, [28.65, -98.15]],
  [/phoenix|scottsdale|tucson|arizona|\baz\b/i, [33.45, -112.07]],
  [/denver|colorado|\bco\b/i, [39.74, -104.99]],
  [/atlanta|georgia|\bga\b/i, [33.75, -84.39]],
  [/miami|tampa|orlando|florida|\bfl\b/i, [27.95, -82.46]],
  [/chicago|illinois|\bil\b/i, [41.88, -87.63]],
  [/new york|manhattan|nj|northeast/i, [40.71, -74.01]],
  [/boston|massachusetts|\bma\b/i, [42.36, -71.06]],
  [/los angeles|la\b|san diego|socal|california|\bca\b/i, [34.05, -118.24]],
  [/san francisco|bay area|norcal/i, [37.77, -122.42]],
  [/seattle|pacific northwest|washington|\bwa\b/i, [47.61, -122.33]],
  [/nashville|tennessee|\btn\b/i, [36.16, -86.78]],
  [/charlotte|raleigh|carolina|\bnc\b/i, [35.23, -80.84]],
  [/minneapolis|minnesota|\bmn\b/i, [44.98, -93.27]],
];

function inferCoords(territory: string): [number, number] {
  const hit = CITY_COORDS.find(([rx]) => rx.test(territory));
  return hit ? hit[1] : [35.5, -97.5];
}

function deriveStatus(forecast: number, quota: number): RepPacingStatus {
  if (quota <= 0) return 'on_track';
  const pct = (forecast / quota) * 100;
  if (pct >= 105) return 'overachieving';
  if (pct >= 92) return 'on_track';
  if (pct >= 78) return 'watch';
  return 'at_risk';
}

export default function LeadershipDashboard({
  reps,
  products,
  activeProduct,
  cadence,
  isBuildingTerritory,
  onUpdateRep,
  onAddRep,
  onDeleteRep,
  onInspectRepTerritory,
}: LeadershipDashboardProps) {
  const [selectedRepId, setSelectedRepId] = useState<string>(reps[0]?.id || '');
  const [statusFilter, setStatusFilter] = useState<RepPacingStatus | 'all'>('all');
  const [showAddRep, setShowAddRep] = useState<boolean>(false);

  // Add Rep Form state
  const [newRepName, setNewRepName] = useState('');
  const [newTerritory, setNewTerritory] = useState('');
  const [newProductId, setNewProductId] = useState(activeProduct.id);
  const [newQuota, setNewQuota] = useState('120');
  const [newCurrent, setNewCurrent] = useState('45');
  const [newForecast, setNewForecast] = useState('112');

  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markersRef = useRef<maplibregl.Marker[]>([]);

  const selectedRep = useMemo(
    () => reps.find(r => r.id === selectedRepId) || reps[0],
    [reps, selectedRepId]
  );

  const filteredReps = useMemo(() => {
    const list = statusFilter === 'all' ? reps : reps.filter(r => r.status === statusFilter);
    return [...list].sort((a, b) => {
      const pctA = a.quotaUnits > 0 ? a.forecastUnits / a.quotaUnits : 0;
      const pctB = b.quotaUnits > 0 ? b.forecastUnits / b.quotaUnits : 0;
      return pctB - pctA;
    });
  }, [reps, statusFilter]);

  // Regional Rollup Totals
  const rollup = useMemo(() => {
    let quotaUnits = 0;
    let quotaRev = 0;
    let currentUnits = 0;
    let currentRev = 0;
    let forecastUnits = 0;
    let forecastRev = 0;
    let tamUnits = 0;
    let activeAccounts = 0;
    let totalAccounts = 0;
    const counts: Record<RepPacingStatus, number> = {
      overachieving: 0,
      on_track: 0,
      watch: 0,
      at_risk: 0,
    };

    for (const r of reps) {
      quotaUnits += r.quotaUnits;
      quotaRev += r.quotaUnits * r.asp;
      currentUnits += r.currentUnits;
      currentRev += r.currentUnits * r.asp;
      forecastUnits += r.forecastUnits;
      forecastRev += r.forecastUnits * r.asp;
      tamUnits += r.tamUnits;
      activeAccounts += r.activeAccounts;
      totalAccounts += r.totalAccounts;
      counts[r.status] = (counts[r.status] || 0) + 1;
    }

    const forecastPct = quotaRev > 0 ? (forecastRev / quotaRev) * 100 : 0;
    const currentPct = quotaRev > 0 ? (currentRev / quotaRev) * 100 : 0;
    const gapUnits = quotaUnits - forecastUnits;
    const gapRev = quotaRev - forecastRev;

    return {
      quotaUnits,
      quotaRev,
      currentUnits,
      currentRev,
      forecastUnits,
      forecastRev,
      tamUnits,
      activeAccounts,
      totalAccounts,
      counts,
      forecastPct,
      currentPct,
      gapUnits,
      gapRev,
    };
  }, [reps]);

  // Initialize Regional Overview MapLibre Map
  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;
    if (typeof window !== 'undefined' && typeof maplibregl.setWorkerUrl === 'function') {
      maplibregl.setWorkerUrl('/maplibre-worker.js');
    }

    const map = new maplibregl.Map({
      container: mapContainerRef.current,
      style: {
        version: 8,
        sources: {
          cleanBase: {
            type: 'raster',
            tiles: ['/api/tiles/positron/{z}/{x}/{y}'],
            tileSize: 256,
            attribution: '© Esri',
          },
          cleanRef: {
            type: 'raster',
            tiles: ['/api/tiles/positron-labels/{z}/{x}/{y}'],
            tileSize: 256,
          },
        },
        layers: [
          { id: 'base', type: 'raster', source: 'cleanBase' },
          { id: 'labels', type: 'raster', source: 'cleanRef' },
        ],
      },
      center: [-99.5, 31.2],
      zoom: 4.5,
      attributionControl: { compact: true },
    });

    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'bottom-right');
    mapRef.current = map;

    return () => {
      markersRef.current.forEach(m => m.remove());
      markersRef.current = [];
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // Sync rep territory markers onto the regional map
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    markersRef.current.forEach(m => m.remove());
    markersRef.current = [];

    const bounds = new maplibregl.LngLatBounds();

    for (const rep of reps) {
      if (!Number.isFinite(rep.lat) || !Number.isFinite(rep.lng)) continue;
      bounds.extend([rep.lng, rep.lat]);

      const pct = rep.quotaUnits > 0 ? Math.round((rep.forecastUnits / rep.quotaUnits) * 100) : 0;
      const meta = STATUS_META[rep.status];
      const isSelected = selectedRep?.id === rep.id;

      const el = document.createElement('button');
      el.type = 'button';
      el.className = `regional-pin${isSelected ? ' selected' : ''}`;
      el.style.borderColor = meta.color;
      el.innerHTML = `<span class="regional-pin-dot" style="background:${meta.color}"></span><span class="regional-pin-name">${rep.repName.split(' ')[0]}</span><span class="regional-pin-pct" style="color:${meta.color}">${pct}%</span>`;
      el.onclick = () => setSelectedRepId(rep.id);

      const marker = new maplibregl.Marker({ element: el, anchor: 'center' })
        .setLngLat([rep.lng, rep.lat])
        .addTo(map);
      markersRef.current.push(marker);
    }

    if (reps.length >= 2 && !bounds.isEmpty()) {
      map.fitBounds(bounds, { padding: 54, maxZoom: 6.2, duration: 400 });
    }
  }, [reps, selectedRep?.id]);

  const handleAddRepSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newRepName.trim() || !newTerritory.trim()) return;
    const prod = products.find(p => p.id === newProductId) || activeProduct;
    const q = Math.max(1, parseInt(newQuota, 10) || prod.defaultQuotaUnits);
    const curr = Math.max(0, parseInt(newCurrent, 10) || 0);
    const fc = Math.max(curr, parseInt(newForecast, 10) || q);
    const [lat, lng] = inferCoords(newTerritory);

    const created: TeamRep = {
      id: `rep_${Date.now().toString(36)}`,
      repName: newRepName.trim(),
      territoryLabel: newTerritory.trim(),
      regionName: 'Regional Team',
      productId: prod.id,
      productName: prod.name,
      quotaUnits: q,
      asp: prod.defaultAsp,
      currentUnits: curr,
      forecastUnits: fc,
      tamUnits: Math.round(q * 3.1),
      activeAccounts: 6,
      totalAccounts: 14,
      status: deriveStatus(fc, q),
      coachingNotes: '',
      recentHighlights: 'Newly added territory — click "Open Territory Map" to pull live CMS data.',
      lat,
      lng,
    };

    onAddRep(created);
    setSelectedRepId(created.id);
    setNewRepName('');
    setNewTerritory('');
    setShowAddRep(false);
  };

  // Ring geometry
  const C = 226.19;
  const forecastOffset = C * (1 - Math.min(1, rollup.forecastPct / 100));
  const currentOffset = C * (1 - Math.min(1, rollup.currentPct / 100));

  return (
    <div className="leadership-shell">
      {/* Regional Quota Rollup Command Bar */}
      <section className="apple-card quota-bar" aria-label="Regional Quota Rollup">
        <div className="ring-block">
          <div className="ring-wrap">
            <svg viewBox="0 0 88 88" className="ring-svg">
              <circle cx="44" cy="44" r="36" fill="none" stroke="rgba(0,0,0,0.07)" strokeWidth="8.5" />
              <circle
                cx="44"
                cy="44"
                r="36"
                fill="none"
                stroke="var(--accent-green)"
                strokeWidth="8.5"
                strokeLinecap="round"
                strokeDasharray={C}
                strokeDashoffset={forecastOffset}
                className="ring-anim"
              />
              <circle
                cx="44"
                cy="44"
                r="36"
                fill="none"
                stroke="var(--accent-blue)"
                strokeWidth="8.5"
                strokeLinecap="round"
                strokeDasharray={C}
                strokeDashoffset={currentOffset}
                className="ring-anim"
              />
            </svg>
            <div className="ring-center">
              <span className="ring-pct tabular">{Math.round(rollup.forecastPct)}%</span>
              <span className="ring-lbl">Region</span>
            </div>
          </div>

          <div style={{ minWidth: 0 }}>
            <div className="eyebrow">RSD / AVP Regional Rollup · {reps.length} Territories</div>
            <div className="hero-number tabular">
              {formatCadence(rollup.forecastUnits, cadence)} · {formatMoney(rollup.forecastRev)}
            </div>
            <div className={`gap-status tabular ${rollup.gapUnits > 0 ? 'under' : 'over'}`}>
              {rollup.gapUnits > 0
                ? `${rollup.gapUnits.toLocaleString()}u (${formatMoney(rollup.gapRev)}) below regional plan`
                : `+${Math.abs(rollup.gapUnits).toLocaleString()}u (${formatMoney(Math.abs(rollup.gapRev))}) above regional plan`}
            </div>
            <div style={{ display: 'flex', gap: 12, marginTop: 4, fontSize: 11.5, color: 'var(--text-secondary)' }}>
              <span><span className="legend-dot" style={{ background: 'var(--accent-blue)' }} />Current ({Math.round(rollup.currentPct)}%)</span>
              <span><span className="legend-dot" style={{ background: 'var(--accent-green)' }} />Team Forecast</span>
            </div>
          </div>
        </div>

        <div className="kpi-strip">
          <div className="kpi-tile">
            <div className="kpi-tile-label">Region Quota</div>
            <div className="kpi-tile-val tabular">{formatCadence(rollup.quotaUnits, cadence)}</div>
            <div className="kpi-tile-sub tabular">{formatMoney(rollup.quotaRev)}</div>
          </div>
          <div className="kpi-tile">
            <div className="kpi-tile-label">Region Current</div>
            <div className="kpi-tile-val tabular">{formatCadence(rollup.currentUnits, cadence)}</div>
            <div className="kpi-tile-sub tabular">{formatMoney(rollup.currentRev)}</div>
          </div>
          <div className="kpi-tile">
            <div className="kpi-tile-label">Account Coverage</div>
            <div className="kpi-tile-val tabular">
              {rollup.activeAccounts}/{rollup.totalAccounts}
            </div>
            <div className="kpi-tile-sub tabular">Active centers</div>
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, alignItems: 'flex-end', justifyContent: 'center' }}>
          <button
            type="button"
            id="btn-add-team-rep"
            className="btn-primary"
            onClick={() => setShowAddRep(v => !v)}
          >
            <Plus size={14} />
            {showAddRep ? 'Close Form' : 'Add Rep Territory'}
          </button>

          <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
            <button
              type="button"
              className={`btn-chip${statusFilter === 'all' ? ' active' : ''}`}
              onClick={() => setStatusFilter('all')}
            >
              All ({reps.length})
            </button>
            {(['overachieving', 'on_track', 'watch', 'at_risk'] as RepPacingStatus[]).map(st => (
              <button
                key={st}
                type="button"
                className={`btn-chip${statusFilter === st ? ' active' : ''}`}
                onClick={() => setStatusFilter(st)}
              >
                {STATUS_META[st].label} ({rollup.counts[st]})
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Add Rep Form Drawer */}
      {showAddRep && (
        <form onSubmit={handleAddRepSubmit} className="apple-card add-rep-form">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
            <h3 style={{ margin: 0, fontSize: 15, fontWeight: 700 }}>Add Territory Rep to Regional Rollup</h3>
            <span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
              You can click &ldquo;Open Territory Map&rdquo; anytime to pull live CMS data for this rep.
            </span>
          </div>
          <div className="add-rep-grid">
            <label className="field-label">
              Rep Name
              <input
                className="apple-input"
                placeholder="e.g. Alex Rivera"
                value={newRepName}
                onChange={e => setNewRepName(e.target.value)}
                required
              />
            </label>
            <label className="field-label">
              Territory Geography
              <input
                className="apple-input"
                placeholder="e.g. Denver Metro, CO"
                value={newTerritory}
                onChange={e => setNewTerritory(e.target.value)}
                required
              />
            </label>
            <label className="field-label">
              Primary Product
              <select
                className="apple-input"
                value={newProductId}
                onChange={e => setNewProductId(e.target.value)}
              >
                {products.map(p => (
                  <option key={p.id} value={p.id}>
                    {p.company} — {p.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="field-label">
              Quota (Units)
              <input
                className="apple-input tabular"
                type="number"
                min={1}
                value={newQuota}
                onChange={e => setNewQuota(e.target.value)}
              />
            </label>
            <label className="field-label">
              Current Units
              <input
                className="apple-input tabular"
                type="number"
                min={0}
                value={newCurrent}
                onChange={e => setNewCurrent(e.target.value)}
              />
            </label>
            <label className="field-label">
              Forecast Units
              <input
                className="apple-input tabular"
                type="number"
                min={0}
                value={newForecast}
                onChange={e => setNewForecast(e.target.value)}
              />
            </label>
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 12 }}>
            <button type="button" className="btn-secondary" onClick={() => setShowAddRep(false)}>
              Cancel
            </button>
            <button type="submit" className="btn-primary">
              <UserCheck size={14} />
              Save Rep to Region
            </button>
          </div>
        </form>
      )}

      {/* Main Executive Split: Regional Map + Rep Progress Cards | Rep Coaching & Forecast Inspector */}
      <div className="leadership-grid">
        <div className="leadership-left">
          {/* Regional Territory Coverage Map */}
          <div className="apple-card regional-map-card">
            <div className="regional-map-header">
              <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                <MapPin size={15} color="var(--accent-blue)" />
                <span style={{ fontWeight: 700, fontSize: 14 }}>Regional Territory Coverage</span>
              </div>
              <span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                Click any territory pin to inspect pacing &amp; coaching notes
              </span>
            </div>
            <div ref={mapContainerRef} className="regional-map-canvas" />
          </div>

          {/* Rep Progress Roster */}
          <div className="rep-roster-list">
            {filteredReps.map(rep => {
              const meta = STATUS_META[rep.status];
              const fcPct = rep.quotaUnits > 0 ? Math.round((rep.forecastUnits / rep.quotaUnits) * 100) : 0;
              const currPct = rep.quotaUnits > 0 ? Math.round((rep.currentUnits / rep.quotaUnits) * 100) : 0;
              const isSelected = selectedRep?.id === rep.id;

              return (
                <div
                  key={rep.id}
                  className={`apple-card rep-card${isSelected ? ' selected' : ''}`}
                  onClick={() => setSelectedRepId(rep.id)}
                >
                  <div className="rep-card-top">
                    <div style={{ minWidth: 0 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <span style={{ fontSize: 15, fontWeight: 700, color: 'var(--text-primary)' }}>
                          {rep.repName}
                        </span>
                        <span
                          className="badge-pill"
                          style={{ background: meta.bg, color: meta.color, fontWeight: 700 }}
                        >
                          {meta.label}
                        </span>
                        {rep.isPrimaryRep && (
                          <span className="badge-pill own">Live Rep View</span>
                        )}
                      </div>
                      <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', marginTop: 2 }}>
                        {rep.territoryLabel} · {rep.productName}
                      </div>
                    </div>

                    <div className="tabular" style={{ textAlign: 'right', flexShrink: 0 }}>
                      <div style={{ fontSize: 17, fontWeight: 700, color: meta.color }}>{fcPct}%</div>
                      <div style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
                        {rep.forecastUnits} / {rep.quotaUnits}u · {formatMoney(rep.forecastUnits * rep.asp)}
                      </div>
                    </div>
                  </div>

                  {/* Dual Progress Bar: Baseline (Blue) + Forecast (Green/Status) */}
                  <div className="rep-progress-track">
                    <div
                      className="rep-progress-forecast"
                      style={{ width: `${Math.min(100, fcPct)}%`, background: meta.color }}
                    />
                    <div
                      className="rep-progress-current"
                      style={{ width: `${Math.min(100, currPct)}%` }}
                    />
                  </div>

                  <div className="rep-card-meta tabular">
                    <span>
                      Current: <b>{formatCadence(rep.currentUnits, cadence)}</b> ({currPct}%)
                    </span>
                    <span>
                      TAM: <b>{formatCadence(rep.tamUnits, cadence)}</b>
                    </span>
                    <span>
                      <Building2 size={11} style={{ verticalAlign: '-1px', marginRight: 3 }} />
                      {rep.activeAccounts}/{rep.totalAccounts} centers
                    </span>
                    <button
                      type="button"
                      className="btn-chip"
                      style={{ marginLeft: 'auto', color: 'var(--accent-blue)', borderColor: 'rgba(0,113,227,0.28)' }}
                      disabled={isBuildingTerritory}
                      onClick={e => {
                        e.stopPropagation();
                        onInspectRepTerritory(rep);
                      }}
                    >
                      {isBuildingTerritory ? 'Loading CMS…' : 'Open Territory Map'}
                      <ArrowUpRight size={12} />
                    </button>
                  </div>

                  {rep.recentHighlights && (
                    <div className="rep-highlight-line">{rep.recentHighlights}</div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Right Panel: Selected Rep Executive Coaching & Forecast Inspector */}
        {selectedRep && (
          <aside className="apple-card leadership-inspector" aria-label="Rep Coaching Inspector">
            <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10 }}>
              <div>
                <div className="eyebrow">Rep Progress &amp; Coaching</div>
                <h2 style={{ margin: '2px 0 0', fontSize: 19, fontWeight: 700, letterSpacing: '-0.02em' }}>
                  {selectedRep.repName}
                </h2>
                <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', marginTop: 2 }}>
                  {selectedRep.territoryLabel} · {selectedRep.productName}
                </div>
              </div>
              {!selectedRep.isPrimaryRep && (
                <button
                  type="button"
                  className="signout-btn"
                  title="Remove rep from team"
                  aria-label="Remove rep"
                  onClick={() => onDeleteRep(selectedRep.id)}
                >
                  <Trash2 size={14} />
                </button>
              )}
            </div>

            <div className="mini-stats-grid" style={{ marginTop: 14 }}>
              <div className="mini-stat">
                <div className="mini-stat-lbl">Current Run-Rate</div>
                <div className="mini-stat-val tabular">{formatCadence(selectedRep.currentUnits, cadence)}</div>
              </div>
              <div className="mini-stat">
                <div className="mini-stat-lbl">Forecast</div>
                <div className="mini-stat-val tabular" style={{ color: 'var(--accent-green)' }}>
                  {formatCadence(selectedRep.forecastUnits, cadence)}
                </div>
              </div>
              <div className="mini-stat">
                <div className="mini-stat-lbl">Quota Rev</div>
                <div className="mini-stat-val tabular">{formatMoney(selectedRep.quotaUnits * selectedRep.asp)}</div>
              </div>
              <div className="mini-stat">
                <div className="mini-stat-lbl">Forecast Gap</div>
                <div
                  className="mini-stat-val tabular"
                  style={{
                    color:
                      selectedRep.forecastUnits >= selectedRep.quotaUnits
                        ? 'var(--accent-green)'
                        : 'var(--accent-amber)',
                  }}
                >
                  {selectedRep.forecastUnits - selectedRep.quotaUnits >= 0 ? '+' : ''}
                  {selectedRep.forecastUnits - selectedRep.quotaUnits}u
                </div>
              </div>
            </div>

            {selectedRep.isPrimaryRep ? (
              <div className="phys-card" style={{ marginTop: 14, fontSize: 12.5, color: 'var(--text-secondary)' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, color: 'var(--accent-blue)', fontWeight: 600 }}>
                  <CheckCircle2 size={14} />
                  Live Linked to Your Rep View
                </div>
                <div style={{ marginTop: 4 }}>
                  Quota, run-rate, What-If forecast, and TAM automatically reflect your active territory edits in real time.
                </div>
              </div>
            ) : (
              <div className="phys-card" style={{ marginTop: 14, gap: 10 }}>
                <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: 6 }}>
                  <TrendingUp size={13} color="var(--accent-blue)" />
                  Forecast &amp; Quota Controls
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                  <label className="field-label">
                    Annual Quota (u)
                    <input
                      type="number"
                      min={1}
                      className="apple-input tabular"
                      style={{ background: 'var(--bg-surface)' }}
                      value={selectedRep.quotaUnits}
                      onChange={e => {
                        const q = Math.max(1, parseInt(e.target.value, 10) || 1);
                        onUpdateRep(selectedRep.id, {
                          quotaUnits: q,
                          status: deriveStatus(selectedRep.forecastUnits, q),
                        });
                      }}
                    />
                  </label>
                  <label className="field-label">
                    Pacing Status
                    <select
                      className="apple-input"
                      style={{ background: 'var(--bg-surface)' }}
                      value={selectedRep.status}
                      onChange={e => onUpdateRep(selectedRep.id, { status: e.target.value as RepPacingStatus })}
                    >
                      <option value="overachieving">Overachieving</option>
                      <option value="on_track">On Track</option>
                      <option value="watch">Watch</option>
                      <option value="at_risk">At Risk</option>
                    </select>
                  </label>
                </div>

                <div>
                  <div className="slider-head">
                    <span style={{ color: 'var(--text-secondary)' }}>Current Run-Rate</span>
                    <b className="tabular">{selectedRep.currentUnits}u/yr</b>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={Math.max(selectedRep.quotaUnits * 2, selectedRep.forecastUnits, 200)}
                    value={selectedRep.currentUnits}
                    onChange={e => {
                      const val = parseInt(e.target.value, 10) || 0;
                      const nextFc = Math.max(selectedRep.forecastUnits, val);
                      onUpdateRep(selectedRep.id, {
                        currentUnits: val,
                        forecastUnits: nextFc,
                        status: deriveStatus(nextFc, selectedRep.quotaUnits),
                      });
                    }}
                    className="ios-range"
                    style={{ ['--thumb-color' as string]: 'var(--accent-blue)' }}
                  />
                </div>

                <div>
                  <div className="slider-head">
                    <span style={{ color: 'var(--text-secondary)' }}>Committed / What-If Forecast</span>
                    <b className="tabular" style={{ color: 'var(--accent-green)' }}>
                      {selectedRep.forecastUnits}u/yr · {formatMoney(selectedRep.forecastUnits * selectedRep.asp)}
                    </b>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={Math.max(selectedRep.quotaUnits * 2, selectedRep.forecastUnits, 200)}
                    value={selectedRep.forecastUnits}
                    onChange={e => {
                      const val = parseInt(e.target.value, 10) || 0;
                      onUpdateRep(selectedRep.id, {
                        forecastUnits: val,
                        status: deriveStatus(val, selectedRep.quotaUnits),
                      });
                    }}
                    className="ios-range"
                    style={{ ['--thumb-color' as string]: 'var(--accent-green)' }}
                  />
                </div>
              </div>
            )}

            {/* RSD / AVP Coaching Notes */}
            <div style={{ marginTop: 14, display: 'flex', flexDirection: 'column', gap: 6 }}>
              <label className="field-label" style={{ gap: 6 }}>
                <span style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                  <Users size={12} color="var(--accent-blue)" />
                  RSD / AVP 1:1 Coaching Notes &amp; Next Ride-Along
                </span>
                <textarea
                  rows={4}
                  className="apple-input"
                  style={{ fontWeight: 400, resize: 'vertical', lineHeight: 1.45 }}
                  value={selectedRep.coachingNotes}
                  onChange={e => onUpdateRep(selectedRep.id, { coachingNotes: e.target.value })}
                  placeholder="Log 1:1 coaching priorities, ride-along accounts, executive sponsor escalations, or VAC support needed..."
                />
              </label>

              <label className="field-label" style={{ gap: 6, marginTop: 4 }}>
                Recent Territory Highlight
                <input
                  className="apple-input"
                  style={{ fontWeight: 400 }}
                  value={selectedRep.recentHighlights}
                  onChange={e => onUpdateRep(selectedRep.id, { recentHighlights: e.target.value })}
                  placeholder="Latest key win, committee approval, or pipeline move..."
                />
              </label>
            </div>

            <button
              type="button"
              className="btn-primary"
              style={{ width: '100%', justifyContent: 'center', marginTop: 16, padding: '10px 16px' }}
              disabled={isBuildingTerritory}
              onClick={() => onInspectRepTerritory(selectedRep)}
            >
              {isBuildingTerritory
                ? `Pulling Live CMS Map for ${selectedRep.territoryLabel}…`
                : `Drill Into ${selectedRep.repName.split(' ')[0]}'s Live Territory Map`}
              <ArrowUpRight size={15} />
            </button>
          </aside>
        )}
      </div>
    </div>
  );
}
