import { NextRequest, NextResponse } from 'next/server';
import { MedTechProduct, TerritoryDataset, TerritoryHospital, TerritoryPhysician } from '@/lib/types';
import { findProductById } from '@/lib/productRepository';

const BASE_PHYS_24 = 'https://data.cms.gov/data-api/v1/dataset/92396110-2aed-4d63-a6a2-5d6207d46a29/data';
const BASE_INPAT_24 = 'https://data.cms.gov/data-api/v1/dataset/690ddc6c-2767-4618-b277-420ffb2bf27c/data';
const BASE_AFFIL = 'https://data.cms.gov/provider-data/api/1/datastore/query/27ea-46a8/0';
const BASE_HOSP = 'https://data.cms.gov/provider-data/api/1/datastore/query/xubh-q36u/0';
const BASE_OP_25 = 'https://openpaymentsdata.cms.gov/api/1/datastore/query/fb0b1734-1410-429d-92f6-3f4b35218e5e/0';

interface ResolvedGeography {
  label: string;
  stateCode: string;
  cities: string[] | null; // null = entire state
  center: [number, number];
  zoom: number;
}

const STATE_INFO: Record<string, { name: string; center: [number, number]; zoom: number }> = {
  AL: { name: 'Alabama', center: [-86.9, 32.8], zoom: 6.2 },
  AZ: { name: 'Arizona', center: [-111.7, 33.8], zoom: 6.3 },
  CA: { name: 'California', center: [-119.5, 36.8], zoom: 5.4 },
  CO: { name: 'Colorado', center: [-105.5, 39.0], zoom: 6.4 },
  CT: { name: 'Connecticut', center: [-72.7, 41.6], zoom: 8.0 },
  FL: { name: 'Florida', center: [-81.6, 27.9], zoom: 6.0 },
  GA: { name: 'Georgia', center: [-83.4, 32.7], zoom: 6.3 },
  IL: { name: 'Illinois', center: [-89.2, 40.1], zoom: 6.1 },
  IN: { name: 'Indiana', center: [-86.1, 39.9], zoom: 6.4 },
  LA: { name: 'Louisiana', center: [-91.9, 30.9], zoom: 6.5 },
  MA: { name: 'Massachusetts', center: [-71.8, 42.3], zoom: 7.5 },
  MD: { name: 'Maryland', center: [-76.6, 39.0], zoom: 7.4 },
  MI: { name: 'Michigan', center: [-84.6, 43.6], zoom: 6.0 },
  MN: { name: 'Minnesota', center: [-94.2, 45.9], zoom: 6.0 },
  MO: { name: 'Missouri', center: [-92.5, 38.4], zoom: 6.3 },
  NC: { name: 'North Carolina', center: [-79.4, 35.5], zoom: 6.4 },
  NJ: { name: 'New Jersey', center: [-74.5, 40.1], zoom: 7.5 },
  NM: { name: 'New Mexico', center: [-106.0, 34.4], zoom: 6.2 },
  NV: { name: 'Nevada', center: [-116.8, 38.8], zoom: 5.8 },
  NY: { name: 'New York', center: [-75.5, 42.7], zoom: 6.1 },
  OH: { name: 'Ohio', center: [-82.8, 40.3], zoom: 6.5 },
  OK: { name: 'Oklahoma', center: [-97.5, 35.5], zoom: 6.5 },
  OR: { name: 'Oregon', center: [-120.5, 44.0], zoom: 6.1 },
  PA: { name: 'Pennsylvania', center: [-77.6, 40.9], zoom: 6.4 },
  SC: { name: 'South Carolina', center: [-80.9, 33.8], zoom: 6.8 },
  TN: { name: 'Tennessee', center: [-86.3, 35.8], zoom: 6.4 },
  TX: { name: 'Texas', center: [-98.5, 31.0], zoom: 5.5 },
  UT: { name: 'Utah', center: [-111.7, 39.4], zoom: 6.2 },
  VA: { name: 'Virginia', center: [-78.8, 37.5], zoom: 6.5 },
  WA: { name: 'Washington', center: [-120.5, 47.4], zoom: 6.2 },
  WI: { name: 'Wisconsin', center: [-89.6, 44.5], zoom: 6.2 },
};

