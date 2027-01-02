'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  Cloud,
  Compass,
  ExternalLink,
  LogIn,
  LogOut,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import { onAuthStateChanged, User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  AccountNote,
  AppRoleView,
  MedTechProduct,
  OrganizedNotePayload,
  PhysicianScenario,
  RepPacingStatus,
  TeamRep,
  TerritoryDataset,
  VolumeCadence,
  VolumeMode,
} from '@/lib/types';
import { findProductById, PRODUCT_REPOSITORY } from '@/lib/productRepository';
import { DEFAULT_WACO_VALLEY_DATASET } from '@/lib/defaultWacoValley';
import { DEFAULT_TEAM_REPS } from '@/lib/defaultTeamReps';
import {
  computeHospitalStats,
  getDefaultCurrentUnits,
  getPhysRawVolume,
  getPhysTamAnnual,
  getScenarioKey,
} from '@/lib/territoryMath';
import {
  auth,
  db,
  handleFirestoreError,
  OperationType,
  sanitizeDocId,
  signInWithGoogle,
  signOutUser,
} from '@/lib/firebase';
import TerritoryMap from '@/components/TerritoryMap';
import QuotaCommandBar from '@/components/QuotaCommandBar';
import AccountInspector from '@/components/AccountInspector';
import ProductRepositoryModal from '@/components/ProductRepositoryModal';
import LeadershipDashboard from '@/components/LeadershipDashboard';

const VALID_MODES: VolumeMode[] = ['target', 'adjacent', 'all'];
const VALID_STAGES: PhysicianScenario['stage'][] = ['target', 'evaluating', 'converting', 'champion'];
const VALID_REP_STATUSES: RepPacingStatus[] = ['overachieving', 'on_track', 'watch', 'at_risk'];

function serializeTerritorySafe(ds: TerritoryDataset): string {
  const full = JSON.stringify(ds);
  if (full.length <= 245000) return full;
  const copy: TerritoryDataset = { ...ds, hospitals: [...ds.hospitals] };
  while (copy.hospitals.length > 1 && JSON.stringify(copy).length > 245000) {
    copy.hospitals.pop();
  }
  return JSON.stringify(copy).slice(0, 249500);
}

function derivePacingStatus(forecast: number, quota: number): RepPacingStatus {
  if (quota <= 0) return 'on_track';
  const pct = (forecast / quota) * 100;
  if (pct >= 105) return 'overachieving';
  if (pct >= 92) return 'on_track';
  if (pct >= 78) return 'watch';
  return 'at_risk';
}

