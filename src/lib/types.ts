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

export type NoteSentiment = 'positive' | 'neutral' | 'attention';

export interface AccountNoteActionItem {
  text: string;
  done: boolean;
}

export interface OrganizedNotePayload {
  keyIntel: string[];
  stakeholders: string[];
  objections: string[];
  actionItems: AccountNoteActionItem[];
  sentiment: NoteSentiment;
  recordedViaVoice: boolean;
  durationSec?: number;
}

export interface AccountNote {
  id: string;
  datasetId: string;
  ccn: string;
  hospitalName: string;
  rawTranscript: string;
  summary: string;
  organized: OrganizedNotePayload;
  createdAtIso: string;
}

export type RepPacingStatus = 'overachieving' | 'on_track' | 'watch' | 'at_risk';

export interface TeamRep {
  id: string;
  repName: string;
  territoryLabel: string;
  regionName: string;
  productId: string;
  productName: string;
  quotaUnits: number;
  asp: number;
  currentUnits: number;
  forecastUnits: number;
  tamUnits: number;
  activeAccounts: number;
  totalAccounts: number;
  status: RepPacingStatus;
  coachingNotes: string;
  recentHighlights: string;
  lat: number;
  lng: number;
  linkedDatasetId?: string;
  isPrimaryRep?: boolean;
}

export type AppRoleView = 'rep' | 'leadership';
export type VolumeCadence = 'year' | 'month' | 'week';
export type VolumeMode = 'target' | 'adjacent' | 'all';
export type BasemapStyle = 'voyager' | 'positron' | 'dark';
