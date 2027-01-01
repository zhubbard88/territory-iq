import { NextRequest, NextResponse } from 'next/server';
import { MedTechProduct } from '@/lib/types';

async function callGeminiJson(prompt: string): Promise<string | null> {
  const apiKey = process.env.GEMINI_API_KEY_RAW || process.env.GEMINI_API_KEY;
  if (!apiKey) return null;

  for (const model of ['gemini-2.5-flash-lite', 'gemini-3.1-flash-lite-preview', 'gemini-flash-latest']) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: {
            responseMimeType: 'application/json',
            temperature: 0.2,
          },
        }),
        signal: AbortSignal.timeout(12000),
      });

      if (res.ok) {
        const data = await res.json();
        const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
        if (text) return text.replace(/^```json\s*/i, '').replace(/```\s*$/, '').trim();
      }
    } catch {
      // try next model
    }
  }
  return null;
}

interface HeuristicTemplate {
  pattern: RegExp;
  category: string;
  subcategory: string;
  cptCodes: Array<{ code: string; label: string; role: 'primary' | 'secondary' | 'adjacent' }>;
  drgCodes: string[];
  defaultAsp: number;
  defaultQuotaUnits: number;
  defaultPayerMult: number;
  competitors: string[];
}

const HEURISTIC_TEMPLATES: HeuristicTemplate[] = [
  {
    pattern: /mitral|tricuspid|teer|tmtt|pascal|mitraclip|triclip|evoque|intrepid|tendyne/i,
    category: 'Structural Heart',
    subcategory: 'Transcatheter Mitral & Tricuspid (TMTT)',
    cptCodes: [
      { code: '33418', label: 'Transcatheter Mitral Repair (TEER)', role: 'primary' },
      { code: '33419', label: 'Additional Mitral Clip/Implant', role: 'secondary' },
      { code: '33361', label: 'TAVR Adjacent Structural Volume', role: 'adjacent' },
    ],
    drgCodes: ['266', '267'],
    defaultAsp: 32000,
    defaultQuotaUnits: 120,
    defaultPayerMult: 1.9,
    competitors: ['Edwards Lifesciences', 'Abbott', 'Medtronic'],
  },
  {
    pattern: /tavr|tavi|aortic|sapien|evolut|navitor|valve/i,
    category: 'Structural Heart',
    subcategory: 'Transcatheter Aortic Valve (TAVR)',
    cptCodes: [
      { code: '33361', label: 'Transcatheter Aortic Valve Replacement', role: 'primary' },
      { code: '33362', label: 'TAVR Open Femoral Approach', role: 'secondary' },
      { code: '33418', label: 'TEER Adjacent Structural Volume', role: 'adjacent' },
    ],
    drgCodes: ['266', '267'],
    defaultAsp: 32500,
    defaultQuotaUnits: 140,
    defaultPayerMult: 1.75,
    competitors: ['Edwards Lifesciences', 'Medtronic', 'Abbott'],
  },
  {
    pattern: /laao|watchman|amulet|atriclip|appendage/i,
    category: 'Structural Heart',
    subcategory: 'Left Atrial Appendage Occlusion (LAAO)',
    cptCodes: [
      { code: '33340', label: 'Percutaneous LAA Closure', role: 'primary' },
      { code: '93656', label: 'AFib Ablation (Adjacent EP)', role: 'adjacent' },
    ],
    drgCodes: ['273', '274'],
    defaultAsp: 16500,
    defaultQuotaUnits: 180,
    defaultPayerMult: 1.95,
    competitors: ['Boston Scientific', 'Abbott', 'AtriCure'],
  },
  {
    pattern: /afib|pfa|ablat|farapulse|pulseselect|varipulse|affera|carto|ensite|ep\b|electrophys/i,
    category: 'Electrophysiology',
    subcategory: 'AFib / Pulsed Field Ablation',
    cptCodes: [
      { code: '93656', label: 'AFib Pulmonary Vein Isolation', role: 'primary' },
      { code: '93653', label: 'SVT Ablation', role: 'secondary' },
      { code: '33340', label: 'LAAO Adjacent', role: 'adjacent' },
    ],
    drgCodes: ['273', '274'],
    defaultAsp: 8500,
    defaultQuotaUnits: 240,
    defaultPayerMult: 2.2,
    competitors: ['Boston Scientific', 'Biosense Webster (J&J)', 'Medtronic', 'Abbott'],
  },
  {
    pattern: /pacemaker|leadless|micra|aveir|icd|crt|defib|crm/i,
    category: 'Cardiac Rhythm Management',
    subcategory: 'CRM Implants & Leadless Pacing',
    cptCodes: [
      { code: '33274', label: 'Transcatheter Leadless Pacemaker', role: 'primary' },
      { code: '33208', label: 'Dual-Chamber Pacemaker', role: 'secondary' },
      { code: '33249', label: 'ICD / Defibrillator Implant', role: 'adjacent' },
    ],
    drgCodes: ['242', '243', '244'],
    defaultAsp: 11000,
    defaultQuotaUnits: 180,
    defaultPayerMult: 1.85,
    competitors: ['Medtronic', 'Abbott', 'Boston Scientific', 'Biotronik'],
  },
  {
    pattern: /stent|pci|coronary|ivl|shockwave|impella|atherectom|drug.coated|dcb|balloo/i,
    category: 'Interventional Cardiology',
    subcategory: 'Complex Coronary Intervention',
    cptCodes: [
      { code: '92928', label: 'Coronary Stent Placement (PCI)', role: 'primary' },
      { code: '92933', label: 'Coronary Atherectomy + Stent', role: 'secondary' },
      { code: '93458', label: 'Left Heart Catheterization', role: 'adjacent' },
    ],
    drgCodes: ['246', '247'],
    defaultAsp: 4800,
    defaultQuotaUnits: 320,
    defaultPayerMult: 2.1,
    competitors: ['Abbott', 'Boston Scientific', 'Medtronic', 'Shockwave (J&J)'],
  },
  {
    pattern: /peripheral|pad|thrombectom|inarii|penumbra|clot|vein|vascular|aaa|evar|graft/i,
    category: 'Peripheral Vascular',
    subcategory: 'Endovascular & Thrombectomy',
    cptCodes: [
      { code: '37225', label: 'Femoral/Popliteal Atherectomy', role: 'primary' },
      { code: '37226', label: 'Femoral/Popliteal Stent', role: 'secondary' },
      { code: '37184', label: 'Arterial Mechanical Thrombectomy', role: 'adjacent' },
    ],
    drgCodes: ['252', '253', '254'],
    defaultAsp: 6200,
    defaultQuotaUnits: 220,
    defaultPayerMult: 2.05,
    competitors: ['Boston Scientific', 'Medtronic', 'Inari Medical', 'Penumbra'],
  },
  {
    pattern: /knee|hip|shoulder|ortho|mako|rosa|velys|joint|arthroplast/i,
    category: 'Orthopedics',
    subcategory: 'Joint Reconstruction & Robotics',
    cptCodes: [
      { code: '27447', label: 'Total Knee Arthroplasty', role: 'primary' },
      { code: '27130', label: 'Total Hip Arthroplasty', role: 'secondary' },
      { code: '23472', label: 'Total Shoulder Arthroplasty', role: 'adjacent' },
    ],
    drgCodes: ['469', '470'],
    defaultAsp: 6500,
    defaultQuotaUnits: 260,
    defaultPayerMult: 2.5,
    competitors: ['Stryker', 'Zimmer Biomet', 'DePuy Synthes (J&J)', 'Smith+Nephew'],
  },
  {
    pattern: /spine|spinal|scs|neuromod|fusion|lumbar|cervical|mazor|excelsius/i,
    category: 'Spine & Neuromodulation',
    subcategory: 'Spine Fusion & Neuromodulation',
    cptCodes: [
      { code: '22612', label: 'Posterior Lumbar Fusion', role: 'primary' },
      { code: '63650', label: 'Spinal Cord Stimulator Lead', role: 'secondary' },
      { code: '22551', label: 'Anterior Cervical Discectomy/Fusion', role: 'adjacent' },
    ],
    drgCodes: ['459', '460'],
    defaultAsp: 14500,
    defaultQuotaUnits: 140,
    defaultPayerMult: 2.45,
    competitors: ['Medtronic', 'Globus Medical', 'Stryker', 'Boston Scientific'],
  },
  {
    pattern: /stroke|neuro|aneurysm|coil|flow.diverter|pipeline|solitaire|trevo/i,
    category: 'Neurovascular',
    subcategory: 'Neurointervention & Acute Stroke',
    cptCodes: [
      { code: '61645', label: 'Intracranial Mechanical Thrombectomy', role: 'primary' },
      { code: '61624', label: 'Intracranial Embolization / Coiling', role: 'secondary' },
    ],
    drgCodes: ['023', '024'],
    defaultAsp: 13500,
    defaultQuotaUnits: 130,
    defaultPayerMult: 2.15,
    competitors: ['Stryker', 'Medtronic', 'Penumbra', 'Cerenovus (J&J)'],
  },
];

