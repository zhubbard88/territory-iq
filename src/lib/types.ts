export interface CptCodeSpec {
  code: string;
  label: string;
  role: 'primary' | 'secondary' | 'adjacent';
}

export interface MedTechProduct {
  id: string;
  name: string;
  company: string;
  category: string;
  subcategory: string;
  description: string;
  cptCodes: CptCodeSpec[];
  drgCodes: string[];
  defaultAsp: number;
  defaultQuotaUnits: number;
  defaultPayerMult: number;
  competitors: string[];
  openPaymentsKeywords: string[];
  isCustom?: boolean;
}

export interface TerritoryPhysician {
  npi: string;
  name: string;
  specialty: string;
  city: string;
  primaryVolume: number;
  secondaryVolume: number;
  adjacentVolume: number;
  volumeByCode: Record<string, number>;
  otherHospitals: string[];
  openPayments2025: Record<string, number>;
  isCustom?: boolean;
}

export interface TerritoryHospital {
  ccn: string;
  name: string;
  street: string;
  city: string;
  state: string;
  zip: string;
  lat: number;
  lng: number;
  region: string;
  primaryDrg: number;
  secondaryDrg: number;
  physicians: TerritoryPhysician[];
}

export interface RegionView {
  id: string;
  label: string;
  center: [number, number]; // [lng, lat]
  zoom: number;
}

export interface TerritoryDataset {
  id: string;
  territoryLabel: string;
  productId: string;
  productName: string;
  company: string;
  category: string;
  stateCode: string;
  yoySummary?: string;
  defaultCenter: [number, number]; // [lng, lat]
  defaultZoom: number;
  regionViews: RegionView[];
  hospitals: TerritoryHospital[];
  sourceNote: string;
  builtAt: string;
}

export type SalesStage = 'target' | 'evaluating' | 'converting' | 'champion';

export interface PhysicianScenario {
  current: number;
  target: number;
  stage?: SalesStage;
  notes?: string;
}

export type VolumeCadence = 'year' | 'month' | 'week';
export type VolumeMode = 'target' | 'adjacent' | 'all';
export type BasemapStyle = 'voyager' | 'positron' | 'dark';
