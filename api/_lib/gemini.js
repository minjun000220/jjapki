// Google Gemini (free tier friendly) for the concept-page summary.
// Model: GEMINI_MODEL if set, otherwise the newest stable "…-flash" model the key can use.
import { buildGeminiRequest, parseGeminiResponse } from '../../src/lib/summarize-core.js';

const BASE = () => (process.env.GEMINI_BASE_URL || 'https://generativelanguage.googleapis.com').replace(/\/+$/, '');
const headers = () => ({ 'x-goog-api-key': process.env.GEMINI_API_KEY, 'Content-Type': 'application/json' });

export class GeminiError extends Error {
  constructor(message, status) { super(message); this.status = status; }
}

let picked = null;
const newer = (a, b) => { for (let i = 0; i < Math.max(a.length, b.length); i++) { const d = (a[i] || 0) - (b[i] || 0); if (d) return d > 0; } return false; };
async function pickModel() {
  if (process.env.GEMINI_MODEL) return process.env.GEMINI_MODEL;
  if (picked) return picked;
  let best = null;
  let pageToken = '';
  for (let i = 0; i < 10; i++) {
    const r = await fetch(`${BASE()}/v1beta/models?pageSize=200${pageToken ? `&pageToken=${pageToken}` : ''}`, { headers: headers() });
    const body = await r.json().catch(() => ({}));
    if (!r.ok) throw new GeminiError(body?.error?.message || `models ${r.status}`, r.status);
    for (const m of body.models || []) {
      const id = String(m.name || '').replace(/^models\//, '');
      const v = /^gemini-(\d+(?:\.\d+)?)-flash$/.exec(id); // stable Flash only (no lite/preview/tts/live)
      if (!v || !(m.supportedGenerationMethods || []).includes('generateContent')) continue;
      const ver = v[1].split('.').map(Number);
      if (!best || newer(ver, best.ver)) best = { id, ver };
    }
    if (!body.nextPageToken) break;
    pageToken = encodeURIComponent(body.nextPageToken);
  }
  if (!best) throw new GeminiError('쓸 수 있는 Gemini Flash 모델을 찾지 못했어요. GEMINI_MODEL 을 지정해 주세요.', 500);
  picked = best.id;
  return picked;
}

export async function summarizeWithGemini(images, opts) {
  const model = await pickModel();
  const r = await fetch(`${BASE()}/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
    method: 'POST', headers: headers(), body: JSON.stringify(buildGeminiRequest(images, opts)),
  });
  const body = await r.json().catch(() => ({}));
  if (!r.ok) {
    if (r.status === 404) picked = null; // model retired → pick again next time
    throw new GeminiError(body?.error?.message || `gemini ${r.status}`, r.status);
  }
  return parseGeminiResponse(body);
}