function buildHeuristicFallback(query: string, companyHint: string) {
  const combined = `${query} ${companyHint}`;
  const match = HEURISTIC_TEMPLATES.find(t => t.pattern.test(combined)) || {
    category: 'Surgical Robotics & Specialty',
    subcategory: 'Specialty Medical Device',
    cptCodes: [
      { code: '47562', label: 'Minimally Invasive Surgical Procedure', role: 'primary' as const },
      { code: '49650', label: 'Laparoscopic Specialty Repair', role: 'secondary' as const },
    ],
    drgCodes: ['418', '419'],
    defaultAsp: 4500,
    defaultQuotaUnits: 200,
    defaultPayerMult: 2.4,
    competitors: ['Intuitive Surgical', 'Medtronic', 'Stryker'],
  };

  const inferredCompany =
    companyHint ||
    (query.match(/^(Edwards|Abbott|Medtronic|Boston Scientific|Stryker|Zimmer Biomet|Intuitive|AtriCure|Penumbra|Inari|Shockwave|Globus|Biosense Webster|J&J|Smith\+Nephew)/i)?.[0]) ||
    'Custom MedTech';

  return {
    name: query,
    company: inferredCompany,
    category: match.category,
    subcategory: match.subcategory,
    description: `Custom MedTech profile for ${query} mapped to high-volume CMS Medicare CPT/DRG procedure codes.`,
    cptCodes: match.cptCodes,
    drgCodes: match.drgCodes,
    defaultAsp: match.defaultAsp,
    defaultQuotaUnits: match.defaultQuotaUnits,
    defaultPayerMult: match.defaultPayerMult,
    competitors: match.competitors.filter(c => c.toLowerCase() !== inferredCompany.toLowerCase()).slice(0, 3),
    openPaymentsKeywords: [inferredCompany, ...match.competitors.slice(0, 2)],
  };
}

