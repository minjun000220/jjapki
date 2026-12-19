// 아벤어학원 레벨테스트 사이트의 AI 를 빌려 쓰기 (OpenAI 키 필요 없음).
//   AI_PROXY_URL = 레벨테스트 사이트 주소 (예: https://xxx.vercel.app)
//   AI_PROXY_KEY = 그 사이트 PARTNER_API_KEYS 에 등록한 이 사이트용 키
// 키는 이 서버에서만 쓰고 브라우저에는 보내지 않는다.
import { buildOpenAIRequest, parseOpenAIResponse } from '../../src/lib/summarize-core.js';

const clean = (v) => String(v || '').trim().replace(/^['"]|['"]$/g, '').replace(/^Bearer\s+/i, '').trim();
const URL_ = () => clean(process.env.AI_PROXY_URL).replace(/\/+$/, '');
const KEY = () => clean(process.env.AI_PROXY_KEY);

export const proxyConfigured = () => !!(URL_() && KEY());

export class ProxyError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

export async function summarizeWithProxy(images, opts) {
  const base = /\/v1$/.test(URL_()) ? URL_() : `${URL_()}/api/partner/v1`;
  let r;
  try {
    r = await fetch(`${base}/chat/completions`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${KEY()}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(buildOpenAIRequest(images, opts)),
      signal: AbortSignal.timeout(115000),
    });
  } catch (e) {
    throw new ProxyError(`AI 서버에 연결하지 못했어요 (${e.name === 'TimeoutError' ? '시간 초과' : e.message})`, 502);
  }
  const body = await r.json().catch(() => ({}));
  if (!r.ok) {
    const msg = body?.error?.message || `AI 서버 오류 (${r.status})`;
    if (r.status === 401) throw new ProxyError('AI_PROXY_KEY 가 레벨테스트 사이트에 등록된 키와 달라요. 관리자에게 알려 주세요.', 502);
    throw new ProxyError(msg, r.status);
  }
  return parseOpenAIResponse(body);
}
