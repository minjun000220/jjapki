// Client side of "개념서 요약": downscale photos, then ask Claude either
// directly with the user's own API key, or through our /api/summarize server.
import { apiBase } from './api.js';
import { getAccount } from './account.js';
import { currentProfileId } from './db.js';

const KEY = 'jjapki.ai';

export function loadAiSettings() {
  try { return { apiKey: '', serverUrl: '', ...JSON.parse(localStorage.getItem(KEY) || '{}') }; }
  catch { return { apiKey: '', serverUrl: '' }; }
}
export function saveAiSettings(s) {
  localStorage.setItem(KEY, JSON.stringify({ apiKey: (s.apiKey || '').trim(), serverUrl: (s.serverUrl || '').trim().replace(/\/+$/, '') }));
}

/** Where requests will go, or null if nothing is configured. */
export function aiRoute(s = loadAiSettings()) {
  if (s.apiKey) return { kind: 'key' };
  const base = apiBase();
  return base == null ? null : { kind: 'server', url: `${base}/api/summarize` };
}

/** Long edge ≤ 1568px (what Claude's vision uses anyway), JPEG. */
export async function prepareImage(file, maxEdge = 1568) {
  const bmp = await createImageBitmap(file).catch(async () => {
    const img = new Image();
    img.src = URL.createObjectURL(file);
    await img.decode();
    return img;
  });
  const scale = Math.min(1, maxEdge / Math.max(bmp.width, bmp.height));
  const w = Math.round(bmp.width * scale);
  const h = Math.round(bmp.height * scale);
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(bmp, 0, 0, w, h);
  const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
  return { mediaType: 'image/jpeg', data: dataUrl.slice(dataUrl.indexOf(',') + 1) };
}

export async function summarizePages(files, { note = '', onStage = () => {} } = {}) {
  const route = aiRoute();
  if (!route) throw new Error('설정 › AI 요약에서 API 키나 서버 주소를 먼저 넣어 주세요.');
  onStage('사진 준비 중');
  const images = [];
  for (const f of files) images.push(await prepareImage(f));
  onStage('AI가 읽고 정리하는 중');

  if (route.kind === 'key') {
    const [{ default: Anthropic }, core] = await Promise.all([import('@anthropic-ai/sdk'), import('./summarize-core.js')]);
    const client = new Anthropic({ apiKey: loadAiSettings().apiKey, dangerouslyAllowBrowser: true });
    try {
      const message = await client.beta.messages.stream(core.buildRequest(images, { note })).finalMessage();
      return core.parseResponse(message);
    } catch (e) {
      if (e instanceof Anthropic.AuthenticationError) throw new Error('API 키가 올바르지 않아요. 설정에서 확인해 주세요.');
      if (e instanceof Anthropic.RateLimitError) throw new Error('요청이 몰렸어요. 잠시 후 다시 해 주세요.');
      if (e instanceof Anthropic.APIConnectionError) throw new Error('인터넷 연결을 확인해 주세요.');
      if (e instanceof Anthropic.APIError) throw new Error(`AI 서버 오류 (${e.status})`);
      throw e;
    }
  }

  let res;
  try {
    const token = getAccount(currentProfileId())?.token;
    res = await fetch(route.url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify({ images, note }),
    });
  } catch {
    throw new Error('요약 서버에 연결하지 못했어요. 인터넷이나 서버 주소를 확인해 주세요.');
  }
  const body = await res.json().catch(() => null);
  if (!res.ok || !body) {
    if (res.status === 404) throw new Error('요약 서버를 찾지 못했어요. 설정에서 내 API 키를 넣어 주세요.');
    if (res.status === 401 && body?.login) throw Object.assign(new Error('로그인하면 AI 요약을 쓸 수 있어요.'), { login: true });
    throw new Error(body?.error || `요약 서버 오류 (${res.status})`);
  }
  const { normalizeSummary } = await import('./summarize-core.js');
  return normalizeSummary(body);
}

/** Markdown-ish plain text of a summary, for sharing/copying. */
export function summaryToText(s) {
  const out = [`# ${s.title}`];
  if (s.subject) out.push(`(${s.subject})`);
  for (const sec of s.sections) { out.push('', `## ${sec.heading}`, ...sec.points.map((p) => `- ${p}`)); }
  if (s.terms.length) { out.push('', '## 핵심 용어', ...s.terms.map((t) => `- ${t.term}: ${t.definition}`)); }
  return out.join('\n');
}