async function handleProductLookup(query: string, companyHint: string) {
  try {
    if (!query) {
      return NextResponse.json({ error: 'Please enter a product or procedure name.' }, { status: 400 });
    }

    const prompt = `You are a US medical device (MedTech) reimbursement and market intelligence expert.
Resolve the following medical device / product query into a structured JSON object for querying CMS Medicare Part B Physician Utilization (CPT/HCPCS) and CMS Inpatient DRG datasets.

User query: "${query}"
${companyHint ? `Company hint: "${companyHint}"` : ''}

Return ONLY valid JSON matching this exact schema:
{
  "name": "Product Name",
  "company": "Manufacturer Name",
  "category": "One of: Structural Heart, Electrophysiology, Cardiac Rhythm Management, Interventional Cardiology, Peripheral Vascular, Orthopedics, Spine & Neuromodulation, Neurovascular, Surgical Robotics & Specialty",
  "subcategory": "Short clinical subcategory",
  "description": "One crisp sentence describing the device and clinical indication.",
  "cptCodes": [
    { "code": "5-char CPT/HCPCS code", "label": "Short procedure name", "role": "primary" },
    { "code": "optional secondary/adjacent CPT", "label": "Short name", "role": "secondary" }
  ],
  "drgCodes": ["3-digit MS-DRG codes as strings, e.g. 266, 267"],
  "defaultAsp": 12000,
  "defaultQuotaUnits": 120,
  "defaultPayerMult": 2.0,
  "competitors": ["Competitor 1", "Competitor 2", "Competitor 3"],
  "openPaymentsKeywords": ["Own Company Short Name", "Competitor 1 Short Name", "Competitor 2 Short Name"]
}

Rules:
- Use REAL, valid US CPT/HCPCS codes that actually appear in CMS Medicare Part B Physician datasets (high-volume procedure codes physicians bill).
- Include 1 to 3 CPT codes (at least one with role "primary").
- defaultPayerMult should reflect realistic US total-all-payer-to-Medicare-FFS multiplier (e.g., 1.7-2.0 for elderly cardiac/valve, 2.2-2.8 for ortho/spine/robotics).`;

    const text = await callGeminiJson(prompt);
    const parsed = text ? JSON.parse(text) : buildHeuristicFallback(query, companyHint);
    const slug = `${parsed.company || 'custom'}-${parsed.name || query}`
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '')
      .slice(0, 48);

    const product: MedTechProduct = {
      id: `custom-${slug}-${Date.now().toString(36)}`,
      name: String(parsed.name || query),
      company: String(parsed.company || companyHint || 'Custom MedTech'),
      category: String(parsed.category || 'Surgical Robotics & Specialty'),
      subcategory: String(parsed.subcategory || 'Medical Device'),
      description: String(parsed.description || `Custom MedTech profile for ${query}.`),
      cptCodes: Array.isArray(parsed.cptCodes) && parsed.cptCodes.length > 0
        ? parsed.cptCodes.slice(0, 4).map((c: { code?: string; label?: string; role?: string }, idx: number) => ({
            code: String(c.code || '').trim().toUpperCase(),
            label: String(c.label || c.code || 'Procedure').trim(),
            role: idx === 0 ? 'primary' : (c.role === 'adjacent' ? 'adjacent' : 'secondary'),
          }))
        : [{ code: '33418', label: 'Primary Procedure', role: 'primary' }],
      drgCodes: Array.isArray(parsed.drgCodes)
        ? parsed.drgCodes.slice(0, 4).map((d: string | number) => String(d).padStart(3, '0'))
        : [],
      defaultAsp: Math.max(100, Number(parsed.defaultAsp) || 10000),
      defaultQuotaUnits: Math.max(10, Number(parsed.defaultQuotaUnits) || 100),
      defaultPayerMult: Math.min(3.5, Math.max(1.2, Number(parsed.defaultPayerMult) || 2.0)),
      competitors: Array.isArray(parsed.competitors) ? parsed.competitors.slice(0, 4).map(String) : [],
      openPaymentsKeywords: Array.isArray(parsed.openPaymentsKeywords) && parsed.openPaymentsKeywords.length > 0
        ? parsed.openPaymentsKeywords.slice(0, 4).map(String)
        : [String(parsed.company || companyHint || 'Medtronic')],
      isCustom: true,
    };

    return NextResponse.json({ product });
  } catch (err) {
    console.error('Product lookup error:', err);
    return NextResponse.json({ error: 'Failed to resolve product details.' }, { status: 500 });
  }
}

export async function GET(req: NextRequest) {
  const query = String(req.nextUrl.searchParams.get('query') || '').trim();
  const company = String(req.nextUrl.searchParams.get('company') || '').trim();
  return handleProductLookup(query, company);
}

export async function POST(req: NextRequest) {
  const body = await req.json();
  return handleProductLookup(String(body.query || '').trim(), String(body.company || '').trim());
}