const BUILTIN_TERRITORIES: Array<{ pattern: RegExp; geo: ResolvedGeography }> = [
  {
    pattern: /waco.*valley|central.*south\s*tx|waco.*rgv|austin.*san\s*antonio.*valley/i,
    geo: {
      label: 'Waco → Rio Grande Valley, TX',
      stateCode: 'TX',
      cities: [
        'WACO', 'HEWITT', 'TEMPLE', 'KILLEEN', 'HARKER HEIGHTS', 'BELTON', 'GEORGETOWN',
        'ROUND ROCK', 'CEDAR PARK', 'PFLUGERVILLE', 'AUSTIN', 'LAKEWAY', 'KYLE', 'SAN MARCOS',
        'NEW BRAUNFELS', 'SEGUIN', 'LIVE OAK', 'SAN ANTONIO', 'BOERNE', 'KERRVILLE',
        'VICTORIA', 'CORPUS CHRISTI', 'LAREDO', 'MCALLEN', 'EDINBURG', 'MISSION',
        'WESLACO', 'HARLINGEN', 'BROWNSVILLE', 'PHARR',
      ],
      center: [-98.05, 28.85],
      zoom: 6.1,
    },
  },
  {
    pattern: /dfw|dallas.*fort\s*worth|north\s*texas/i,
    geo: {
      label: 'Dallas–Fort Worth Metro, TX',
      stateCode: 'TX',
      cities: [
        'DALLAS', 'FORT WORTH', 'PLANO', 'IRVING', 'ARLINGTON', 'FRISCO', 'MCKINNEY',
        'GARLAND', 'RICHARDSON', 'GRAPEVINE', 'DENTON', 'CARROLLTON', 'LEWISVILLE',
        'BEDFORD', 'HURST', 'NORTH RICHLAND HILLS', 'ALLEN', 'MANSFIELD', 'MESQUITE', 'ROCKWALL',
      ],
      center: [-96.98, 32.85],
      zoom: 9.2,
    },
  },
  {
    pattern: /houston/i,
    geo: {
      label: 'Greater Houston, TX',
      stateCode: 'TX',
      cities: [
        'HOUSTON', 'THE WOODLANDS', 'SUGAR LAND', 'KATY', 'WEBSTER', 'PEARLAND',
        'PASADENA', 'BAYTOWN', 'CONROE', 'KINGWOOD', 'TOMBALL', 'HUMBLE', 'CYPRESS', 'NASSAU BAY', 'GALVESTON', 'LEAGUE CITY',
      ],
      center: [-95.40, 29.78],
      zoom: 9.2,
    },
  },
  {
    pattern: /phoenix|scottsdale|valley\s*of\s*the\s*sun/i,
    geo: {
      label: 'Phoenix Metro, AZ',
      stateCode: 'AZ',
      cities: ['PHOENIX', 'SCOTTSDALE', 'MESA', 'CHANDLER', 'GILBERT', 'GLENDALE', 'PEORIA', 'SUN CITY', 'SUN CITY WEST', 'TEMPE', 'GOODYEAR', 'AVONDALE', 'SURPRISE'],
      center: [-112.02, 33.50],
      zoom: 9.6,
    },
  },
  {
    pattern: /miami|south\s*florida|fort\s*lauderdale|palm\s*beach/i,
    geo: {
      label: 'South Florida (Miami–Palm Beach)',
      stateCode: 'FL',
      cities: ['MIAMI', 'MIAMI BEACH', 'CORAL GABLES', 'HIALEAH', 'AVENTURA', 'HOLLYWOOD', 'PEMBROKE PINES', 'FORT LAUDERDALE', 'PLANTATION', 'WESTON', 'BOCA RATON', 'DELRAY BEACH', 'WEST PALM BEACH', 'JUPITER', 'CORAL SPRINGS', 'MARGATE'],
      center: [-80.22, 26.15],
      zoom: 8.6,
    },
  },
  {
    pattern: /chicago/i,
    geo: {
      label: 'Chicagoland Metro, IL',
      stateCode: 'IL',
      cities: ['CHICAGO', 'EVANSTON', 'OAK LAWN', 'PARK RIDGE', 'MAYWOOD', 'HINSDALE', 'NAPERVILLE', 'WINFIELD', 'ELK GROVE VILLAGE', 'LIBERTYVILLE', 'JOLIET', 'DOWNERS GROVE', 'ARLINGTON HEIGHTS', 'OAK PARK', 'SKOKIE', 'BERWYN', 'ELGIN'],
      center: [-87.82, 41.88],
      zoom: 9.2,
    },
  },
  {
    pattern: /denver|front\s*range/i,
    geo: {
      label: 'Denver & Front Range, CO',
      stateCode: 'CO',
      cities: ['DENVER', 'AURORA', 'ENGLEWOOD', 'LITTLETON', 'LAKEWOOD', 'WHEAT RIDGE', 'THORNTON', 'LONE TREE', 'BOULDER', 'LAFAYETTE', 'LONGMONT', 'COLORADO SPRINGS', 'FORT COLLINS', 'LOVELAND', 'PARKER'],
      center: [-104.98, 39.65],
      zoom: 8.5,
    },
  },
  {
    pattern: /atlanta/i,
    geo: {
      label: 'Atlanta Metro, GA',
      stateCode: 'GA',
      cities: ['ATLANTA', 'MARIETTA', 'DECATUR', 'LAWRENCEVILLE', 'ROSWELL', 'SANDY SPRINGS', 'STOCKBRIDGE', 'CANTON', 'CUMMING', 'NEWNAN', 'FAYETTEVILLE', 'SNELLVILLE', 'AUSTELL', 'JOHNS CREEK'],
      center: [-84.38, 33.80],
      zoom: 9.3,
    },
  },
  {
    pattern: /bay\s*area|san\s*francisco|silicon\s*valley/i,
    geo: {
      label: 'San Francisco Bay Area, CA',
      stateCode: 'CA',
      cities: ['SAN FRANCISCO', 'STANFORD', 'PALO ALTO', 'SAN JOSE', 'MOUNTAIN VIEW', 'REDWOOD CITY', 'OAKLAND', 'BERKELEY', 'WALNUT CREEK', 'CONCORD', 'SAN MATEO', 'BURLINGAME', 'FREMONT', 'LOS GATOS', 'SANTA CLARA', 'GREENBRAE', 'DALY CITY'],
      center: [-122.15, 37.60],
      zoom: 9.0,
    },
  },
];

