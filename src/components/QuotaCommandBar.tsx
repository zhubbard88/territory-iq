'use client';

import React from 'react';
import { MedTechProduct, VolumeCadence, VolumeMode } from '@/lib/types';
import { formatCadence, formatMoney } from '@/lib/territoryMath';

interface QuotaCommandBarProps {
  product: MedTechProduct;
  tamUnits: number;
  currentUnits: number;
  simulatedUnits: number;
  quotaUnits: number;
  asp: number;
  payerMult: number;
  cadence: VolumeCadence;
  mode: VolumeMode;
  onQuotaUnitsChange: (units: number) => void;
  onAspChange: (asp: number) => void;
  onPayerMultChange: (mult: number) => void;
  onCadenceChange: (c: VolumeCadence) => void;
  onModeChange: (m: VolumeMode) => void;
}

export default function QuotaCommandBar({
  product,
  tamUnits,
  currentUnits,
  simulatedUnits,
  quotaUnits,
  asp,
  payerMult,
  cadence,
  mode,
  onQuotaUnitsChange,
  onAspChange,
  onPayerMultChange,
  onCadenceChange,
  onModeChange,
}: QuotaCommandBarProps) {
  const quotaRev = quotaUnits * asp;
  const attainPct = quotaUnits > 0 ? (simulatedUnits / quotaUnits) * 100 : 0;
  const basePct = quotaUnits > 0 ? (currentUnits / quotaUnits) * 100 : 0;
  const gapUnits = quotaUnits - simulatedUnits;

  // Ring geometry (r = 36 => circumference = 226.19)
  const C = 226.19;
  const simOffset = C * (1 - Math.min(1, attainPct / 100));
  const baseOffset = C * (1 - Math.min(1, basePct / 100));

  const hasAdjacent = product.cptCodes.some(c => c.role === 'adjacent');
  const primaryLabel = product.cptCodes
    .filter(c => c.role !== 'adjacent')
    .map(c => c.label)
    .slice(0, 2)
    .join(' + ') || 'Target';

  return (
    <section className="apple-card quota-bar" aria-label="Quota Simulator">
      {/* Left: Apple Fitness Circular Attainment Ring */}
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
              strokeDashoffset={simOffset}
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
              strokeDashoffset={baseOffset}
              className="ring-anim"
            />
          </svg>
          <div className="ring-center">
            <span className="ring-pct tabular">{Math.round(attainPct)}%</span>
            <span className="ring-lbl">Quota</span>
          </div>
        </div>

        <div style={{ minWidth: 0 }}>
          <div className="eyebrow">What-If Forecast</div>
          <div className="hero-number tabular">
            {formatCadence(simulatedUnits, cadence)} · {formatMoney(simulatedUnits * asp)}
          </div>
          <div className={`gap-status tabular ${gapUnits > 0 ? 'under' : 'over'}`}>
            {gapUnits > 0
              ? `${gapUnits.toLocaleString()}u (${formatMoney(gapUnits * asp)}) remaining to quota`
              : `+${Math.abs(gapUnits).toLocaleString()}u (${formatMoney(Math.abs(gapUnits) * asp)}) above quota`}
          </div>
          <div style={{ display: 'flex', gap: 12, marginTop: 4, fontSize: 11.5, color: 'var(--text-secondary)' }}>
            <span><span className="legend-dot" style={{ background: 'var(--accent-blue)' }} />Baseline</span>
            <span><span className="legend-dot" style={{ background: 'var(--accent-green)' }} />Simulated Gain</span>
          </div>
        </div>
      </div>

      {/* Center: 3 Clean Metric Tiles */}
      <div className="kpi-strip">
        <div className="kpi-tile">
          <div className="kpi-tile-label">Territory Est. TAM</div>
          <div className="kpi-tile-val tabular">{formatCadence(tamUnits, cadence)}</div>
          <div className="kpi-tile-sub tabular">{formatMoney(tamUnits * asp)}</div>
        </div>
        <div className="kpi-tile">
          <div className="kpi-tile-label">Current Run-Rate</div>
          <div className="kpi-tile-val tabular">{formatCadence(currentUnits, cadence)}</div>
          <div className="kpi-tile-sub tabular">{formatMoney(currentUnits * asp)}</div>
        </div>
        <div className="kpi-tile">
          <div className="kpi-tile-label">Annual Quota</div>
          <div className="kpi-tile-val tabular">{formatCadence(quotaUnits, cadence)}</div>
          <div className="kpi-tile-sub tabular">{formatMoney(quotaRev)}</div>
        </div>
      </div>

      {/* Right: Editable Quota, ASP, FFS Multiplier & Segmented Controls */}
      <div className="quota-inputs">
        <div className="quota-input-row">
          <label className="field-label">
            Quota (Units)
            <input
              id="input-quota-units"
              type="number"
              min={1}
              step={5}
              value={quotaUnits}
              onChange={e => onQuotaUnitsChange(Math.max(1, parseInt(e.target.value, 10) || 1))}
              className="apple-input tabular"
            />
          </label>
          <label className="field-label">
            Device ASP ($)
            <input
              id="input-device-asp"
              type="number"
              min={50}
              step={250}
              value={asp}
              onChange={e => onAspChange(Math.max(1, parseInt(e.target.value, 10) || 1))}
              className="apple-input tabular"
            />
          </label>
          <label
            className="field-label"
            title="Medicare FFS to Total All-Payer/MA multiplier. South TX & high-MA markets typically run 1.8x–2.5x."
          >
            <span style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span>FFS→Total</span>
              <b className="tabular" style={{ color: 'var(--text-primary)' }}>{payerMult.toFixed(1)}x</b>
            </span>
            <input
              type="range"
              min={1.0}
              max={3.5}
              step={0.1}
              value={payerMult}
              onChange={e => onPayerMultChange(parseFloat(e.target.value) || 2.0)}
              className="ios-range"
              style={{ marginTop: 8, marginBottom: 6 }}
            />
          </label>
        </div>

        <div className="controls-inline">
          <div className="seg-control" role="tablist" aria-label="Volume Scope">
            <button
              type="button"
              onClick={() => onModeChange('target')}
              className={`seg-btn${mode === 'target' ? ' active' : ''}`}
              title={primaryLabel}
            >
              Target
            </button>
            {hasAdjacent && (
              <button
                type="button"
                onClick={() => onModeChange('adjacent')}
                className={`seg-btn${mode === 'adjacent' ? ' active' : ''}`}
              >
                Adjacent
              </button>
            )}
            <button
              type="button"
              onClick={() => onModeChange('all')}
              className={`seg-btn${mode === 'all' ? ' active' : ''}`}
            >
              All Codes
            </button>
          </div>

          <div className="seg-control" role="tablist" aria-label="Volume Cadence">
            {(['year', 'month', 'week'] as VolumeCadence[]).map(c => (
              <button
                key={c}
                type="button"
                onClick={() => onCadenceChange(c)}
                className={`seg-btn${cadence === c ? ' active' : ''}`}
              >
                {c === 'year' ? 'Yearly' : c === 'month' ? 'Monthly' : 'Weekly'}
              </button>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
