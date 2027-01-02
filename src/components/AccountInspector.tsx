'use client';

import React, { useMemo, useState } from 'react';
import { ArrowUpRight, FileText, Plus, Search, StickyNote } from 'lucide-react';
import {
  AccountNote,
  MedTechProduct,
  PhysicianScenario,
  SalesStage,
  TerritoryDataset,
  TerritoryHospital,
  TerritoryPhysician,
  VolumeCadence,
  VolumeMode,
} from '@/lib/types';
import {
  computeHospitalStats,
  formatCadence,
  formatMoney,
  getDefaultCurrentUnits,
  getPhysRawVolume,
  getPhysTamAnnual,
  getScenarioKey,
} from '@/lib/territoryMath';
import AccountNotesPanel from '@/components/AccountNotesPanel';

type InspectorTab = 'hospital' | 'ranker' | 'centers';

const STAGES: Array<{ id: SalesStage; label: string }> = [
  { id: 'target', label: 'Target' },
  { id: 'evaluating', label: 'Evaluating' },
  { id: 'converting', label: 'Converting' },
  { id: 'champion', label: 'Champion' },
];

interface AccountInspectorProps {
  dataset: TerritoryDataset;
  product: MedTechProduct;
  mode: VolumeMode;
  cadence: VolumeCadence;
  quotaUnits: number;
  asp: number;
  payerMult: number;
  scenarios: Record<string, PhysicianScenario>;
  accountNotes: AccountNote[];
  selectedCcn: string;
  activeTab: InspectorTab;
  onTabChange: (tab: InspectorTab) => void;
  onSelectHospital: (ccn: string, fly?: boolean) => void;
  onUpdateScenario: (npi: string, patch: Partial<PhysicianScenario>) => void;
  onAddPhysician: (ccn: string, name: string, annualEst: number, specialty: string) => void;
  onSaveAccountNote: (note: AccountNote) => Promise<void> | void;
  onToggleNoteActionItem: (noteId: string, actionIndex: number) => void;
  onDeleteAccountNote: (noteId: string) => void;
}

