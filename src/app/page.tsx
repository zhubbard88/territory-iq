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

const VALID_MODES: VolumeMode[] = ['target', 'adjacent', 'all'];
const VALID_STAGES: PhysicianScenario['stage'][] = ['target', 'evaluating', 'converting', 'champion'];

function serializeTerritorySafe(ds: TerritoryDataset): string {
  const full = JSON.stringify(ds);
  if (full.length <= 245000) return full;
  // Trim trailing lowest-priority hospitals only if a huge statewide dataset nears the 250 KB doc bound
  const copy: TerritoryDataset = { ...ds, hospitals: [...ds.hospitals] };
  while (copy.hospitals.length > 1 && JSON.stringify(copy).length > 245000) {
    copy.hospitals.pop();
  }
  return JSON.stringify(copy).slice(0, 249500);
}

export default function HomePage() {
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

  // Track known Firestore document paths (`collection/docId`) so updates never mutate immutable `createdAt`
  const knownDocsRef = useRef<Set<string>>(new Set());
  // Store per-dataset saved quota settings loaded from Firestore
  const savedSettingsRef = useRef<Record<string, { quotaUnits: number; asp: number; payerMult: number }>>({});
  // Debounce timers for rapid slider drags and quota inputs
  const scenarioTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
  const settingsTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const activeDatasetIdRef = useRef<string>(activeDatasetId);
  const scenariosRef = useRef<Record<string, PhysicianScenario>>(scenarios);

  useEffect(() => {
    activeDatasetIdRef.current = activeDatasetId;
  }, [activeDatasetId]);

  useEffect(() => {
    scenariosRef.current = scenarios;
  }, [scenarios]);

  const allProducts = useMemo(() => [...customProducts, ...PRODUCT_REPOSITORY], [customProducts]);

  const dataset = useMemo(
    () => savedDatasets.find(d => d.id === activeDatasetId) || savedDatasets[0] || DEFAULT_WACO_VALLEY_DATASET,
    [savedDatasets, activeDatasetId]
  );

  const activeProduct = useMemo(
    () => findProductById(dataset.productId, customProducts) || PRODUCT_REPOSITORY[0],
    [dataset.productId, customProducts]
  );

  // Upsert helper that respects immutable fields (`ownerId`, key IDs, `createdAt`) enforced by firestore.rules
  const upsertDocument = useCallback(
    async (
      colName: 'territories' | 'scenarios' | 'customProducts',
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
            // If doc already existed on server before initial snapshot settled, fall back cleanly to updateDoc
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
      const createFields = {
        ownerId: uid,
        datasetId: safeDatasetId,
      };
      const mutableFields = {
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
      };
      await upsertDocument('territories', docId, createFields, mutableFields);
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

      const createFields = {
        ownerId: uid,
        datasetId: safeDatasetId,
        mode: safeMode,
        npi: safeNpi,
      };
      const mutableFields = {
        currentUnits: Math.min(100000, Math.max(0, Math.round(Number(sc.current) || 0))),
        targetUnits: Math.min(100000, Math.max(0, Math.round(Number(sc.target) || 0))),
        stage: safeStage,
        notes: String(sc.notes || '').slice(0, 2000),
      };
      await upsertDocument('scenarios', docId, createFields, mutableFields);
    },
    [upsertDocument]
  );

  const persistCustomProductDoc = useCallback(
    async (uid: string, prod: MedTechProduct) => {
      const safeProdId = prod.id.slice(0, 120);
      const docId = sanitizeDocId(`${uid}_${safeProdId}`);
      const createFields = {
        ownerId: uid,
        productId: safeProdId,
      };
      const mutableFields = {
        name: (prod.name || 'Custom Product').slice(0, 160),
        company: (prod.company || 'Custom MedTech').slice(0, 120),
        category: (prod.category || 'Surgical Robotics & Specialty').slice(0, 100),
        productJson: JSON.stringify(prod).slice(0, 15900),
      };
      await upsertDocument('customProducts', docId, createFields, mutableFields);
    },
    [upsertDocument]
  );

  // Firebase Auth listener + scoped real-time Firestore subscriptions
  useEffect(() => {
    let unsubTerritories: (() => void) | null = null;
    let unsubScenarios: (() => void) | null = null;
    let unsubProducts: (() => void) | null = null;
    let initialTerritoryApplied = false;

    const cleanupSnapshots = () => {
      unsubTerritories?.();
      unsubScenarios?.();
      unsubProducts?.();
      unsubTerritories = null;
      unsubScenarios = null;
      unsubProducts = null;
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

      // 1. Subscribe to user's saved territories
      const qTerr = query(collection(db, 'territories'), where('ownerId', '==', uid));
      unsubTerritories = onSnapshot(
        qTerr,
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
                // ignore malformed document
              }
            }
          });

          savedSettingsRef.current = nextSettings;

          if (parsedDatasets.length > 0) {
            setSavedDatasets(prev => {
              const mergedMap = new Map<string, TerritoryDataset>();
              for (const ds of parsedDatasets) mergedMap.set(ds.id, ds);
              // Keep any newly built local draft not yet saved + always keep default Waco-Valley available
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

      // 2. Subscribe to user's physician scenarios
      const qScen = query(collection(db, 'scenarios'), where('ownerId', '==', uid));
      unsubScenarios = onSnapshot(
        qScen,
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

      // 3. Subscribe to user's custom MedTech products
      const qProd = query(collection(db, 'customProducts'), where('ownerId', '==', uid));
      unsubProducts = onSnapshot(
        qProd,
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
                // ignore malformed product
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
    });

    return () => {
      cleanupSnapshots();
      unsubAuth();
      for (const timer of scenarioTimersRef.current.values()) clearTimeout(timer);
      scenarioTimersRef.current.clear();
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
      for (const [key, sc] of Object.entries(scenarios)) {
        const firstColon = key.indexOf(':');
        const secondColon = key.indexOf(':', firstColon + 1);
        if (firstColon > 0 && secondColon > firstColon) {
          const dsId = key.slice(0, firstColon);
          const scMode = key.slice(firstColon + 1, secondColon) as VolumeMode;
          const npi = key.slice(secondColon + 1);
          writes.push(persistScenarioDoc(uid, dsId, scMode, npi, sc));
        }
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
      scenarios,
      persistTerritoryDoc,
      persistCustomProductDoc,
      persistScenarioDoc,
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

    setScenarios(prev => ({ ...prev, ...updates }));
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

      setSavedDatasets(prev => [built, ...prev.filter(x => x.id !== built.id)].slice(0, 10));
      setActiveDatasetId(built.id);
      setQuotaUnits(product.defaultQuotaUnits);
      setAsp(product.defaultAsp);
      setPayerMult(product.defaultPayerMult);
      setMode('target');
      setSelectedCcn(built.hospitals[0].ccn);
      setActiveTab('hospital');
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

            {/* Google Sign-In / Signed-In Cloud Sync Pill */}
            {authReady && !user && (
              <button
                type="button"
                id="btn-google-signin"
                className="btn-secondary"
                disabled={signingIn}
                onClick={handleSavePlanClick}
                title="Sign in with Google to save your territories, scenarios, and notes"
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
            {user
              ? 'Your territories, What-If sliders, custom doctors & field notes sync automatically across devices.'
              : 'Sign in with Google to save and sync your territories, quota scenarios, and field notes.'}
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
