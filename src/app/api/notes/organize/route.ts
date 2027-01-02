import { NextRequest, NextResponse } from 'next/server';
import { NoteSentiment, OrganizedNotePayload } from '@/lib/types';

interface OrganizeResponse {
  summary: string;
  organized: OrganizedNotePayload;
}

async function callGeminiNoteOrganizer(prompt: string): Promise<string | null> {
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
        signal: AbortSignal.timeout(10000),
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

function splitSentences(raw: string): string[] {
  return raw
    .replace(/\r\n/g, '\n')
    .split(/(?<=[.!?])\s+|\n+/)
    .map(s => s.trim())
    .filter(s => s.length > 2);
}

function normalizeSentence(s: string): string {
  const trimmed = s.replace(/^[-•*]\s*/, '').trim();
  if (!trimmed) return '';
  return trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
}

function organizeDeterministically(
  transcript: string,
  hospitalName: string,
  physicianNames: string[],
  productName: string,
  recordedViaVoice: boolean,
  durationSec?: number
): OrganizeResponse {
  const cleaned = transcript.trim();
  const sentences = splitSentences(cleaned);

  // 1. Stakeholders mentioned (match roster last names, "Dr. Name", and MedTech roles)
  const stakeholderSet = new Set<string>();
  const lowerAll = cleaned.toLowerCase();

  for (const fullName of physicianNames) {
    const parts = fullName.replace(/^Dr\.?\s*/i, '').trim().split(/\s+/);
    const last = parts[parts.length - 1];
    if (last && last.length >= 3 && new RegExp(`\\b${last.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(cleaned)) {
      stakeholderSet.add(fullName);
    }
  }

  const drMatches = cleaned.match(/\bDr\.?\s+[A-Z][a-zA-Z'-]+(?:\s+[A-Z][a-zA-Z'-]+)?/g) || [];
  for (const m of drMatches) {
    const norm = m.replace(/^Dr\.?\s*/i, 'Dr. ').trim();
    if (!Array.from(stakeholderSet).some(s => s.toLowerCase().includes(norm.toLowerCase().replace('dr. ', '')))) {
      stakeholderSet.add(norm);
    }
  }

  const roleMap: Array<[RegExp, string]> = [
    [/\bvac\b|value analysis/i, 'Value Analysis Committee (VAC)'],
    [/cath lab (?:director|manager|lead|coordinator)/i, 'Cath Lab Leadership'],
    [/structural heart coordinator|valve coordinator|tavr coordinator/i, 'Structural Heart Coordinator'],
    [/supply chain|purchasing|materials management|contracting/i, 'Supply Chain / Contracting'],
    [/service line director|vp of cardiology|cfo|administrator/i, 'Hospital Administration'],
    [/echo|echocardiographer|imaging/i, 'Imaging / Echo Team'],
    [/surgeon|ct surgery|cardiothoracic/i, 'CT Surgery'],
  ];
  for (const [rx, label] of roleMap) {
    if (rx.test(cleaned)) stakeholderSet.add(label);
  }

  // 2. Categorize each sentence into Action Items, Objections/Barriers, and Key Intel
  const actionPattern = /\b(need to|needs to|will |going to|gonna |follow up|follow-up|send |email |call |schedule |set up|book |proctor|in-service|inservice|bring |submit |packet|quote|pricing proposal|next week|tomorrow|monday|tuesday|wednesday|thursday|friday|by end of|action item|remind|circle back|check in)\b/i;
  const objectionPattern = /\b(concern|worried|pushback|objection|blocked|blocker|barrier|locked in|contract|exclusive|pricing|too expensive|cost|reimbursement|vac |committee|delay|delayed|waiting on|approval|block time|capacity|staffing|shortage|happy with|loyal to|skeptical|hesitant|issue|problem|challenge)\b/i;
  const intelPattern = /\b(mitraclip|triclip|pascal|evoque|sapien|evolut|watchman|amulet|farapulse|pulseselect|abbott|edwards|medtronic|boston|stryker|volume|cases|month|week|year|eval|evaluation|trial|convert|switch|implant|device|competitor|share|growth|pipeline|referral|referring|happy|loves|prefers|interested|open to)\b/i;

  const actionItems: Array<{ text: string; done: boolean }> = [];
  const objections: string[] = [];
  const keyIntel: string[] = [];

  for (const rawS of sentences) {
    const s = normalizeSentence(rawS);
    if (!s) continue;

    const isAction = actionPattern.test(s);
    const isObjection = objectionPattern.test(s);
    const isIntel = intelPattern.test(s);

    if (isAction) {
      actionItems.push({ text: s, done: false });
    }
    if (isObjection) {
      objections.push(s);
    }
    if (isIntel || (!isAction && !isObjection)) {
      keyIntel.push(s);
    }
  }

  // Keep lists crisp and deduplicated
  const dedup = (arr: string[], max: number) => Array.from(new Set(arr)).slice(0, max);
  const finalIntel = dedup(keyIntel, 6);
  const finalObjections = dedup(objections, 4);
  const finalActions = actionItems
    .filter((item, idx, self) => self.findIndex(x => x.text === item.text) === idx)
    .slice(0, 6);

  // 3. Sentiment inference
  const positiveHits = (lowerAll.match(/\b(great|excited|interested|ready|converting|champion|approved|loves|wants|commit|committed|scheduled|green light|moving forward|expanding|win|won|positive|strong|open to)\b/g) || []).length;
  const riskHits = (lowerAll.match(/\b(blocked|lost|rejected|declined|pushed back|pushback|stalled|problem|issue|concern|locked in|exclusive|no budget|denied|delayed|risk|unhappy)\b/g) || []).length;

  let sentiment: NoteSentiment = 'neutral';
  if (riskHits > positiveHits && riskHits > 0) sentiment = 'attention';
  else if (positiveHits > 0) sentiment = 'positive';

  // 4. Crisp Executive Summary
  const firstOneOrTwo = sentences.slice(0, 2).map(normalizeSentence).join(' ');
  const summary =
    firstOneOrTwo.length > 260
      ? `${firstOneOrTwo.slice(0, 257).trim()}...`
      : firstOneOrTwo || `Field call update logged for ${hospitalName} (${productName}).`;

  return {
    summary,
    organized: {
      keyIntel: finalIntel.length > 0 ? finalIntel : [summary],
      stakeholders: Array.from(stakeholderSet).slice(0, 8),
      objections: finalObjections,
      actionItems: finalActions,
      sentiment,
      recordedViaVoice,
      ...(typeof durationSec === 'number' && durationSec > 0 ? { durationSec: Math.round(durationSec) } : {}),
    },
  };
}

async function handleOrganize(body: {
  transcript?: string;
  hospitalName?: string;
  physicians?: string[];
  productName?: string;
  recordedViaVoice?: boolean;
  durationSec?: number;
}) {
  const transcript = String(body.transcript || '').trim();
  const hospitalName = String(body.hospitalName || 'Hospital Account').trim();
  const physicians = Array.isArray(body.physicians) ? body.physicians.map(String).slice(0, 30) : [];
  const productName = String(body.productName || 'MedTech Device').trim();
  const recordedViaVoice = Boolean(body.recordedViaVoice);
  const durationSec = typeof body.durationSec === 'number' ? body.durationSec : undefined;

  if (transcript.length < 3) {
    return NextResponse.json({ error: 'Please record or enter a field note first.' }, { status: 400 });
  }

  const prompt = `You are a MedTech territory sales copilot organizing a field rep's raw voice call note into crisp CRM-ready intelligence.

Hospital Account: ${hospitalName}
Active Product: ${productName}
Known Physicians at Account: ${physicians.length > 0 ? physicians.join(', ') : 'None listed'}
Raw Voice Transcript:
"""
${transcript.slice(0, 6000)}
"""

Return ONLY valid JSON matching this schema:
{
  "summary": "1-2 sentence executive takeaway of the call.",
  "stakeholders": ["Names of physicians or hospital roles mentioned"],
  "keyIntel": ["Concise bullet of clinical volume, competitive usage, or commercial insight"],
  "objections": ["Concise bullet of any barrier, VAC hurdle, pricing or contract objection (empty array if none)"],
  "actionItems": ["Concrete next step with timing if mentioned"],
  "sentiment": "positive | neutral | attention"
}`;

  try {
    const aiText = await callGeminiNoteOrganizer(prompt);
    if (aiText) {
      const parsed = JSON.parse(aiText);
      const validSentiment: NoteSentiment =
        parsed.sentiment === 'positive' || parsed.sentiment === 'attention' ? parsed.sentiment : 'neutral';

      const result: OrganizeResponse = {
        summary: String(parsed.summary || transcript.slice(0, 220)).slice(0, 950),
        organized: {
          keyIntel: Array.isArray(parsed.keyIntel) ? parsed.keyIntel.map(String).filter(Boolean).slice(0, 8) : [],
          stakeholders: Array.isArray(parsed.stakeholders) ? parsed.stakeholders.map(String).filter(Boolean).slice(0, 10) : [],
          objections: Array.isArray(parsed.objections) ? parsed.objections.map(String).filter(Boolean).slice(0, 6) : [],
          actionItems: Array.isArray(parsed.actionItems)
            ? parsed.actionItems
                .map((a: unknown) => ({ text: String(a || '').trim(), done: false }))
                .filter((a: { text: string }) => a.text.length > 0)
                .slice(0, 8)
            : [],
          sentiment: validSentiment,
          recordedViaVoice,
          ...(typeof durationSec === 'number' && durationSec > 0 ? { durationSec: Math.round(durationSec) } : {}),
        },
      };
      return NextResponse.json(result);
    }
  } catch {
    // Fall through to deterministic MedTech call-note organizer
  }

  const fallback = organizeDeterministically(
    transcript,
    hospitalName,
    physicians,
    productName,
    recordedViaVoice,
    durationSec
  );
  return NextResponse.json(fallback);
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    return handleOrganize(body);
  } catch {
    return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
  }
}