export default function AccountInspector({
  dataset,
  product,
  mode,
  cadence,
  quotaUnits,
  asp,
  payerMult,
  scenarios,
  accountNotes,
  selectedCcn,
  activeTab,
  onTabChange,
  onSelectHospital,
  onUpdateScenario,
  onAddPhysician,
  onSaveAccountNote,
  onToggleNoteActionItem,
  onDeleteAccountNote,
}: AccountInspectorProps) {
  const [centerSearch, setCenterSearch] = useState('');
  const [showAddForm, setShowAddForm] = useState(false);
  const [newDocName, setNewDocName] = useState('');
  const [newDocVol, setNewDocVol] = useState('18');
  const [newDocSpec, setNewDocSpec] = useState(product.subcategory || 'Specialist');
  const [openNotesNpi, setOpenNotesNpi] = useState<string | null>(null);

  const selectedHospital: TerritoryHospital | undefined =
    dataset.hospitals.find(h => h.ccn === selectedCcn) || dataset.hospitals[0];

  const getSc = (p: TerritoryPhysician): PhysicianScenario => {
    const key = getScenarioKey(dataset.id, mode, p.npi);
    if (scenarios[key]) return scenarios[key];
    const def = getDefaultCurrentUnits(p, product, mode, payerMult);
    return { current: def, target: def, stage: def > 0 ? 'evaluating' : 'target', notes: '' };
  };

  const ownKeyword = (product.openPaymentsKeywords[0] || product.company).toLowerCase();

  // Ranked highest-leverage physicians across the entire territory
  const rankedTargets = useMemo(() => {
    const rows: Array<{
      hospital: TerritoryHospital;
      physician: TerritoryPhysician;
      tam: number;
      raw: number;
      scenario: PhysicianScenario;
      whitespace: number;
    }> = [];

    for (const h of dataset.hospitals) {
      for (const p of h.physicians) {
        const tam = getPhysTamAnnual(p, mode, payerMult);
        if (tam <= 0) continue;
        const raw = getPhysRawVolume(p, mode);
        const key = getScenarioKey(dataset.id, mode, p.npi);
        const def = getDefaultCurrentUnits(p, product, mode, payerMult);
        const sc = scenarios[key] || { current: def, target: def, stage: def > 0 ? 'evaluating' : 'target' };
        rows.push({
          hospital: h,
          physician: p,
          tam,
          raw,
          scenario: sc,
          whitespace: Math.max(0, tam - sc.target),
        });
      }
    }
    return rows.sort((a, b) => b.whitespace - a.whitespace || b.tam - a.tam);
  }, [dataset, product, mode, payerMult, scenarios]);

  // All hospitals sorted by Est. TAM
  const allCenters = useMemo(() => {
    const q = centerSearch.trim().toLowerCase();
    return dataset.hospitals
      .map(h => ({
        hospital: h,
        stats: computeHospitalStats(h, product, dataset.id, mode, payerMult, scenarios),
      }))
      .filter(({ hospital }) =>
        !q ||
        hospital.name.toLowerCase().includes(q) ||
        hospital.city.toLowerCase().includes(q) ||
        hospital.physicians.some(p => p.name.toLowerCase().includes(q))
      )
      .sort((a, b) => b.stats.tam - a.stats.tam);
  }, [dataset, product, mode, payerMult, scenarios, centerSearch]);

  const handleAddSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedHospital || !newDocName.trim()) return;
    onAddPhysician(selectedHospital.ccn, newDocName.trim(), Math.max(1, parseInt(newDocVol, 10) || 12), newDocSpec.trim() || 'Specialist');
    setNewDocName('');
    setNewDocVol('18');
    setShowAddForm(false);
  };

  return (
    <aside className="apple-card inspector-card" aria-label="Account and Physician Inspector">
      <div className="inspector-header">
        <div className="seg-control" role="tablist">
          <button
            type="button"
            onClick={() => onTabChange('hospital')}
            className={`seg-btn${activeTab === 'hospital' ? ' active' : ''}`}
          >
            Hospital Account
          </button>
          <button
            type="button"
            onClick={() => onTabChange('ranker')}
            className={`seg-btn${activeTab === 'ranker' ? ' active' : ''}`}
          >
            Top Impact Targets
          </button>
          <button
            type="button"
            onClick={() => onTabChange('centers')}
            className={`seg-btn${activeTab === 'centers' ? ' active' : ''}`}
          >
            All Centers ({dataset.hospitals.length})
          </button>
        </div>
      </div>

      <div className="inspector-body">
        {/* ================= TAB 1: SELECTED HOSPITAL ================= */}
        {activeTab === 'hospital' && selectedHospital && (() => {
          const hStats = computeHospitalStats(selectedHospital, product, dataset.id, mode, payerMult, scenarios);
          const gmapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
            `${selectedHospital.name}, ${selectedHospital.street}, ${selectedHospital.city}, ${selectedHospital.state} ${selectedHospital.zip}`
          )}`;

          return (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
                <div style={{ minWidth: 0 }}>
                  <h2 className="hosp-title">{selectedHospital.name}</h2>
                  <div className="hosp-addr">
                    {selectedHospital.street ? `${selectedHospital.street}, ` : ''}
                    {selectedHospital.city}, {selectedHospital.state} {selectedHospital.zip} · CCN {selectedHospital.ccn}
                  </div>
                </div>
                <a
                  href={gmapsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn-chip"
                  style={{ flexShrink: 0, textDecoration: 'none', color: 'var(--accent-blue)' }}
                >
                  Google Maps
                  <ArrowUpRight size={13} />
                </a>
              </div>

              <div className="mini-stats-grid">
                <div className="mini-stat">
                  <div className="mini-stat-lbl">Primary DRG</div>
                  <div className="mini-stat-val tabular">{selectedHospital.primaryDrg}</div>
                </div>
                <div className="mini-stat">
                  <div className="mini-stat-lbl">Secondary DRG</div>
                  <div className="mini-stat-val tabular">{selectedHospital.secondaryDrg}</div>
                </div>
                <div className="mini-stat">
                  <div className="mini-stat-lbl">Account TAM</div>
                  <div className="mini-stat-val tabular">{formatCadence(hStats.tam, cadence)}</div>
                </div>
                <div className="mini-stat">
                  <div className="mini-stat-lbl">What-If Target</div>
                  <div className="mini-stat-val tabular" style={{ color: 'var(--accent-green)' }}>
                    {formatCadence(hStats.simulated, cadence)}
                  </div>
                </div>
              </div>

              {/* Account-Level Notes & Voice Recorder */}
              <AccountNotesPanel
                hospital={selectedHospital}
                product={product}
                notes={accountNotes.filter(
                  n => n.ccn === selectedHospital.ccn && (!n.datasetId || n.datasetId === dataset.id)
                )}
                onSaveNote={note =>
                  onSaveAccountNote({
                    ...note,
                    datasetId: dataset.id,
                  })
                }
                onToggleActionItem={onToggleNoteActionItem}
                onDeleteNote={onDeleteAccountNote}
              />

              {selectedHospital.physicians.length === 0 ? (
                <div className="phys-card" style={{ color: 'var(--text-secondary)', fontSize: 12.5, lineHeight: 1.5 }}>
                  No physicians crossed CMS&apos;s ≥11 Traditional Medicare FFS reporting floor as primary site here in 2024
                  (very common in Medicare Advantage-heavy markets or new launch centers). Use{' '}
                  <b style={{ color: 'var(--text-primary)' }}>&ldquo;+ Add Field-Intel Physician&rdquo;</b> below to model your local operators.
                </div>
              ) : (
                selectedHospital.physicians.map(p => {
                  const tam = getPhysTamAnnual(p, mode, payerMult);
                  const raw = getPhysRawVolume(p, mode);
                  const sc = getSc(p);
                  const delta = sc.target - sc.current;
                  const quotaImpactPct = quotaUnits > 0 ? (delta / quotaUnits) * 100 : 0;
                  const isWhitespace = raw === 0 && tam > 0;
                  const sliderMax = Math.max(tam, sc.target, sc.current, 12);
                  const notesOpen = openNotesNpi === p.npi;

                  return (
                    <div key={p.npi} className="phys-card">
                      <div className="phys-top">
                        <div style={{ minWidth: 0 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                            <span className="phys-name">{p.name}</span>
                            {isWhitespace && <span className="badge-pill whitespace">Whitespace</span>}
                            {p.isCustom && <span className="badge-pill">Field Intel</span>}
                          </div>
                          <div className="phys-meta">
                            {p.specialty}
                            {p.otherHospitals.length > 0 ? ` · Also at ${p.otherHospitals.join(', ')}` : ''}
                          </div>
                        </div>
                        <div className="tabular" style={{ textAlign: 'right', flexShrink: 0, fontSize: 12 }}>
                          <div style={{ color: 'var(--text-secondary)' }}>
                            TAM <b style={{ color: 'var(--text-primary)' }}>{formatCadence(tam, cadence)}</b>
                          </div>
                          <div
                            style={{
                              fontWeight: 700,
                              color: delta > 0 ? 'var(--accent-green)' : delta < 0 ? 'var(--accent-red)' : 'var(--text-tertiary)',
                            }}
                          >
                            {delta >= 0 ? '+' : ''}
                            {delta}u ({quotaImpactPct >= 0 ? '+' : ''}
                            {quotaImpactPct.toFixed(1)}%)
                          </div>
                        </div>
                      </div>

                      {/* Real 2024 CMS CPT Volume Chips */}
                      <div className="cpt-row tabular">
                        {product.cptCodes.map(c => (
                          <span key={c.code} className="cpt-chip">
                            {c.label} ({c.code})<b>{p.volumeByCode[c.code] ?? 0}</b>
                          </span>
                        ))}
                      </div>

                      {/* 2025 Open Payments Company vs Competitors */}
                      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 5 }}>
                        <span style={{ fontSize: 11.5, color: 'var(--text-tertiary)' }}>2025 Payments:</span>
                        {Object.keys(p.openPayments2025 || {}).length === 0 ? (
                          <span style={{ fontSize: 11.5, color: 'var(--text-tertiary)' }}>None reported</span>
                        ) : (
                          Object.entries(p.openPayments2025)
                            .sort((a, b) => b[1] - a[1])
                            .map(([co, amt]) => {
                              const isOwn = co.toLowerCase().includes(ownKeyword) || ownKeyword.includes(co.toLowerCase());
                              return (
                                <span key={co} className={`badge-pill tabular${isOwn ? ' own' : ''}`}>
                                  {co} {formatMoney(amt)}
                                </span>
                              );
                            })
                        )}
                      </div>

                      {/* Current vs What-If Sliders */}
                      <div className="slider-grid">
                        <div>
                          <div className="slider-head">
                            <span style={{ color: 'var(--text-secondary)' }}>Your Current</span>
                            <b className="tabular">{formatCadence(sc.current, cadence)}</b>
                          </div>
                          <input
                            type="range"
                            min={0}
                            max={sliderMax}
                            value={sc.current}
                            onChange={e => {
                              const val = parseInt(e.target.value, 10) || 0;
                              onUpdateScenario(p.npi, {
                                current: val,
                                target: Math.max(sc.target, val),
                              });
                            }}
                            className="ios-range"
                            style={{ ['--thumb-color' as string]: 'var(--accent-blue)' }}
                          />
                        </div>

                        <div>
                          <div className="slider-head">
                            <span style={{ color: 'var(--text-secondary)' }}>What-If Target</span>
                            <b className="tabular" style={{ color: 'var(--accent-green)' }}>
                              {formatCadence(sc.target, cadence)} · {formatMoney(sc.target * asp)}
                            </b>
                          </div>
                          <input
                            type="range"
                            min={0}
                            max={sliderMax}
                            value={sc.target}
                            onChange={e => {
                              const val = parseInt(e.target.value, 10) || 0;
                              onUpdateScenario(p.npi, { target: val });
                            }}
                            className="ios-range"
                            style={{ ['--thumb-color' as string]: 'var(--accent-green)' }}
                          />
                        </div>
                      </div>

                      {/* Quick Action Chips + Stage + Field Notes */}
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6, flexWrap: 'wrap' }}>
                        <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
                          <button type="button" className="btn-chip" onClick={() => onUpdateScenario(p.npi, { target: sc.current })}>
                            Base
                          </button>
                          <button
                            type="button"
                            className="btn-chip"
                            onClick={() => onUpdateScenario(p.npi, { target: sc.current + 12 })}
                          >
                            +1/mo
                          </button>
                          <button
                            type="button"
                            className="btn-chip"
                            onClick={() => onUpdateScenario(p.npi, { target: Math.round(tam * 0.5) })}
                          >
                            50% TAM
                          </button>
                          <button
                            type="button"
                            className="btn-chip"
                            onClick={() => onUpdateScenario(p.npi, { target: Math.round(tam * 0.75) })}
                          >
                            75% TAM
                          </button>
                        </div>

                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          <select
                            aria-label="Sales Stage"
                            value={sc.stage || 'target'}
                            onChange={e => onUpdateScenario(p.npi, { stage: e.target.value as SalesStage })}
                            style={{
                              fontSize: 11.5,
                              fontWeight: 600,
                              padding: '4px 8px',
                              borderRadius: 999,
                              border: '1px solid var(--border-hairline)',
                              background: 'var(--bg-surface)',
                              color: 'var(--text-primary)',
                              cursor: 'pointer',
                            }}
                          >
                            {STAGES.map(s => (
                              <option key={s.id} value={s.id}>{s.label}</option>
                            ))}
                          </select>

                          <button
                            type="button"
                            className="btn-chip"
                            onClick={() => setOpenNotesNpi(notesOpen ? null : p.npi)}
                            style={sc.notes ? { borderColor: 'var(--accent-blue)', color: 'var(--accent-blue)' } : undefined}
                          >
                            <StickyNote size={12} />
                            {sc.notes ? 'Note' : 'Notes'}
                          </button>
                        </div>
                      </div>

                      {notesOpen && (
                        <textarea
                          rows={2}
                          value={sc.notes || ''}
                          onChange={e => onUpdateScenario(p.npi, { notes: e.target.value })}
                          placeholder="Log call notes, committee status, competitor contract expiry..."
                          className="apple-input"
                          style={{ background: 'var(--bg-surface)', fontWeight: 400, resize: 'vertical' }}
                        />
                      )}
                    </div>
                  );
                })
              )}

              {/* Add Field-Intel Physician */}
              <div style={{ paddingTop: 4 }}>
                <button
                  type="button"
                  onClick={() => setShowAddForm(v => !v)}
                  className="btn-chip"
                  style={{ color: 'var(--accent-blue)', borderColor: 'rgba(0,113,227,0.28)' }}
                >
                  <Plus size={13} />
                  {showAddForm ? 'Cancel' : 'Add Field-Intel Physician'}
                </button>

                {showAddForm && (
                  <form
                    onSubmit={handleAddSubmit}
                    className="phys-card"
                    style={{ marginTop: 10, display: 'grid', gridTemplateColumns: '1.3fr 1fr 0.7fr auto', gap: 8, alignItems: 'center' }}
                  >
                    <input
                      className="apple-input"
                      style={{ background: 'var(--bg-surface)' }}
                      placeholder="Dr. Full Name"
                      value={newDocName}
                      onChange={e => setNewDocName(e.target.value)}
                      required
                    />
                    <input
                      className="apple-input"
                      style={{ background: 'var(--bg-surface)' }}
                      placeholder="Specialty"
                      value={newDocSpec}
                      onChange={e => setNewDocSpec(e.target.value)}
                    />
                    <input
                      className="apple-input tabular"
                      style={{ background: 'var(--bg-surface)' }}
                      type="number"
                      min={1}
                      value={newDocVol}
                      onChange={e => setNewDocVol(e.target.value)}
                      title="Estimated annual cases (Medicare FFS equiv.)"
                    />
                    <button type="submit" className="btn-primary" style={{ padding: '7px 14px' }}>
                      Add
                    </button>
                  </form>
                )}
              </div>
            </>
          );
        })()}

        {/* ================= TAB 2: TOP IMPACT TARGETS ================= */}
        {activeTab === 'ranker' && (
          <>
            <div style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
              Physicians ranked by <b style={{ color: 'var(--text-primary)' }}>Untapped White Space (TAM − What-If)</b> for{' '}
              <b>{product.name}</b>.
            </div>
            {rankedTargets.slice(0, 25).map((row, idx) => {
              const quotaPct = quotaUnits > 0 ? (row.whitespace / quotaUnits) * 100 : 0;
              const halfTarget = Math.round(row.tam * 0.5);
              const halfGain = Math.max(0, halfTarget - row.scenario.target);
              const topPay = Object.entries(row.physician.openPayments2025 || {}).sort((a, b) => b[1] - a[1])[0];

              return (
                <div
                  key={`${row.hospital.ccn}-${row.physician.npi}`}
                  className="phys-card"
                  style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, padding: '11px 14px' }}
                >
                  <div style={{ minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                      <span className="tabular" style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--text-tertiary)', width: 20 }}>
                        #{idx + 1}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          onSelectHospital(row.hospital.ccn, true);
                          onTabChange('hospital');
                        }}
                        style={{
                          background: 'none',
                          border: 'none',
                          padding: 0,
                          fontWeight: 700,
                          fontSize: 13.5,
                          color: 'var(--text-primary)',
                          cursor: 'pointer',
                        }}
                      >
                        {row.physician.name}
                      </button>
                      {row.raw === 0 && <span className="badge-pill whitespace">Whitespace</span>}
                      {topPay && (
                        <span className="badge-pill tabular">
                          {topPay[0]} {formatMoney(topPay[1])}
                        </span>
                      )}
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--text-secondary)', paddingLeft: 26, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {row.hospital.name} · {row.hospital.city}
                    </div>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexShrink: 0 }}>
                    <div className="tabular" style={{ textAlign: 'right', fontSize: 12 }}>
                      <div style={{ fontWeight: 700 }}>{formatCadence(row.whitespace, cadence)} open</div>
                      <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>{quotaPct.toFixed(0)}% of quota</div>
                    </div>
                    <button
                      type="button"
                      className="btn-chip"
                      onClick={() =>
                        onUpdateScenario(row.physician.npi, {
                          target: Math.max(row.scenario.target, halfTarget),
                        })
                      }
                    >
                      {halfGain > 0 ? `+${halfGain}u (50%)` : '≥50%'}
                    </button>
                  </div>
                </div>
              );
            })}
            {rankedTargets.length === 0 && (
              <div style={{ textAlign: 'center', padding: 24, color: 'var(--text-secondary)' }}>
                No physicians matched yet for this procedure mode. Switch to &ldquo;All Codes&rdquo; or add field-intel physicians.
              </div>
            )}
          </>
        )}

        {/* ================= TAB 3: ALL CENTERS TABLE ================= */}
        {activeTab === 'centers' && (
          <>
            <div className="search-box">
              <Search size={15} className="search-icon" />
              <input
                type="text"
                value={centerSearch}
                onChange={e => setCenterSearch(e.target.value)}
                placeholder="Filter hospitals, cities, or physicians..."
                style={{ padding: '8px 12px 8px 34px', fontSize: 13 }}
              />
            </div>

            <table className="centers-table">
              <thead>
                <tr>
                  <th>Hospital</th>
                  <th style={{ textAlign: 'right' }}>DRG</th>
                  <th style={{ textAlign: 'right' }}>Est. TAM</th>
                  <th style={{ textAlign: 'right' }}>What-If</th>
                  <th style={{ textAlign: 'right' }}>Share</th>
                </tr>
              </thead>
              <tbody>
                {allCenters.map(({ hospital, stats }) => {
                  const share = stats.tam > 0 ? Math.round((stats.simulated / stats.tam) * 100) : 0;
                  const hospNoteCount = accountNotes.filter(
                    n => n.ccn === hospital.ccn && (!n.datasetId || n.datasetId === dataset.id)
                  ).length;
                  return (
                    <tr
                      key={hospital.ccn}
                      className={hospital.ccn === selectedCcn ? 'selected-row' : ''}
                      onClick={() => {
                        onSelectHospital(hospital.ccn, true);
                        onTabChange('hospital');
                      }}
                    >
                      <td>
                        <div style={{ fontWeight: 600, color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: 6 }}>
                          <span>{hospital.name}</span>
                          {hospNoteCount > 0 && (
                            <span className="badge-pill own" style={{ padding: '1px 6px', fontSize: 10 }}>
                              <FileText size={9} />
                              {hospNoteCount}
                            </span>
                          )}
                        </div>
                        <div style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
                          {hospital.city}, {hospital.state} · {hospital.physicians.length} docs
                        </div>
                      </td>
                      <td className="tabular" style={{ textAlign: 'right', color: 'var(--text-secondary)' }}>
                        {hospital.primaryDrg}
                      </td>
                      <td className="tabular" style={{ textAlign: 'right', fontWeight: 700 }}>
                        {formatCadence(stats.tam, cadence)}
                      </td>
                      <td className="tabular" style={{ textAlign: 'right', fontWeight: 700, color: 'var(--accent-green)' }}>
                        {formatCadence(stats.simulated, cadence)}
                      </td>
                      <td className="tabular" style={{ textAlign: 'right' }}>{share}%</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </>
        )}
      </div>
    </aside>
  );
}
