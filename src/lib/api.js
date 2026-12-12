// Talking to the jjapki server (Vercel functions): accounts, sync, AI summary.
import { isNative } from './native.js';

/** Base URL of the server, '' for same-origin (website), or null if unknown (app without a server set). */
export function apiBase() {
  let custom = '';
  try { custom = (JSON.parse(localStorage.getItem('jjapki.ai') || '{}').serverUrl || '').replace(/\/+$/, ''); } catch {}
  if (custom) return custom;
  const built = (import.meta.env.VITE_API_BASE || '').replace(/\/+$/, '');
  if (built) return built;
  return isNative ? null : '';
}

export class ApiError extends Error {
  constructor(message, status, body) { super(message); this.status = status; this.body = body; }
}

export async function api(path, { method = 'GET', body, token, signal } = {}) {
  const base = apiBase();
  if (base == null) throw new ApiError('설정에서 서버 주소를 먼저 넣어 주세요.', 0);
  let res;
  try {
    res = await fetch(`${base}${path}`, {
      method,
      signal,
      headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError('서버에 연결하지 못했어요. 인터넷 연결을 확인해 주세요.', 0);
  }
  const data = await res.json().catch(() => null);
  if (!res.ok || !data) {
    if (res.status === 404) throw new ApiError('서버를 찾지 못했어요. 서버 주소를 확인해 주세요.', 404, data);
    throw new ApiError(data?.error || `서버 오류 (${res.status})`, res.status, data);
  }
  return data;
}

let infoPromise = null;
/** What the server offers: { auth: bool, ai: bool }. Cached for the session. */
export function serverInfo() {
  return (infoPromise ||= api('/api/auth').catch((e) => { infoPromise = null; return { auth: false, ai: false, error: e.message }; }));
}
export const resetServerInfo = () => { infoPromise = null; };