async function resolveGeography(query: string): Promise<ResolvedGeography> {
  const q = query.trim();
  for (const preset of BUILTIN_TERRITORIES) {
    if (preset.pattern.test(q)) return preset.geo;
  }

  // Exact state code or full state name match
  const upper = q.toUpperCase();
  if (STATE_INFO[upper]) {
    const info = STATE_INFO[upper];
    return { label: `${info.name} (Statewide)`, stateCode: upper, cities: null, center: info.center, zoom: info.zoom };
  }
  for (const [code, info] of Object.entries(STATE_INFO)) {
    if (info.name.toUpperCase() === upper) {
      return { label: `${info.name} (Statewide)`, stateCode: code, cities: null, center: info.center, zoom: info.zoom };
    }
  }

  // Try Gemini geography resolver for arbitrary corridors/metros (e.g., "Tampa to Naples, FL")
  const apiKey = process.env.GEMINI_API_KEY_RAW || process.env.GEMINI_API_KEY;
  if (apiKey) {
    try {
      const url = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-lite:generateContent';
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      };

      const res = await fetch(url, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          contents: [{
            parts: [{
              text: `Resolve the US medical sales territory "${q}" into JSON:
{
  "label": "Clean display title, e.g. Tampa Bay to Sarasota, FL",
  "stateCode": "2-letter US state code",
  "cities": ["UPPERCASE CITY NAMES WITH MAJOR HOSPITALS IN THIS TERRITORY (10-30 cities, or null if statewide)"],
  "centerLng": -82.45,
  "centerLat": 27.95,
  "zoom": 8.2
}
Return ONLY valid JSON.`,
            }],
          }],
          generationConfig: { responseMimeType: 'application/json', temperature: 0.1 },
        }),
        signal: AbortSignal.timeout(10000),
      });
      if (res.ok) {
        const data = await res.json();
        const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
        if (text) {
          const parsed = JSON.parse(text);
          const sc = String(parsed.stateCode || 'TX').toUpperCase().slice(0, 2);
          if (STATE_INFO[sc]) {
            return {
              label: String(parsed.label || q),
              stateCode: sc,
              cities: Array.isArray(parsed.cities) && parsed.cities.length > 0
                ? parsed.cities.map((c: string) => String(c).trim().toUpperCase())
                : null,
              center: [Number(parsed.centerLng) || STATE_INFO[sc].center[0], Number(parsed.centerLat) || STATE_INFO[sc].center[1]],
              zoom: Number(parsed.zoom) || 7.5,
            };
          }
        }
      }
    } catch {
      // Fallback below
    }
  }

  // Simple "City, ST" regex fallback
  const cityState = q.match(/^([a-zA-Z\s.-]+),\s*([A-Za-z]{2})$/);
  if (cityState) {
    const city = cityState[1].trim().toUpperCase();
    const sc = cityState[2].toUpperCase();
    if (STATE_INFO[sc]) {
      return { label: `${cityState[1].trim()}, ${sc}`, stateCode: sc, cities: [city], center: STATE_INFO[sc].center, zoom: 8.5 };
    }
  }

  return { label: 'Texas (Statewide)', stateCode: 'TX', cities: null, center: [-98.5, 31.0], zoom: 5.5 };
}

