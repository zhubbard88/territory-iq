'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ChevronDown, Compass, RotateCcw, SlidersHorizontal, Sparkles } from 'lucide-react';
import {
  MedTechProduct,
  PhysicianScenario,
  TerritoryDataset,
  VolumeCadence,
  VolumeMode,
} from '@/lib/types';
import { findProductById, PRODUCT_REPOSITORY } from '@/lib/productRepository';
import { DEFAULT_WACO_VALLEY_DATASET } from '@/lib/defaultWacoValley';
import {
  computeHospitalStats,
  getDefaultCurrentUnits,
  getPhysRawVolume,
  getPhysTamAnnual,
  getScenarioKey,
} from '@/lib/territoryMath';
import TerritoryMap from '@/components/TerritoryMap';
import QuotaCommandBar from '@/components/QuotaCommandBar';
import AccountInspector from '@/components/AccountInspector';
import ProductRepositoryModal from '@/components/ProductRepositoryModal';

const STORAGE_KEY = 'territoryiq_state_v1';

export default function HomePage() {
  const [customProducts, setCustomProducts] = useState<MedTechProduct[]>([]);
  const [savedDatasets, setSavedDatasets] = useState<TerritoryDataset[]>([DEFAULT_WACO_VALLEY_DATASET]);
  const [activeDatasetId, setActiveDatasetId] = useState<string>(DEFAULT_WACO_VALLEY_DATASET.id);
  const [scenarios, setScenarios] = useState<Record<string, PhysicianScenario>>({});

  const [quotaUnits, setQuotaUnits] = useState<number>(120);
  const [asp, setAsp] = useState<number>(32000);
  const [payerMult, setPayerMult] = useState<number>(2.0);
  const [cadence, setCadence] = useState<VolumeCadence>('year');
  const [mode, setMode] = useState<VolumeMode>('target');

  const [selectedCcn, setSelectedCcn] = useState<string>(DEFAULT_WACO_VALLEY_DATASET.hospitals[0].ccn);
  const [activeTab, setActiveTab] = useState<'hospital' | 'ranker' | 'centers'>('hospital');
  const [flyRequest, setFlyRequest] = useState<{ center: [number, number]; zoom: number; nonce: number } | null>(null);

  const [repoOpen, setRepoOpen] = useState<boolean>(false);
  const [isBuilding, setIsBuilding] = useState<boolean>(false);
  const [buildError, setBuildError] = useState<string | null>(null);
  const [hydrated, setHydrated] = useState<boolean>(false);

  // Hydrate saved scenarios, custom products, and built territories from localStorage
  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed.customProducts)) setCustomProducts(parsed.customProducts);
        if (Array.isArray(parsed.savedDatasets) && parsed.savedDatasets.length > 0) {
          setSavedDatasets(parsed.savedDatasets);
          if (parsed.activeDatasetId) setActiveDatasetId(parsed.activeDatasetId);
        }
        if (parsed.scenarios && typeof parsed.scenarios === 'object') setScenarios(parsed.scenarios);
        if (typeof parsed.quotaUnits === 'number') setQuotaUnits(parsed.quotaUnits);
        if (typeof parsed.asp === 'number') setAsp(parsed.asp);
        if (typeof parsed.payerMult === 'number') setPayerMult(parsed.payerMult);
      }
    } catch {
      // ignore corrupt storage
    } finally {
      setHydrated(true);
    }
  }, []);

  // Persist user work automatically
  useEffect(() => {
    if (!hydrated) return;
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          customProducts,
          savedDatasets: savedDatasets.slice(0, 8),
          activeDatasetId,
          scenarios,
          quotaUnits,
          asp,
          payerMult,
        })
      );
    } catch {
      // ignore quota limits
    }
  }, [hydrated, customProducts, savedDatasets, activeDatasetId, scenarios, quotaUnits, asp, payerMult]);

  const allProducts = useMemo(() => [...customProducts, ...PRODUCT_REPOSITORY], [customProducts]);

  const dataset = useMemo(
    () => savedDatasets.find(d => d.id === activeDatasetId) || savedDatasets[0] || DEFAULT_WACO_VALLEY_DATASET,
    [savedDatasets, activeDatasetId]
  );

  const activeProduct = useMemo(
    () => findProductById(dataset.productId, customProducts) || PRODUCT_REPOSITORY[0],
    [dataset.productId, customProducts]
  );

  // Aggregate territory KPIs
  const totals = useMemo(() => {
    let tam = 0;
    let current = 0;
    let simulated = 0;
    for (const h of dataset.hospitals) {
      const st = computeHospitalStats(h, activeProduct, dataset.id, mode, payerMult, scenarios);
      tam += st.tam;
      current += st.current;
      simulated += st.simulated;
    }
    return { tam, current, simulated };
  }, [dataset, activeProduct, mode, payerMult, scenarios]);

  const handleSelectHospital = useCallback(
    (ccn: string, fly = false) => {
      setSelectedCcn(ccn);
      if (fly) {
        const h = dataset.hospitals.find(x => x.ccn === ccn);
        if (h && h.lat && h.lng) {
          setFlyRequest({ center: [h.lng, h.lat], zoom: 11.2, nonce: Date.now() });
        }
      }
    },
    [dataset.hospitals]
  );

  const handleUpdateScenario = useCallback(
    (npi: string, patch: Partial<PhysicianScenario>) => {
      setScenarios(prev => {
        const key = getScenarioKey(dataset.id, mode, npi);
        const phys = dataset.hospitals.flatMap(h => h.physicians).find(p => p.npi === npi);
        const def = phys ? getDefaultCurrentUnits(phys, activeProduct, mode, payerMult) : 0;
        const existing = prev[key] || { current: def, target: def, stage: def > 0 ? 'evaluating' : 'target', notes: '' };
        return {
          ...prev,
          [key]: { ...existing, ...patch },
        };
      });
    },
    [dataset, activeProduct, mode, payerMult]
  );

  const handleAddPhysician = useCallback(
    (ccn: string, name: string, annualEst: number, specialty: string) => {
      const primaryCode = activeProduct.cptCodes[0]?.code || 'CUSTOM';
      const formattedName = name.startsWith('Dr.') ? name : `Dr. ${name}`;
      const newPhys = {
        npi: `CUSTOM_${Date.now().toString(36)}`,
        name: formattedName,
        specialty,
        city: dataset.hospitals.find(h => h.ccn === ccn)?.city || '',
        primaryVolume: annualEst,
        secondaryVolume: 0,
        adjacentVolume: 0,
        volumeByCode: { [primaryCode]: annualEst },
        otherHospitals: [],
        openPayments2025: {},
        isCustom: true,
      };

      setSavedDatasets(prev =>
        prev.map(d =>
          d.id !== dataset.id
            ? d
            : {
                ...d,
                hospitals: d.hospitals.map(h =>
                  h.ccn !== ccn ? h : { ...h, physicians: [newPhys, ...h.physicians] }
                ),
              }
        )
      );
    },
    [dataset.id, dataset.hospitals, activeProduct.cptCodes]
  );

  const handleAutoBuildQuota = () => {
    let needed = quotaUnits - totals.simulated;
    if (needed <= 0) return;

    const candidates: Array<{ npi: string; baseSc: PhysicianScenario; upside: number; isActive: boolean }> = [];
    for (const h of dataset.hospitals) {
      for (const p of h.physicians) {
        const tam = getPhysTamAnnual(p, mode, payerMult);
        const raw = getPhysRawVolume(p, mode);
        const key = getScenarioKey(dataset.id, mode, p.npi);
        const def = getDefaultCurrentUnits(p, activeProduct, mode, payerMult);
        const sc = scenarios[key] || { current: def, target: def, stage: def > 0 ? 'evaluating' : 'target', notes: '' };
        const cap = Math.round(tam * 0.65);
        if (cap > sc.target) {
          candidates.push({ npi: p.npi, baseSc: sc, upside: cap - sc.target, isActive: raw > 0 });
        }
      }
    }

    candidates.sort((a, b) => Number(b.isActive) - Number(a.isActive) || b.upside - a.upside);

    const updates: Record<string, PhysicianScenario> = {};
    for (const c of candidates) {
      if (needed <= 0) break;
      const add = Math.min(c.upside, needed);
      const key = getScenarioKey(dataset.id, mode, c.npi);
      updates[key] = { ...c.baseSc, target: c.baseSc.target + add };
      needed -= add;
    }

    setScenarios(prev => ({ ...prev, ...updates }));
    setActiveTab('ranker');
  };

  const handleResetScenario = () => {
    setScenarios(prev => {
      const next: Record<string, PhysicianScenario> = {};
      const prefix = `${dataset.id}:${mode}:`;
      for (const [k, v] of Object.entries(prev)) {
        if (!k.startsWith(prefix)) next[k] = v;
      }
      return next;
    });
  };

  const handleBuildTerritory = async (product: MedTechProduct, geographyQuery: string) => {
    setBuildError(null);

    // Fast path: if user picked Edwards PASCAL + Waco-to-Valley, load our instant pre-warmed 24-hospital dataset
    if (product.id === 'edwards-pascal' && /waco.*valley/i.test(geographyQuery)) {
      setActiveDatasetId(DEFAULT_WACO_VALLEY_DATASET.id);
      setQuotaUnits(product.defaultQuotaUnits);
      setAsp(product.defaultAsp);
      setPayerMult(product.defaultPayerMult);
      setMode('target');
      setSelectedCcn(DEFAULT_WACO_VALLEY_DATASET.hospitals[0].ccn);
      setRepoOpen(false);
      return;
    }

    setIsBuilding(true);
    try {
      const params = new URLSearchParams({ q: geographyQuery });
      if (product.isCustom) {
        params.set('product', JSON.stringify(product));
      } else {
        params.set('productId', product.id);
      }
      const res = await fetch(`/api/territory/build?${params.toString()}`);
      if (!res.ok) {
        const errText = await res.text().catch(() => '');
        let msg = `Server returned HTTP ${res.status}`;
        try {
          const j = JSON.parse(errText);
          if (j?.error) msg = j.error;
        } catch {
          // non-json response
        }
        setBuildError(msg);
        return;
      }
      const data = await res.json();
      if (!data.dataset) {
        setBuildError(data.error || 'Could not build territory from CMS.');
        return;
      }

      const built = data.dataset as TerritoryDataset;
      if (built.hospitals.length === 0) {
        setBuildError('No CMS Medicare volume found for those CPT codes in that geography. Try a broader metro/state or different product.');
        return;
      }

      setSavedDatasets(prev => [built, ...prev.filter(x => x.id !== built.id)].slice(0, 8));
      setActiveDatasetId(built.id);
      setQuotaUnits(product.defaultQuotaUnits);
      setAsp(product.defaultAsp);
      setPayerMult(product.defaultPayerMult);
      setMode('target');
      setSelectedCcn(built.hospitals[0].ccn);
      setActiveTab('hospital');
      setRepoOpen(false);
    } catch (e) {
      setBuildError(`Failed to pull CMS data (${e instanceof Error ? e.message : 'network error'}). Please retry.`);
    } finally {
      setIsBuilding(false);
    }
  };

  return (
    <div className="app-shell">
      {/* Sticky Apple Translucent Top Bar */}
      <header className="top-nav">
        <div className="top-nav-inner">
          <div className="brand-group">
            <div className="brand-mark" aria-hidden="true">
              <Compass size={19} strokeWidth={2.2} />
            </div>
            <div style={{ minWidth: 0 }}>
              <h1 className="brand-title">TerritoryIQ</h1>
              <div className="brand-sub">Visual MedTech Territory &amp; Quota Planner</div>
            </div>
          </div>

          {/* Active Product + Territory Selector Pill */}
          <button
            type="button"
            id="btn-open-product-repo"
            className="context-pill"
            onClick={() => setRepoOpen(true)}
            title="Switch MedTech company, product, or territory geography"
          >
            <span className="context-pill-company">{activeProduct.company}</span>
            <span>{activeProduct.name}</span>
            <span style={{ color: 'var(--text-tertiary)' }}>·</span>
            <span style={{ color: 'var(--text-secondary)' }}>{dataset.territoryLabel}</span>
            <ChevronDown size={15} color="var(--text-tertiary)" />
          </button>

          {/* Actions */}
          <div className="nav-actions">
            {savedDatasets.length > 1 && (
              <select
                aria-label="Saved Territories"
                value={dataset.id}
                onChange={e => {
                  const next = savedDatasets.find(d => d.id === e.target.value);
                  if (next) {
                    setActiveDatasetId(next.id);
                    const p = findProductById(next.productId, customProducts);
                    if (p) {
                      setQuotaUnits(p.defaultQuotaUnits);
                      setAsp(p.defaultAsp);
                      setPayerMult(p.defaultPayerMult);
                    }
                    if (next.hospitals[0]) setSelectedCcn(next.hospitals[0].ccn);
                  }
                }}
                className="btn-secondary"
                style={{ paddingRight: 10 }}
              >
                {savedDatasets.map(d => (
                  <option key={d.id} value={d.id}>
                    {d.territoryLabel} ({d.productName.split(' ')[0]})
                  </option>
                ))}
              </select>
            )}

            <button
              type="button"
              className="btn-secondary"
              onClick={() => setRepoOpen(true)}
            >
              <SlidersHorizontal size={14} />
              Product Repo
            </button>

            <button
              type="button"
              className="btn-secondary"
              onClick={handleResetScenario}
              title="Reset current What-If sliders to baseline"
            >
              <RotateCcw size={14} />
              Reset
            </button>

            <button
              type="button"
              id="btn-auto-build-quota"
              className="btn-primary"
              onClick={handleAutoBuildQuota}
            >
              <Sparkles size={14} />
              Auto-Build Path to 100%
            </button>
          </div>
        </div>
      </header>

      {/* Workspace */}
      <main className="workspace">
        {/* Quota Ring & Command Strip */}
        <QuotaCommandBar
          product={activeProduct}
          tamUnits={totals.tam}
          currentUnits={totals.current}
          simulatedUnits={totals.simulated}
          quotaUnits={quotaUnits}
          asp={asp}
          payerMult={payerMult}
          cadence={cadence}
          mode={mode}
          onQuotaUnitsChange={setQuotaUnits}
          onAspChange={setAsp}
          onPayerMultChange={setPayerMult}
          onCadenceChange={setCadence}
          onModeChange={setMode}
        />

        {/* Spatial Split: Real MapLibre Vector Map + Apple Inspector Sheet */}
        <div className="spatial-grid">
          <TerritoryMap
            dataset={dataset}
            product={activeProduct}
            mode={mode}
            cadence={cadence}
            payerMult={payerMult}
            scenarios={scenarios}
            selectedCcn={selectedCcn}
            onSelectHospital={(ccn) => handleSelectHospital(ccn, false)}
            flyRequest={flyRequest}
          />

          <AccountInspector
            dataset={dataset}
            product={activeProduct}
            mode={mode}
            cadence={cadence}
            quotaUnits={quotaUnits}
            asp={asp}
            payerMult={payerMult}
            scenarios={scenarios}
            selectedCcn={selectedCcn}
            activeTab={activeTab}
            onTabChange={setActiveTab}
            onSelectHospital={handleSelectHospital}
            onUpdateScenario={handleUpdateScenario}
            onAddPhysician={handleAddPhysician}
          />
        </div>

        {/* Clean Footnote */}
        <footer
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 8,
            fontSize: 12,
            color: 'var(--text-tertiary)',
            padding: '0 4px',
          }}
        >
          <span>{dataset.sourceNote}</span>
          <span>
            {dataset.yoySummary ? `${dataset.yoySummary} · ` : ''}
            All slider edits, stages, custom doctors &amp; notes save automatically in your browser.
          </span>
        </footer>
      </main>

      {/* Product Repository & Territory Builder Modal */}
      <ProductRepositoryModal
        isOpen={repoOpen}
        onClose={() => setRepoOpen(false)}
        products={allProducts}
        selectedProduct={activeProduct}
        currentTerritoryLabel={dataset.territoryLabel}
        isBuilding={isBuilding}
        buildError={buildError}
        onAddCustomProduct={prod => setCustomProducts(prev => [prod, ...prev])}
        onBuildTerritory={handleBuildTerritory}
      />
    </div>
  );
}
