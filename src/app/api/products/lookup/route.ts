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
    if (!text) {
      return NextResponse.json(
        { error: 'AI lookup is temporarily unavailable. You can still pick any product from the catalog.' },
        { status: 503 }
      );
    }

    const parsed = JSON.parse(text);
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