async function fetchJson<T>(url: string, timeoutMs = 15000): Promise<T> {
  const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json() as Promise<T>;
}

async function postJson<T>(url: string, payload: unknown, timeoutMs = 18000): Promise<T> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json() as Promise<T>;
}

async function geocodeAddress(street: string, city: string, state: string, zip: string): Promise<[number, number] | null> {
  try {
    const params = new URLSearchParams({
      address: `${street}, ${city}, ${state} ${zip}`,
      benchmark: 'Public_AR_Current',
      format: 'json',
    });
    const res = await fetch(`https://geocoding.geo.census.gov/geocoder/locations/onelineaddress?${params}`, {
      signal: AbortSignal.timeout(4500),
    });
    if (!res.ok) return null;
    const data = await res.json();
    const match = data?.result?.addressMatches?.[0]?.coordinates;
    if (match && typeof match.x === 'number' && typeof match.y === 'number') {
      return [Number(match.y.toFixed(4)), Number(match.x.toFixed(4))]; // [lat, lng]
    }
  } catch {
    // ignore
  }
  return null;
}

function titleCase(str: string): string {
  return str
    .toLowerCase()
    .replace(/\b\w/g, c => c.toUpperCase())
    .replace(/\b(LlC|Llc|Md|Do|Tx|Az|Fl|Ca|Il|Ny|Ut|Us)\b/g, m => m.toUpperCase());
}

