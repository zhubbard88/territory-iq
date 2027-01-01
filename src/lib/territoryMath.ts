import {
  MedTechProduct,
  PhysicianScenario,
  TerritoryHospital,
  TerritoryPhysician,
  VolumeCadence,
  VolumeMode,
} from './types';

export function getPhysRawVolume(p: TerritoryPhysician, mode: VolumeMode): number {
  if (mode === 'target') return p.primaryVolume + p.secondaryVolume;
  if (mode === 'adjacent') return p.adjacentVolume;
  return p.primaryVolume + p.secondaryVolume + p.adjacentVolume;
}

export function getPhysTamAnnual(
  p: TerritoryPhysician,
  mode: VolumeMode,
  payerMult: number
): number {
  const raw = getPhysRawVolume(p, mode);
  if (raw > 0) return Math.round(raw * payerMult);

  // Whitespace potential: adjacent-procedure operator (e.g., high-volume TAVR doc not yet doing TMTT >=11)
  if (mode === 'target' && p.adjacentVolume >= 16) {
    return Math.max(6, Math.round(p.adjacentVolume * payerMult * 0.22));
  }
  return 0;
}

export function getDefaultCurrentUnits(
  p: TerritoryPhysician,
  product: MedTechProduct,
  mode: VolumeMode,
  payerMult: number
): number {
  const tam = getPhysTamAnnual(p, mode, payerMult);
  const raw = getPhysRawVolume(p, mode);
  if (raw <= 0 || tam <= 0) return 0;

  // Use 2025 Open Payments affinity for the product's own company vs competitors as an editable starting baseline
  const ownKey = (product.openPaymentsKeywords[0] || product.company).toLowerCase();
  let ownPay = 0;
  let maxCompPay = 0;
  for (const [k, amt] of Object.entries(p.openPayments2025 || {})) {
    if (k.toLowerCase().includes(ownKey) || ownKey.includes(k.toLowerCase())) {
      ownPay += amt;
    } else if (amt > maxCompPay) {
      maxCompPay = amt;
    }
  }

  let share = 0.16;
  if (ownPay >= 5000 && ownPay >= maxCompPay) share = 0.42;
  else if (ownPay >= 400) share = 0.26;
  else if (maxCompPay >= 10000) share = 0.10;
  return Math.round(tam * share);
}

export function getScenarioKey(datasetId: string, mode: VolumeMode, npi: string): string {
  return `${datasetId}:${mode}:${npi}`;
}

export interface HospitalStats {
  tam: number;
  current: number;
  simulated: number;
  rawCms: number;
  capturePct: number;
  status: 'captured' | 'growth' | 'whitespace';
}

export function computeHospitalStats(
  h: TerritoryHospital,
  product: MedTechProduct,
  datasetId: string,
  mode: VolumeMode,
  payerMult: number,
  scenarios: Record<string, PhysicianScenario>
): HospitalStats {
  let tam = 0;
  let current = 0;
  let simulated = 0;
  let rawCms = 0;

  for (const p of h.physicians) {
    const pTam = getPhysTamAnnual(p, mode, payerMult);
    const pRaw = getPhysRawVolume(p, mode);
    const key = getScenarioKey(datasetId, mode, p.npi);
    const sc = scenarios[key];
    const defCurr = getDefaultCurrentUnits(p, product, mode, payerMult);
    const currVal = sc ? sc.current : defCurr;
    const simVal = sc ? sc.target : defCurr;

    tam += pTam;
    rawCms += pRaw;
    current += currVal;
    simulated += simVal;
  }

  if (tam === 0 && (h.primaryDrg > 0 || h.secondaryDrg > 0)) {
    const baseDrg = h.primaryDrg > 0 ? h.primaryDrg : Math.round(h.secondaryDrg * 0.45);
    tam = mode === 'target'
      ? Math.round(baseDrg * payerMult * 0.2)
      : Math.round(baseDrg * payerMult);
  }

  if (tam === 0) {
    // Baseline marker floor for regional expansion hospitals (e.g. Laredo/Brownsville/Harlingen MA-heavy markets)
    tam = mode === 'target' ? 8 : 16;
  }

  const capturePct = tam > 0 ? simulated / tam : 0;
  let status: HospitalStats['status'] = 'whitespace';
  if (simulated > 0 && capturePct >= 0.35) status = 'captured';
  else if (rawCms > 0 || simulated > 0) status = 'growth';

  return { tam, current, simulated, rawCms, capturePct, status };
}

export function formatCadence(annualUnits: number, cadence: VolumeCadence): string {
  if (cadence === 'year') return `${Math.round(annualUnits).toLocaleString()}/yr`;
  if (cadence === 'month') return `${(annualUnits / 12).toFixed(1)}/mo`;
  return `${(annualUnits / 52).toFixed(1)}/wk`;
}

export function formatMoney(val: number): string {
  const abs = Math.abs(val);
  const sign = val < 0 ? '-' : '';
  if (abs >= 1e6) return `${sign}$${(abs / 1e6).toFixed(2)}M`;
  if (abs >= 1e3) return `${sign}$${Math.round(abs / 1e3).toLocaleString()}k`;
  return `${sign}$${Math.round(abs).toLocaleString()}`;
}