export default function HomePage() {
  const [roleView, setRoleView] = useState<AppRoleView>('rep');
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState<boolean>(false);
  const [signingIn, setSigningIn] = useState<boolean>(false);
  const [authNotice, setAuthNotice] = useState<{ message: string; standaloneUrl?: string } | null>(null);
  const [syncState, setSyncState] = useState<'idle' | 'saving' | 'saved'>('idle');
  const [hasUnsavedDraft, setHasUnsavedDraft] = useState<boolean>(false);

  const [customProducts, setCustomProducts] = useState<MedTechProduct[]>([]);
  const [savedDatasets, setSavedDatasets] = useState<TerritoryDataset[]>([DEFAULT_WACO_VALLEY_DATASET]);
  const [activeDatasetId, setActiveDatasetId] = useState<string>(DEFAULT_WACO_VALLEY_DATASET.id);
  const [scenarios, setScenarios] = useState<Record<string, PhysicianScenario>>({});
  const [accountNotes, setAccountNotes] = useState<AccountNote[]>([]);
  const [teamReps, setTeamReps] = useState<TeamRep[]>(DEFAULT_TEAM_REPS);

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

  // Refs for clean async & listener coordination
  const knownDocsRef = useRef<Set<string>>(new Set());
  const savedSettingsRef = useRef<Record<string, { quotaUnits: number; asp: number; payerMult: number }>>({});
  const scenarioTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
  const repTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
  const settingsTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const activeDatasetIdRef = useRef<string>(activeDatasetId);
  const scenariosRef = useRef<Record<string, PhysicianScenario>>(scenarios);
  const accountNotesRef = useRef<AccountNote[]>(accountNotes);
  const teamRepsRef = useRef<TeamRep[]>(teamReps);

  useEffect(() => {
    activeDatasetIdRef.current = activeDatasetId;
  }, [activeDatasetId]);

  useEffect(() => {
    scenariosRef.current = scenarios;
  }, [scenarios]);

  useEffect(() => {
    accountNotesRef.current = accountNotes;
  }, [accountNotes]);

  useEffect(() => {
    teamRepsRef.current = teamReps;
  }, [teamReps]);

  const allProducts = useMemo(() => [...customProducts, ...PRODUCT_REPOSITORY], [customProducts]);

  const dataset = useMemo(
    () => savedDatasets.find(d => d.id === activeDatasetId) || savedDatasets[0] || DEFAULT_WACO_VALLEY_DATASET,
    [savedDatasets, activeDatasetId]
  );

  const activeProduct = useMemo(
    () => findProductById(dataset.productId, customProducts) || PRODUCT_REPOSITORY[0],
    [dataset.productId, customProducts]
  );

  // Aggregate territory KPIs for Rep View
  const totals = useMemo(() => {
    let tam = 0;
    let current = 0;
    let simulated = 0;
    let activeAccounts = 0;
    for (const h of dataset.hospitals) {
      const st = computeHospitalStats(h, activeProduct, dataset.id, mode, payerMult, scenarios);
      tam += st.tam;
      current += st.current;
      simulated += st.simulated;
      if (st.simulated > 0 || st.rawCms > 0) activeAccounts += 1;
    }
    return { tam, current, simulated, activeAccounts, totalAccounts: dataset.hospitals.length };
  }, [dataset, activeProduct, mode, payerMult, scenarios]);

  // Dynamically sync the primary rep row in RSD/AVP view with live Rep View numbers & latest voice note
  const liveTeamReps = useMemo(() => {
    const latestNote = accountNotes[0];
    return teamReps.map(rep => {
      if (!rep.isPrimaryRep) return rep;
      return {
        ...rep,
        territoryLabel: dataset.territoryLabel,
        productId: activeProduct.id,
        productName: activeProduct.name,
        quotaUnits,
        asp,
        currentUnits: totals.current,
        forecastUnits: totals.simulated,
        tamUnits: totals.tam,
        activeAccounts: totals.activeAccounts,
        totalAccounts: totals.totalAccounts,
        status: derivePacingStatus(totals.simulated, quotaUnits),
        linkedDatasetId: dataset.id,
        recentHighlights: latestNote
          ? `${latestNote.hospitalName}: ${latestNote.summary.slice(0, 120)}`
          : rep.recentHighlights,
      };
    });
  }, [teamReps, dataset, activeProduct, quotaUnits, asp, totals, accountNotes]);

  // Firestore Upsert Helper (respects immutable fields & serverTimestamp rules)
  const upsertDocument = useCallback(
    async (
      colName: 'territories' | 'scenarios' | 'customProducts' | 'accountNotes' | 'teamReps',
      docId: string,
      createFields: Record<string, unknown>,
      mutableFields: Record<string, unknown>
    ) => {
      const ref = doc(db, colName, docId);
      const cacheKey = `${colName}/${docId}`;
      setSyncState('saving');
      try {
        if (knownDocsRef.current.has(cacheKey)) {
          await updateDoc(ref, { ...mutableFields, updatedAt: serverTimestamp() });
        } else {
          try {
            await setDoc(ref, {
              ...createFields,
              ...mutableFields,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
            knownDocsRef.current.add(cacheKey);
          } catch (createErr) {
            await updateDoc(ref, { ...mutableFields, updatedAt: serverTimestamp() });
            knownDocsRef.current.add(cacheKey);
            void createErr;
          }
        }
        setSyncState('saved');
        setHasUnsavedDraft(false);
      } catch (err) {
        setSyncState('idle');
        setAuthNotice({ message: 'Could not save changes to your cloud plan. Please try again.' });
        try {
          handleFirestoreError(err, OperationType.WRITE, cacheKey);
        } catch {
          // Structured error logged inside handleFirestoreError
        }
      }
    },
    []
  );

  const persistTerritoryDoc = useCallback(
    async (
      uid: string,
      ds: TerritoryDataset,
      prod: MedTechProduct,
      qUnits: number,
      unitAsp: number,
      pMult: number
    ) => {
      const safeDatasetId = (ds.id || 'default').slice(0, 120);
      const docId = sanitizeDocId(`${uid}_${safeDatasetId}`);
      const safeState = (ds.stateCode || 'TX').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
      await upsertDocument(
        'territories',
        docId,
        { ownerId: uid, datasetId: safeDatasetId },
        {
          territoryLabel: (ds.territoryLabel || 'Custom Territory').slice(0, 140),
          productId: (ds.productId || prod.id).slice(0, 120),
          productName: (ds.productName || prod.name).slice(0, 160),
          company: (ds.company || prod.company).slice(0, 120),
          category: (ds.category || prod.category).slice(0, 100),
          stateCode: safeState.length >= 2 ? safeState : 'TX',
          quotaUnits: Math.min(1000000, Math.max(1, Math.round(Number(qUnits) || 120))),
          asp: Math.min(10000000, Math.max(1, Math.round(Number(unitAsp) || 32000))),
          payerMult: Math.min(5.0, Math.max(1.0, Number(Number(pMult || 2.0).toFixed(2)))),
          datasetJson: serializeTerritorySafe(ds),
        }
      );
    },
    [upsertDocument]
  );

  const persistScenarioDoc = useCallback(
    async (
      uid: string,
      dsId: string,
      volMode: VolumeMode,
      npi: string,
      sc: PhysicianScenario
    ) => {
      const safeDatasetId = dsId.slice(0, 120);
      const safeMode: VolumeMode = VALID_MODES.includes(volMode) ? volMode : 'target';
      const safeNpi = npi.slice(0, 64);
      const safeStage: PhysicianScenario['stage'] = VALID_STAGES.includes(sc.stage) ? sc.stage : 'target';
      const docId = sanitizeDocId(`${uid}_${safeDatasetId}_${safeMode}_${safeNpi}`);

      await upsertDocument(
        'scenarios',
        docId,
        { ownerId: uid, datasetId: safeDatasetId, mode: safeMode, npi: safeNpi },
        {
          currentUnits: Math.min(100000, Math.max(0, Math.round(Number(sc.current) || 0))),
          targetUnits: Math.min(100000, Math.max(0, Math.round(Number(sc.target) || 0))),
          stage: safeStage,
          notes: String(sc.notes || '').slice(0, 2000),
        }
      );
    },
    [upsertDocument]
  );

  const persistCustomProductDoc = useCallback(
    async (uid: string, prod: MedTechProduct) => {
      const safeProdId = prod.id.slice(0, 120);
      const docId = sanitizeDocId(`${uid}_${safeProdId}`);
      await upsertDocument(
        'customProducts',
        docId,
        { ownerId: uid, productId: safeProdId },
        {
          name: (prod.name || 'Custom Product').slice(0, 160),
          company: (prod.company || 'Custom MedTech').slice(0, 120),
          category: (prod.category || 'Surgical Robotics & Specialty').slice(0, 100),
          productJson: JSON.stringify(prod).slice(0, 15900),
        }
      );
    },
    [upsertDocument]
  );

  const persistAccountNoteDoc = useCallback(
    async (uid: string, note: AccountNote) => {
      const safeNoteId = note.id.slice(0, 120);
      const safeDatasetId = (note.datasetId || activeDatasetIdRef.current || 'default').slice(0, 120);
      const safeCcn = (note.ccn || 'UNKNOWN').slice(0, 32);
      const docId = sanitizeDocId(`${uid}_${safeNoteId}`);
      await upsertDocument(
        'accountNotes',
        docId,
        { ownerId: uid, noteId: safeNoteId, datasetId: safeDatasetId, ccn: safeCcn },
        {
          hospitalName: (note.hospitalName || 'Hospital Account').slice(0, 160),
          rawTranscript: String(note.rawTranscript || '').slice(0, 8000),
          summary: String(note.summary || '').slice(0, 1000),
          organizedJson: JSON.stringify(note.organized).slice(0, 15900),
          createdAtIso: (note.createdAtIso || new Date().toISOString()).slice(0, 64),
        }
      );
    },
    [upsertDocument]
  );

  const persistTeamRepDoc = useCallback(
    async (uid: string, rep: TeamRep) => {
      const safeRepId = rep.id.slice(0, 120);
      const docId = sanitizeDocId(`${uid}_${safeRepId}`);
      const safeStatus: RepPacingStatus = VALID_REP_STATUSES.includes(rep.status) ? rep.status : 'on_track';
      await upsertDocument(
        'teamReps',
        docId,
        { ownerId: uid, repId: safeRepId },
        {
          repName: (rep.repName || 'Territory Rep').slice(0, 120),
          territoryLabel: (rep.territoryLabel || 'Territory').slice(0, 140),
          regionName: (rep.regionName || 'Region').slice(0, 100),
          productId: (rep.productId || 'edwards-pascal').slice(0, 120),
          productName: (rep.productName || 'PASCAL Precision').slice(0, 160),
          quotaUnits: Math.min(1000000, Math.max(1, Math.round(Number(rep.quotaUnits) || 100))),
          asp: Math.min(10000000, Math.max(1, Math.round(Number(rep.asp) || 10000))),
          currentUnits: Math.min(1000000, Math.max(0, Math.round(Number(rep.currentUnits) || 0))),
          forecastUnits: Math.min(1000000, Math.max(0, Math.round(Number(rep.forecastUnits) || 0))),
          tamUnits: Math.min(5000000, Math.max(0, Math.round(Number(rep.tamUnits) || 0))),
          activeAccounts: Math.min(10000, Math.max(0, Math.round(Number(rep.activeAccounts) || 0))),
          totalAccounts: Math.min(10000, Math.max(0, Math.round(Number(rep.totalAccounts) || 0))),
          status: safeStatus,
          coachingNotes: String(rep.coachingNotes || '').slice(0, 3000),
          recentHighlights: String(rep.recentHighlights || '').slice(0, 1000),
          lat: Math.min(90, Math.max(-90, Number(rep.lat) || 31.0)),
          lng: Math.min(180, Math.max(-180, Number(rep.lng) || -98.0)),
          linkedDatasetId: String(rep.linkedDatasetId || '').slice(0, 120),
          isPrimaryRep: Boolean(rep.isPrimaryRep),
        }
      );
    },
    [upsertDocument]
  );

  // Firebase Auth listener + scoped real-time Firestore subscriptions across all 5 collections
  useEffect(() => {
    let unsubTerritories: (() => void) | null = null;
    let unsubScenarios: (() => void) | null = null;
    let unsubProducts: (() => void) | null = null;
    let unsubNotes: (() => void) | null = null;
    let unsubTeamReps: (() => void) | null = null;
    let initialTerritoryApplied = false;

    const cleanupSnapshots = () => {
      unsubTerritories?.();
      unsubScenarios?.();
      unsubProducts?.();
      unsubNotes?.();
      unsubTeamReps?.();
      unsubTerritories = null;
      unsubScenarios = null;
      unsubProducts = null;
      unsubNotes = null;
      unsubTeamReps = null;
    };

    const unsubAuth = onAuthStateChanged(auth, nextUser => {
      cleanupSnapshots();
      setUser(nextUser);
      setAuthReady(true);

      if (!nextUser) {
        knownDocsRef.current.clear();
        savedSettingsRef.current = {};
        setSyncState('idle');
        return;
      }

      const uid = nextUser.uid;
      setAuthNotice(null);

      // 1. Territories
      unsubTerritories = onSnapshot(
        query(collection(db, 'territories'), where('ownerId', '==', uid)),
        snap => {
          const parsedDatasets: TerritoryDataset[] = [];
          const nextSettings: Record<string, { quotaUnits: number; asp: number; payerMult: number }> = {};

          snap.forEach(d => {
            knownDocsRef.current.add(`territories/${d.id}`);
            const data = d.data();
            if (typeof data.datasetJson === 'string') {
              try {
                const ds = JSON.parse(data.datasetJson) as TerritoryDataset;
                if (ds && ds.id && Array.isArray(ds.hospitals)) {
                  parsedDatasets.push(ds);
                  nextSettings[ds.id] = {
                    quotaUnits: Number(data.quotaUnits) || 120,
                    asp: Number(data.asp) || 32000,
                    payerMult: Number(data.payerMult) || 2.0,
                  };
                }
              } catch {
                // ignore malformed doc
              }
            }
          });

          savedSettingsRef.current = nextSettings;

          if (parsedDatasets.length > 0) {
            setSavedDatasets(prev => {
              const mergedMap = new Map<string, TerritoryDataset>();
              for (const ds of parsedDatasets) mergedMap.set(ds.id, ds);
              for (const ds of prev) {
                if (!mergedMap.has(ds.id)) mergedMap.set(ds.id, ds);
              }
              if (!mergedMap.has(DEFAULT_WACO_VALLEY_DATASET.id)) {
                mergedMap.set(DEFAULT_WACO_VALLEY_DATASET.id, DEFAULT_WACO_VALLEY_DATASET);
              }
              return Array.from(mergedMap.values()).slice(0, 10);
            });

            if (!initialTerritoryApplied) {
              initialTerritoryApplied = true;
              const activeSaved = nextSettings[activeDatasetIdRef.current];
              if (activeSaved) {
                setQuotaUnits(activeSaved.quotaUnits);
                setAsp(activeSaved.asp);
                setPayerMult(activeSaved.payerMult);
              }
            }
          }
          setSyncState('saved');
        },
        err => {
          setAuthNotice({ message: 'Unable to load saved territories right now.' });
          try {
            handleFirestoreError(err, OperationType.LIST, 'territories');
          } catch {
            // logged
          }
        }
      );

      // 2. Physician Scenarios
      unsubScenarios = onSnapshot(
        query(collection(db, 'scenarios'), where('ownerId', '==', uid)),
        snap => {
          const remoteScenarios: Record<string, PhysicianScenario> = {};
          snap.forEach(d => {
            knownDocsRef.current.add(`scenarios/${d.id}`);
            const data = d.data();
            const key = getScenarioKey(
              String(data.datasetId || ''),
              (data.mode as VolumeMode) || 'target',
              String(data.npi || '')
            );
            remoteScenarios[key] = {
              current: Number(data.currentUnits) || 0,
              target: Number(data.targetUnits) || 0,
              stage: (data.stage as PhysicianScenario['stage']) || 'target',
              notes: String(data.notes || ''),
            };
          });
          setScenarios(remoteScenarios);
        },
        err => {
          try {
            handleFirestoreError(err, OperationType.LIST, 'scenarios');
          } catch {
            // logged
          }
        }
      );

      // 3. Custom Products
      unsubProducts = onSnapshot(
        query(collection(db, 'customProducts'), where('ownerId', '==', uid)),
        snap => {
          const loaded: MedTechProduct[] = [];
          snap.forEach(d => {
            knownDocsRef.current.add(`customProducts/${d.id}`);
            const data = d.data();
            if (typeof data.productJson === 'string') {
              try {
                const prod = JSON.parse(data.productJson) as MedTechProduct;
                if (prod && prod.id && prod.name) loaded.push(prod);
              } catch {
                // ignore
              }
            }
          });
          setCustomProducts(loaded);
        },
        err => {
          try {
            handleFirestoreError(err, OperationType.LIST, 'customProducts');
          } catch {
            // logged
          }
        }
      );

      // 4. Account Voice & Field Notes
      unsubNotes = onSnapshot(
        query(collection(db, 'accountNotes'), where('ownerId', '==', uid)),
        snap => {
          const loaded: AccountNote[] = [];
          snap.forEach(d => {
            knownDocsRef.current.add(`accountNotes/${d.id}`);
            const data = d.data();
            if (typeof data.organizedJson === 'string') {
              try {
                const organized = JSON.parse(data.organizedJson) as OrganizedNotePayload;
                loaded.push({
                  id: String(data.noteId || d.id),
                  datasetId: String(data.datasetId || ''),
                  ccn: String(data.ccn || ''),
                  hospitalName: String(data.hospitalName || ''),
                  rawTranscript: String(data.rawTranscript || ''),
                  summary: String(data.summary || ''),
                  organized,
                  createdAtIso: String(data.createdAtIso || new Date().toISOString()),
                });
              } catch {
                // ignore malformed note
              }
            }
          });
          loaded.sort((a, b) => b.createdAtIso.localeCompare(a.createdAtIso));
          setAccountNotes(loaded);
        },
        err => {
          try {
            handleFirestoreError(err, OperationType.LIST, 'accountNotes');
          } catch {
            // logged
          }
        }
      );

      // 5. RSD / AVP Team Reps
      unsubTeamReps = onSnapshot(
        query(collection(db, 'teamReps'), where('ownerId', '==', uid)),
        snap => {
          const loaded: TeamRep[] = [];
          snap.forEach(d => {
            knownDocsRef.current.add(`teamReps/${d.id}`);
            const data = d.data();
            loaded.push({
              id: String(data.repId || d.id),
              repName: String(data.repName || 'Territory Rep'),
              territoryLabel: String(data.territoryLabel || ''),
              regionName: String(data.regionName || 'Region'),
              productId: String(data.productId || 'edwards-pascal'),
              productName: String(data.productName || 'PASCAL Precision'),
              quotaUnits: Number(data.quotaUnits) || 120,
              asp: Number(data.asp) || 32000,
              currentUnits: Number(data.currentUnits) || 0,
              forecastUnits: Number(data.forecastUnits) || 0,
              tamUnits: Number(data.tamUnits) || 0,
              activeAccounts: Number(data.activeAccounts) || 0,
              totalAccounts: Number(data.totalAccounts) || 0,
              status: (data.status as RepPacingStatus) || 'on_track',
              coachingNotes: String(data.coachingNotes || ''),
              recentHighlights: String(data.recentHighlights || ''),
              lat: Number(data.lat) || 31.0,
              lng: Number(data.lng) || -98.0,
              linkedDatasetId: String(data.linkedDatasetId || ''),
              isPrimaryRep: Boolean(data.isPrimaryRep),
            });
          });
          if (loaded.length > 0) {
            setTeamReps(loaded);
          }
        },
        err => {
          try {
            handleFirestoreError(err, OperationType.LIST, 'teamReps');
          } catch {
            // logged
          }
        }
      );
    });

    return () => {
      cleanupSnapshots();
      unsubAuth();
      for (const timer of scenarioTimersRef.current.values()) clearTimeout(timer);
      scenarioTimersRef.current.clear();
      for (const timer of repTimersRef.current.values()) clearTimeout(timer);
      repTimersRef.current.clear();
      if (settingsTimerRef.current) clearTimeout(settingsTimerRef.current);
    };
  }, []);

  const flushLocalDraftToCloud = useCallback(
    async (signedInUser: User) => {
      const uid = signedInUser.uid;
      await persistTerritoryDoc(uid, dataset, activeProduct, quotaUnits, asp, payerMult);

      const writes: Promise<void>[] = [];
      for (const prod of customProducts) {
        writes.push(persistCustomProductDoc(uid, prod));
      }
      for (const [key, sc] of Object.entries(scenariosRef.current)) {
        const firstColon = key.indexOf(':');
        const secondColon = key.indexOf(':', firstColon + 1);
        if (firstColon > 0 && secondColon > firstColon) {
          const dsId = key.slice(0, firstColon);
          const scMode = key.slice(firstColon + 1, secondColon) as VolumeMode;
          const npi = key.slice(secondColon + 1);
          writes.push(persistScenarioDoc(uid, dsId, scMode, npi, sc));
        }
      }
      for (const note of accountNotesRef.current) {
        writes.push(persistAccountNoteDoc(uid, note));
      }
      for (const rep of teamRepsRef.current) {
        writes.push(persistTeamRepDoc(uid, rep));
      }
      await Promise.all(writes);
    },
    [
      dataset,
      activeProduct,
      quotaUnits,
      asp,
      payerMult,
      customProducts,
      persistTerritoryDoc,
      persistCustomProductDoc,
      persistScenarioDoc,
      persistAccountNoteDoc,
      persistTeamRepDoc,
    ]
  );

  const handleSignIn = useCallback(
    async (saveAfterSignIn = true): Promise<User | null> => {
      if (auth.currentUser) return auth.currentUser;
      setSigningIn(true);
      setAuthNotice(null);
      try {
        const result = await signInWithGoogle();
        if (result.user) {
          if (saveAfterSignIn && hasUnsavedDraft) {
            await flushLocalDraftToCloud(result.user);
          }
          return result.user;
        }
        if (result.needsStandaloneTab && result.standaloneUrl) {
          setAuthNotice({
            message: result.errorMessage || 'Open TerritoryIQ in a full browser tab to sign in with Google.',
            standaloneUrl: result.standaloneUrl,
          });
        } else if (result.errorMessage) {
          setAuthNotice({ message: result.errorMessage });
        }
        return null;
      } finally {
        setSigningIn(false);
      }
    },
    [hasUnsavedDraft, flushLocalDraftToCloud]
  );

  const handleSignOut = async () => {
    await signOutUser();
    setCustomProducts([]);
    setSavedDatasets([DEFAULT_WACO_VALLEY_DATASET]);
    setActiveDatasetId(DEFAULT_WACO_VALLEY_DATASET.id);
    setScenarios({});
    setAccountNotes([]);
    setTeamReps(DEFAULT_TEAM_REPS);
    setQuotaUnits(120);
    setAsp(32000);
    setPayerMult(2.0);
    setSelectedCcn(DEFAULT_WACO_VALLEY_DATASET.hospitals[0].ccn);
    setHasUnsavedDraft(false);
    setSyncState('idle');
  };

  const handleSavePlanClick = async () => {
    const activeUser = auth.currentUser || (await handleSignIn(false));
    if (!activeUser) return;
    await flushLocalDraftToCloud(activeUser);
  };

  // Debounced sync of quota/ASP/payerMult changes when signed in
  const scheduleSettingsSync = useCallback(
    (nextQuota: number, nextAsp: number, nextPayer: number) => {
      if (!auth.currentUser) {
        setHasUnsavedDraft(true);
        return;
      }
      const uid = auth.currentUser.uid;
      if (settingsTimerRef.current) clearTimeout(settingsTimerRef.current);
      settingsTimerRef.current = setTimeout(() => {
        void persistTerritoryDoc(uid, dataset, activeProduct, nextQuota, nextAsp, nextPayer);
      }, 500);
    },
    [dataset, activeProduct, persistTerritoryDoc]
  );

  const handleQuotaUnitsChange = (val: number) => {
    setQuotaUnits(val);
    scheduleSettingsSync(val, asp, payerMult);
  };

  const handleAspChange = (val: number) => {
    setAsp(val);
    scheduleSettingsSync(quotaUnits, val, payerMult);
  };

  const handlePayerMultChange = (val: number) => {
    setPayerMult(val);
    scheduleSettingsSync(quotaUnits, asp, val);
  };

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
      const key = getScenarioKey(dataset.id, mode, npi);
      const phys = dataset.hospitals.flatMap(h => h.physicians).find(p => p.npi === npi);
      const def = phys ? getDefaultCurrentUnits(phys, activeProduct, mode, payerMult) : 0;
      const existing = scenariosRef.current[key] || {
        current: def,
        target: def,
        stage: def > 0 ? 'evaluating' : 'target',
        notes: '',
      };
      const nextScenario: PhysicianScenario = { ...existing, ...patch };
      scenariosRef.current = { ...scenariosRef.current, [key]: nextScenario };

      setScenarios(prev => ({
        ...prev,
        [key]: nextScenario,
      }));

      const currentUser = auth.currentUser;
      if (!currentUser) {
        setHasUnsavedDraft(true);
        return;
      }

      const prevTimer = scenarioTimersRef.current.get(key);
      if (prevTimer) clearTimeout(prevTimer);
      const timer = setTimeout(() => {
        scenarioTimersRef.current.delete(key);
        void persistScenarioDoc(currentUser.uid, dataset.id, mode, npi, nextScenario);
      }, 350);
      scenarioTimersRef.current.set(key, timer);
    },
    [dataset, activeProduct, mode, payerMult, persistScenarioDoc]
  );

  const handleAddPhysician = useCallback(
    async (ccn: string, name: string, annualEst: number, specialty: string) => {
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

      const updatedDataset: TerritoryDataset = {
        ...dataset,
        hospitals: dataset.hospitals.map(h =>
          h.ccn !== ccn ? h : { ...h, physicians: [newPhys, ...h.physicians] }
        ),
      };

      setSavedDatasets(prev => prev.map(d => (d.id !== dataset.id ? d : updatedDataset)));

      const currentUser = auth.currentUser;
      if (currentUser) {
        await persistTerritoryDoc(currentUser.uid, updatedDataset, activeProduct, quotaUnits, asp, payerMult);
      } else {
        setHasUnsavedDraft(true);
      }
    },
    [dataset, activeProduct, quotaUnits, asp, payerMult, persistTerritoryDoc]
  );

  // Account Voice & Field Notes Handlers
  const handleSaveAccountNote = useCallback(
    async (note: AccountNote) => {
      const fullNote: AccountNote = { ...note, datasetId: note.datasetId || dataset.id };
      const updated = [fullNote, ...accountNotesRef.current.filter(n => n.id !== fullNote.id)];
      accountNotesRef.current = updated;
      setAccountNotes(updated);

      const currentUser = auth.currentUser;
      if (currentUser) {
        await persistAccountNoteDoc(currentUser.uid, fullNote);
      } else {
        setHasUnsavedDraft(true);
      }
    },
    [dataset.id, persistAccountNoteDoc]
  );

  const handleToggleNoteActionItem = useCallback(
    (noteId: string, actionIndex: number) => {
      const target = accountNotesRef.current.find(n => n.id === noteId);
      if (!target) return;
      const nextActions = target.organized.actionItems.map((item, idx) =>
        idx === actionIndex ? { ...item, done: !item.done } : item
      );
      const updatedNote: AccountNote = {
        ...target,
        organized: { ...target.organized, actionItems: nextActions },
      };
      const updatedList = accountNotesRef.current.map(n => (n.id === noteId ? updatedNote : n));
      accountNotesRef.current = updatedList;
      setAccountNotes(updatedList);

      const currentUser = auth.currentUser;
      if (currentUser) {
        void persistAccountNoteDoc(currentUser.uid, updatedNote);
      } else {
        setHasUnsavedDraft(true);
      }
    },
    [persistAccountNoteDoc]
  );

  const handleDeleteAccountNote = useCallback(async (noteId: string) => {
    const remaining = accountNotesRef.current.filter(n => n.id !== noteId);
    accountNotesRef.current = remaining;
    setAccountNotes(remaining);

    const currentUser = auth.currentUser;
    if (currentUser) {
      const docId = sanitizeDocId(`${currentUser.uid}_${noteId.slice(0, 120)}`);
      const cacheKey = `accountNotes/${docId}`;
      if (knownDocsRef.current.has(cacheKey)) {
        try {
          await deleteDoc(doc(db, 'accountNotes', docId));
          knownDocsRef.current.delete(cacheKey);
        } catch (err) {
          try {
            handleFirestoreError(err, OperationType.DELETE, cacheKey);
          } catch {
            // logged
          }
        }
      }
    }
  }, []);

  // RSD / AVP Team Rep Handlers
  const handleUpdateTeamRep = useCallback(
    (repId: string, patch: Partial<TeamRep>) => {
      const target = teamRepsRef.current.find(r => r.id === repId);
      if (!target) return;
      const updatedRep: TeamRep = { ...target, ...patch };
      const updatedList = teamRepsRef.current.map(r => (r.id === repId ? updatedRep : r));
      teamRepsRef.current = updatedList;
      setTeamReps(updatedList);

      const currentUser = auth.currentUser;
      if (!currentUser) {
        setHasUnsavedDraft(true);
        return;
      }

      const prevTimer = repTimersRef.current.get(repId);
      if (prevTimer) clearTimeout(prevTimer);
      const timer = setTimeout(() => {
        repTimersRef.current.delete(repId);
        void persistTeamRepDoc(currentUser.uid, updatedRep);
      }, 400);
      repTimersRef.current.set(repId, timer);
    },
    [persistTeamRepDoc]
  );

  const handleAddTeamRep = useCallback(
    (newRep: TeamRep) => {
      const updatedList = [...teamRepsRef.current, newRep];
      teamRepsRef.current = updatedList;
      setTeamReps(updatedList);

      const currentUser = auth.currentUser;
      if (currentUser) {
        void persistTeamRepDoc(currentUser.uid, newRep);
      } else {
        setHasUnsavedDraft(true);
      }
    },
    [persistTeamRepDoc]
  );

  const handleDeleteTeamRep = useCallback(async (repId: string) => {
    const prevTimer = repTimersRef.current.get(repId);
    if (prevTimer) {
      clearTimeout(prevTimer);
      repTimersRef.current.delete(repId);
    }
    const remaining = teamRepsRef.current.filter(r => r.id !== repId);
    teamRepsRef.current = remaining;
    setTeamReps(remaining);

    const currentUser = auth.currentUser;
    if (currentUser) {
      const docId = sanitizeDocId(`${currentUser.uid}_${repId.slice(0, 120)}`);
      const cacheKey = `teamReps/${docId}`;
      if (knownDocsRef.current.has(cacheKey)) {
        try {
          await deleteDoc(doc(db, 'teamReps', docId));
          knownDocsRef.current.delete(cacheKey);
        } catch (err) {
          try {
            handleFirestoreError(err, OperationType.DELETE, cacheKey);
          } catch {
            // logged
          }
        }
      }
    }
  }, []);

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
    const changedPairs: Array<{ npi: string; sc: PhysicianScenario }> = [];
    for (const c of candidates) {
      if (needed <= 0) break;
      const add = Math.min(c.upside, needed);
      const key = getScenarioKey(dataset.id, mode, c.npi);
      const nextSc: PhysicianScenario = { ...c.baseSc, target: c.baseSc.target + add };
      updates[key] = nextSc;
      changedPairs.push({ npi: c.npi, sc: nextSc });
      needed -= add;
    }

    scenariosRef.current = { ...scenariosRef.current, ...updates };
    setScenarios(scenariosRef.current);
    setActiveTab('ranker');

    const currentUser = auth.currentUser;
    if (currentUser) {
      for (const item of changedPairs) {
        void persistScenarioDoc(currentUser.uid, dataset.id, mode, item.npi, item.sc);
      }
    } else if (changedPairs.length > 0) {
      setHasUnsavedDraft(true);
    }
  };

  const handleResetScenario = async () => {
    const prefix = `${dataset.id}:${mode}:`;
    const npisToDelete: string[] = [];
    for (const [timerKey, timer] of scenarioTimersRef.current.entries()) {
      if (timerKey.startsWith(prefix)) {
        clearTimeout(timer);
        scenarioTimersRef.current.delete(timerKey);
      }
    }
    for (const key of Object.keys(scenariosRef.current)) {
      if (key.startsWith(prefix)) {
        npisToDelete.push(key.slice(prefix.length));
      }
    }

    const remaining: Record<string, PhysicianScenario> = {};
    for (const [k, v] of Object.entries(scenariosRef.current)) {
      if (!k.startsWith(prefix)) remaining[k] = v;
    }
    scenariosRef.current = remaining;
    setScenarios(remaining);

    const currentUser = auth.currentUser;
    if (currentUser && npisToDelete.length > 0) {
      const existingDocIds = npisToDelete
        .map(npi => sanitizeDocId(`${currentUser.uid}_${dataset.id.slice(0, 120)}_${mode}_${npi.slice(0, 64)}`))
        .filter(docId => knownDocsRef.current.has(`scenarios/${docId}`));

      if (existingDocIds.length === 0) return;

      setSyncState('saving');
      await Promise.all(
        existingDocIds.map(async docId => {
          const cacheKey = `scenarios/${docId}`;
          try {
            await deleteDoc(doc(db, 'scenarios', docId));
            knownDocsRef.current.delete(cacheKey);
          } catch (err) {
            try {
              handleFirestoreError(err, OperationType.DELETE, cacheKey);
            } catch {
              // logged
            }
          }
        })
      );
      setSyncState('saved');
    }
  };

  const handleAddCustomProduct = async (prod: MedTechProduct) => {
    setCustomProducts(prev => [prod, ...prev.filter(p => p.id !== prod.id)]);
    const currentUser = auth.currentUser;
    if (currentUser) {
      await persistCustomProductDoc(currentUser.uid, prod);
    } else {
      setHasUnsavedDraft(true);
    }
  };

  const handleBuildTerritory = async (product: MedTechProduct, geographyQuery: string) => {
    setBuildError(null);

    if (product.id === 'edwards-pascal' && /waco.*valley/i.test(geographyQuery)) {
      setActiveDatasetId(DEFAULT_WACO_VALLEY_DATASET.id);
      setQuotaUnits(product.defaultQuotaUnits);
      setAsp(product.defaultAsp);
      setPayerMult(product.defaultPayerMult);
      setMode('target');
      setSelectedCcn(DEFAULT_WACO_VALLEY_DATASET.hospitals[0].ccn);
      setRoleView('rep');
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
          // non-json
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

      setSavedDatasets(prev => [built, ...prev.filter(x => x.id !== built.id)].slice(0, 10));
      setActiveDatasetId(built.id);
      setQuotaUnits(product.defaultQuotaUnits);
      setAsp(product.defaultAsp);
      setPayerMult(product.defaultPayerMult);
      setMode('target');
      setSelectedCcn(built.hospitals[0].ccn);
      setActiveTab('hospital');
      setRoleView('rep');
      setRepoOpen(false);

      const currentUser = auth.currentUser;
      if (currentUser) {
        await persistTerritoryDoc(
          currentUser.uid,
          built,
          product,
          product.defaultQuotaUnits,
          product.defaultAsp,
          product.defaultPayerMult
        );
      } else {
        setHasUnsavedDraft(true);
      }
    } catch (e) {
      setBuildError(`Failed to pull CMS data (${e instanceof Error ? e.message : 'network error'}). Please retry.`);
    } finally {
      setIsBuilding(false);
    }
  };

  // Drill down from RSD / AVP view directly into a rep's live territory map
  const handleInspectRepTerritory = async (rep: TeamRep) => {
    if (rep.isPrimaryRep) {
      setRoleView('rep');
      return;
    }
    if (rep.linkedDatasetId) {
      const existing = savedDatasets.find(d => d.id === rep.linkedDatasetId);
      if (existing) {
        setActiveDatasetId(existing.id);
        setQuotaUnits(rep.quotaUnits);
        setAsp(rep.asp);
        if (existing.hospitals[0]) setSelectedCcn(existing.hospitals[0].ccn);
        setRoleView('rep');
        return;
      }
    }
    const prod = findProductById(rep.productId, customProducts) || activeProduct;
    await handleBuildTerritory(prod, rep.territoryLabel);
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

          {/* Role Switcher: Rep View vs. RSD / AVP Leadership View */}
          <div className="seg-control" role="tablist" aria-label="Workspace View" style={{ flexShrink: 0 }}>
            <button
              type="button"
              id="btn-view-rep"
              className={`seg-btn${roleView === 'rep' ? ' active' : ''}`}
              onClick={() => setRoleView('rep')}
            >
              Rep View
            </button>
            <button
              type="button"
              id="btn-view-leadership"
              className={`seg-btn${roleView === 'leadership' ? ' active' : ''}`}
              onClick={() => setRoleView('leadership')}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}
            >
              <Users size={12} />
              RSD / AVP
            </button>
          </div>

          {/* Active Product + Territory Selector Pill (Rep View) */}
          {roleView === 'rep' && (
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
          )}

          {/* Actions */}
          <div className="nav-actions">
            {roleView === 'rep' && savedDatasets.length > 1 && (
              <select
                aria-label="Saved Territories"
                value={dataset.id}
                onChange={e => {
                  const next = savedDatasets.find(d => d.id === e.target.value);
                  if (next) {
                    setActiveDatasetId(next.id);
                    const saved = savedSettingsRef.current[next.id];
                    if (saved) {
                      setQuotaUnits(saved.quotaUnits);
                      setAsp(saved.asp);
                      setPayerMult(saved.payerMult);
                    } else {
                      const p = findProductById(next.productId, customProducts);
                      if (p) {
                        setQuotaUnits(p.defaultQuotaUnits);
                        setAsp(p.defaultAsp);
                        setPayerMult(p.defaultPayerMult);
                      }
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

            {roleView === 'rep' && (
              <>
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
                  Auto-Build 100%
                </button>
              </>
            )}

            {/* Google Sign-In / Signed-In Cloud Sync Pill */}
            {authReady && !user && (
              <button
                type="button"
                id="btn-google-signin"
                className="btn-secondary"
                disabled={signingIn}
                onClick={handleSavePlanClick}
                title="Sign in with Google to save your territories, voice notes, and team rollup"
              >
                <LogIn size={14} />
                {signingIn ? 'Signing in…' : hasUnsavedDraft ? 'Save Plan' : 'Sign In'}
              </button>
            )}

            {authReady && user && (
              <div className="user-pill" title={`Synced as ${user.email || user.displayName || 'User'}`}>
                {user.photoURL ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={user.photoURL}
                    alt={user.displayName || 'Profile'}
                    className="user-avatar"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <span className="user-avatar" aria-hidden="true">
                    {(user.displayName || user.email || 'U').charAt(0).toUpperCase()}
                  </span>
                )}
                <span className="user-name">{user.displayName?.split(' ')[0] || 'Account'}</span>
                <span
                  className={`sync-dot ${syncState === 'saving' ? 'saving' : ''}`}
                  title={syncState === 'saving' ? 'Saving changes…' : 'Saved'}
                />
                {syncState === 'saved' ? (
                  <Check size={12} color="var(--accent-green)" aria-label="Saved" />
                ) : (
                  <Cloud size={12} color="var(--text-tertiary)" aria-label="Cloud Sync" />
                )}
                <button
                  type="button"
                  className="signout-btn"
                  onClick={handleSignOut}
                  title="Sign out"
                  aria-label="Sign out"
                >
                  <LogOut size={13} />
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Embedded Webview / Auth Notice Banner */}
      {authNotice && (
        <div className="auth-banner" role="status">
          <span>{authNotice.message}</span>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            {authNotice.standaloneUrl && (
              <a
                href={authNotice.standaloneUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="btn-primary"
                style={{ textDecoration: 'none', padding: '6px 12px', fontSize: 12 }}
              >
                <ExternalLink size={13} />
                Open in Browser to Sign In
              </a>
            )}
            <button
              type="button"
              className="btn-chip"
              onClick={() => setAuthNotice(null)}
              aria-label="Dismiss notice"
            >
              <X size={13} />
            </button>
          </div>
        </div>
      )}

      {/* Workspace */}
      <main className="workspace">
        {roleView === 'leadership' ? (
          <LeadershipDashboard
            reps={liveTeamReps}
            products={allProducts}
            activeProduct={activeProduct}
            cadence={cadence}
            isBuildingTerritory={isBuilding}
            onUpdateRep={handleUpdateTeamRep}
            onAddRep={handleAddTeamRep}
            onDeleteRep={handleDeleteTeamRep}
            onInspectRepTerritory={handleInspectRepTerritory}
          />
        ) : (
          <>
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
              onQuotaUnitsChange={handleQuotaUnitsChange}
              onAspChange={handleAspChange}
              onPayerMultChange={handlePayerMultChange}
              onCadenceChange={setCadence}
              onModeChange={setMode}
            />

            {/* Spatial Split: Interactive Map + Apple Inspector Sheet */}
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
                accountNotes={accountNotes}
                selectedCcn={selectedCcn}
                activeTab={activeTab}
                onTabChange={setActiveTab}
                onSelectHospital={handleSelectHospital}
                onUpdateScenario={handleUpdateScenario}
                onAddPhysician={handleAddPhysician}
                onSaveAccountNote={handleSaveAccountNote}
                onToggleNoteActionItem={handleToggleNoteActionItem}
                onDeleteAccountNote={handleDeleteAccountNote}
              />
            </div>
          </>
        )}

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
            {user
              ? 'Your territories, voice notes, rep rollups & coaching plans sync automatically across devices.'
              : 'Sign in with Google to save and sync your territories, voice call notes, and regional rep rollups.'}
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
        onAddCustomProduct={handleAddCustomProduct}
        onBuildTerritory={handleBuildTerritory}
      />
    </div>
  );
}