async function buildTerritory(product: MedTechProduct | undefined, geographyQuery: string) {
  try {
    if (!product || !Array.isArray(product.cptCodes) || product.cptCodes.length === 0) {
      return NextResponse.json({ error: 'Valid product with CPT codes is required.' }, { status: 400 });
    }
    if (!geographyQuery) {
      return NextResponse.json({ error: 'Please specify a geography (state, metro, or corridor).' }, { status: 400 });
    }

    const geo = await resolveGeography(geographyQuery);
    const citySet = geo.cities ? new Set(geo.cities.map(c => c.toUpperCase())) : null;

    // 1 & 2. Fetch CMS 2024 Physician CPTs AND Inpatient DRGs in parallel for fast response
    const targetCpts = product.cptCodes.slice(0, 3);
    const drgCodes = (product.drgCodes || []).slice(0, 4);
    const physMap = new Map<string, TerritoryPhysician & { ccns: string[] }>();
    const hospMap = new Map<string, TerritoryHospital>();

    console.log(`[territory/build] Pulling CMS 2024 for ${product.name} in ${geo.label} (${geo.stateCode})`);

    await Promise.all([
      ...targetCpts.map(async (cptSpec) => {
        try {
          const params = new URLSearchParams({
            'filter[Rndrng_Prvdr_State_Abrvtn]': geo.stateCode,
            'filter[HCPCS_Cd]': cptSpec.code,
            size: '500',
          });
          const rows = await fetchJson<Array<Record<string, string>>>(`${BASE_PHYS_24}?${params}`, 12000);
          for (const row of rows) {
            const pCity = (row.Rndrng_Prvdr_City || '').trim().toUpperCase();
            if (citySet && !citySet.has(pCity)) continue;

            const npi = row.Rndrng_NPI;
            const srvcs = Math.round(parseFloat(row.Tot_Srvcs || '0')) || 0;
            if (!npi || srvcs <= 0) continue;

            let p = physMap.get(npi);
            if (!p) {
              p = {
                npi,
                name: `Dr. ${titleCase(row.Rndrng_Prvdr_First_Name || '')} ${titleCase(row.Rndrng_Prvdr_Last_Org_Name || '')}`.trim(),
                specialty: row.Rndrng_Prvdr_Type || 'Specialist',
                city: titleCase(row.Rndrng_Prvdr_City || ''),
                primaryVolume: 0,
                secondaryVolume: 0,
                adjacentVolume: 0,
                volumeByCode: {},
                otherHospitals: [],
                openPayments2025: {},
                ccns: [],
              };
              physMap.set(npi, p);
            }
            p.volumeByCode[cptSpec.code] = (p.volumeByCode[cptSpec.code] || 0) + srvcs;
            if (cptSpec.role === 'primary') p.primaryVolume += srvcs;
            else if (cptSpec.role === 'secondary') p.secondaryVolume += srvcs;
            else p.adjacentVolume += srvcs;
          }
        } catch (err) {
          console.warn(`CMS Physician query warning for ${cptSpec.code}:`, err);
        }
      }),
      ...drgCodes.map(async (drg, idx) => {
        try {
          const params = new URLSearchParams({
            'filter[Rndrng_Prvdr_State_Abrvtn]': geo.stateCode,
            'filter[DRG_Cd]': drg,
            size: '300',
          });
          const rows = await fetchJson<Array<Record<string, string>>>(`${BASE_INPAT_24}?${params}`, 12000);
          for (const row of rows) {
            const hCity = (row.Rndrng_Prvdr_City || '').trim().toUpperCase();
            if (citySet && !citySet.has(hCity)) continue;

            const ccn = (row.Rndrng_Prvdr_CCN || '').padStart(6, '0');
            const dsch = Math.round(parseFloat(row.Tot_Dschrgs || '0')) || 0;
            if (!ccn) continue;

            let h = hospMap.get(ccn);
            if (!h) {
              h = {
                ccn,
                name: titleCase(row.Rndrng_Prvdr_Org_Name || 'Hospital'),
                street: titleCase(row.Rndrng_Prvdr_St || ''),
                city: titleCase(row.Rndrng_Prvdr_City || ''),
                state: geo.stateCode,
                zip: row.Rndrng_Prvdr_Zip5 || '',
                lat: 0,
                lng: 0,
                region: titleCase(row.Rndrng_Prvdr_City || geo.stateCode),
                primaryDrg: 0,
                secondaryDrg: 0,
                physicians: [],
              };
              hospMap.set(ccn, h);
            }
            if (idx < 2) h.primaryDrg += dsch;
            else h.secondaryDrg += dsch;
          }
        } catch (err) {
          console.warn(`CMS DRG query warning for ${drg}:`, err);
        }
      }),
    ]);

    // Keep top 90 physicians by score so batch API calls stay fast & crisp
    const rankedPhys = Array.from(physMap.values())
      .sort((a, b) => (b.primaryVolume * 5 + b.secondaryVolume * 3 + b.adjacentVolume) - (a.primaryVolume * 5 + a.secondaryVolume * 3 + a.adjacentVolume))
      .slice(0, 90);

    // 3. Batch-fetch CMS Hospital Affiliations for ranked physicians
    if (rankedPhys.length > 0) {
      try {
        const affilRes = await postJson<{ results?: Array<Record<string, string>> }>(BASE_AFFIL, {
          conditions: [
            { property: 'npi', value: rankedPhys.map(p => p.npi), operator: 'in' },
            { property: 'facility_type', value: 'Hospital', operator: '=' },
          ],
          limit: 500,
        });
        const extraCcns = new Set<string>();
        for (const r of affilRes.results || []) {
          const p = physMap.get(r.npi);
          const ccn = (r.facility_affiliations_certification_number || '').padStart(6, '0');
          if (p && ccn && !p.ccns.includes(ccn)) {
            p.ccns.push(ccn);
            if (!hospMap.has(ccn)) extraCcns.add(ccn);
          }
        }

        // Resolve affiliated hospitals not already in DRG list
        if (extraCcns.size > 0) {
          const extraRes = await postJson<{ results?: Array<Record<string, string>> }>(BASE_HOSP, {
            conditions: [{ property: 'facility_id', value: Array.from(extraCcns).slice(0, 100), operator: 'in' }],
            limit: 120,
          });
          for (const h of extraRes.results || []) {
            const hCity = (h.citytown || '').trim().toUpperCase();
            if (h.state !== geo.stateCode) continue;
            if (citySet && !citySet.has(hCity)) continue;
            const ccn = (h.facility_id || '').padStart(6, '0');
            if (!hospMap.has(ccn)) {
              hospMap.set(ccn, {
                ccn,
                name: titleCase(h.facility_name || 'Hospital'),
                street: titleCase(h.address || ''),
                city: titleCase(h.citytown || ''),
                state: geo.stateCode,
                zip: h.zip_code || '',
                lat: 0,
                lng: 0,
                region: titleCase(h.citytown || geo.stateCode),
                primaryDrg: 0,
                secondaryDrg: 0,
                physicians: [],
              });
            }
          }
        }
      } catch (err) {
        console.warn('CMS Affiliation batch warning:', err);
      }
    }

    // Assign each physician to their primary hospital (or create city clinic bucket if no affiliation matched)
    for (const p of rankedPhys) {
      const matched = p.ccns.filter(c => hospMap.has(c));
      let primaryCcn: string | null = null;
      if (matched.length > 0) {
        const sameCity = matched.find(c => hospMap.get(c)!.city.toUpperCase() === p.city.toUpperCase());
        primaryCcn = sameCity || matched[0];
        p.otherHospitals = matched.filter(c => c !== primaryCcn).slice(0, 2).map(c => hospMap.get(c)!.name);
      } else {
        // Match by city to highest-DRG hospital in same city
        const cityHosps = Array.from(hospMap.values())
          .filter(h => h.city.toUpperCase() === p.city.toUpperCase())
          .sort((a, b) => (b.primaryDrg + b.secondaryDrg) - (a.primaryDrg + a.secondaryDrg));
        if (cityHosps.length > 0) {
          primaryCcn = cityHosps[0].ccn;
        }
      }

      if (primaryCcn) {
        const h = hospMap.get(primaryCcn)!;
        if (h.physicians.length < 8) {
          // Strip internal ccns field before attaching
          const { ccns: _unused, ...cleanPhys } = p;
          void _unused;
          h.physicians.push(cleanPhys);
        }
      }
    }

    // Keep top 28 hospitals by combined physician volume + inpatient DRG
    const topHospitals = Array.from(hospMap.values())
      .filter(h => h.physicians.length > 0 || h.primaryDrg > 0 || h.secondaryDrg > 0)
      .sort((a, b) => {
        const scoreA = a.physicians.reduce((s, p) => s + p.primaryVolume * 6 + p.secondaryVolume * 3 + p.adjacentVolume, 0) + a.primaryDrg * 2 + a.secondaryDrg;
        const scoreB = b.physicians.reduce((s, p) => s + p.primaryVolume * 6 + p.secondaryVolume * 3 + p.adjacentVolume, 0) + b.primaryDrg * 2 + b.secondaryDrg;
        return scoreB - scoreA;
      })
      .slice(0, 28);

    // 4. Parallel: Geocode top hospitals AND fetch 2025 Open Payments for top 20 physicians
    const opPhysList = topHospitals
      .flatMap(h => h.physicians)
      .sort((a, b) => (b.primaryVolume * 5 + b.secondaryVolume * 3 + b.adjacentVolume) - (a.primaryVolume * 5 + a.secondaryVolume * 3 + a.adjacentVolume))
      .slice(0, 20);

    const opKeywords = (product.openPaymentsKeywords || [product.company, ...product.competitors]).slice(0, 3);

    const opPromise = opPhysList.length > 0
      ? Promise.all(
          opKeywords.map(async (kw) => {
            try {
              const res = await postJson<{ results?: Array<Record<string, string>> }>(BASE_OP_25, {
                conditions: [
                  { property: 'covered_recipient_npi', value: opPhysList.map(p => p.npi), operator: 'in' },
                  { property: 'applicable_manufacturer_or_applicable_gpo_making_payment_name', value: `%${kw}%`, operator: 'like' },
                ],
                limit: 300,
              }, 7000);
              return { kw, rows: res.results || [] };
            } catch {
              return { kw, rows: [] };
            }
          })
        )
      : Promise.resolve([]);

    // Fast parallel Census geocoding (skip slow Nominatim fallback so builds finish in <10s)
    const geoPromise = Promise.all(
      topHospitals.map(async (h, idx) => {
        const coords = h.street ? await geocodeAddress(h.street, h.city, h.state, h.zip) : null;
        if (coords) {
          h.lat = coords[0];
          h.lng = coords[1];
        } else {
          const angle = (idx * 2.39996) % (Math.PI * 2);
          h.lat = Number((geo.center[1] + Math.sin(angle) * 0.08).toFixed(4));
          h.lng = Number((geo.center[0] + Math.cos(angle) * 0.08).toFixed(4));
        }
      })
    );

    const [opGroups] = await Promise.all([opPromise, geoPromise]);

    // Merge Open Payments into physician objects
    const physLookup = new Map<string, TerritoryPhysician>();
    for (const h of topHospitals) {
      for (const p of h.physicians) physLookup.set(p.npi, p);
    }
    for (const grp of opGroups) {
      for (const row of grp.rows) {
        const p = physLookup.get(String(row.covered_recipient_npi || ''));
        if (!p) continue;
        const amt = parseFloat(row.total_amount_of_payment_usdollars || '0') || 0;
        if (amt <= 0) continue;
        const label = grp.kw === 'Boston Scientific' ? 'Boston Sci' : grp.kw;
        p.openPayments2025[label] = Math.round((p.openPayments2025[label] || 0) + amt);
      }
    }

    // Compute dynamic map center & top city region views
    const validHosps = topHospitals.filter(h => h.lat !== 0 && h.lng !== 0);
    let center: [number, number] = geo.center;
    if (validHosps.length > 0) {
      const avgLng = validHosps.reduce((s, h) => s + h.lng, 0) / validHosps.length;
      const avgLat = validHosps.reduce((s, h) => s + h.lat, 0) / validHosps.length;
      center = [Number(avgLng.toFixed(4)), Number(avgLat.toFixed(4))];
    }

    // Build up to 4 quick-fly city clusters
    const cityBuckets = new Map<string, { lat: number; lng: number; count: number }>();
    for (const h of validHosps) {
      const b = cityBuckets.get(h.city) || { lat: 0, lng: 0, count: 0 };
      b.lat += h.lat; b.lng += h.lng; b.count += 1;
      cityBuckets.set(h.city, b);
    }
    const topCities = Array.from(cityBuckets.entries())
      .sort((a, b) => b[1].count - a[1].count)
      .slice(0, 4)
      .map(([city, b]) => ({
        id: city.toLowerCase().replace(/\s+/g, '_'),
        label: city,
        center: [Number((b.lng / b.count).toFixed(4)), Number((b.lat / b.count).toFixed(4))] as [number, number],
        zoom: 10.2,
      }));

    const dataset: TerritoryDataset = {
      id: `${geo.stateCode.toLowerCase()}-${product.id}-${Date.now().toString(36)}`,
      territoryLabel: geo.label,
      productId: product.id,
      productName: product.name,
      company: product.company,
      category: product.category,
      stateCode: geo.stateCode,
      defaultCenter: center,
      defaultZoom: geo.cities && geo.cities.length <= 20 ? 8.4 : geo.zoom,
      regionViews: [
        { id: 'all', label: 'Full Territory', center, zoom: geo.cities && geo.cities.length <= 20 ? 8.4 : geo.zoom },
        ...topCities,
      ],
      hospitals: topHospitals,
      sourceNote: `Live CMS 2024 Medicare Physician (${targetCpts.map(c => c.code).join(', ')}) & Inpatient DRG (${drgCodes.join(', ') || 'N/A'}), US Census Geocoder & 2025 Open Payments.`,
      builtAt: new Date().toISOString().slice(0, 10),
    };

    return NextResponse.json({ dataset });
  } catch (err) {
    console.error('Territory build error:', err);
    return NextResponse.json({ error: 'Failed to pull live CMS territory data. Please try again.' }, { status: 500 });
  }
}

export async function GET(req: NextRequest) {
  const q = String(req.nextUrl.searchParams.get('q') || '').trim();
  const productId = String(req.nextUrl.searchParams.get('productId') || '').trim();
  const productJson = req.nextUrl.searchParams.get('product');
  let product: MedTechProduct | undefined = productId ? findProductById(productId) : undefined;
  if (!product && productJson) {
    try {
      product = JSON.parse(productJson) as MedTechProduct;
    } catch {
      product = undefined;
    }
  }
  return buildTerritory(product, q);
}

export async function POST(req: NextRequest) {
  const body = await req.json();
  return buildTerritory(body.product as MedTechProduct, String(body.geographyQuery || '').trim());
}

