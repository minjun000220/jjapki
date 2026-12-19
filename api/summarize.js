// Vercel serverless function: POST /api/summarize
// body: { images: [{ mediaType, data }], note? }  →  summary JSON
// Needs one of these in the Vercel environment (checked in this order):
//   AI_PROXY_URL + AI_PROXY_KEY  — 아벤어학원 레벨테스트 사이트의 AI 를 빌려 쓰기 (OpenAI 키 필요 없음)
//   GEMINI_API_KEY (Google, has a free tier) or ANTHROPIC_API_KEY
// If both Gemini and Anthropic are set, Gemini is used unless AI_PROVIDER=anthropic.
// When accounts are configured (AUTH_SECRET + Redis), a login token is required.
import Anthropic from '@anthropic-ai/sdk';
import { buildRequest, parseResponse } from '../src/lib/summarize-core.js';
import { authConfigured, cors, verifyToken } from './_lib/auth.js';
import { GeminiError, summarizeWithGemini } from './_lib/gemini.js';
import { ProxyError, proxyConfigured, summarizeWithProxy } from './_lib/proxy.js';

const MAX_IMAGES = 4;
const MAX_BYTES = 4 * 1024 * 1024; // Vercel's request body limit is ~4.5MB

export const config = { maxDuration: 120 };

export const useGemini = () => !!process.env.GEMINI_API_KEY && process.env.AI_PROVIDER !== 'anthropic';

export default async function handler(req, res) {
  if (cors(req, res)) return;
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST 만 받아요' });
  const provider = proxyConfigured() && !['gemini', 'anthropic'].includes(process.env.AI_PROVIDER)
    ? 'proxy' : useGemini() ? 'gemini' : process.env.ANTHROPIC_API_KEY ? 'anthropic' : null;
  if (!provider) return res.status(503).json({ error: '서버에 AI 키가 설정되지 않았어요. 설정에서 내 API 키를 넣어 주세요.' });

  // With accounts switched on, only signed-in users may spend the server's key.
  if (authConfigured() && !verifyToken(req)) return res.status(401).json({ error: '로그인하면 AI 요약을 쓸 수 있어요.', login: true });

  const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {};
  const images = Array.isArray(body.images) ? body.images.slice(0, MAX_IMAGES) : [];
  const valid = images.every((i) => /^image\/(jpeg|png|webp|gif)$/.test(i?.mediaType) && typeof i?.data === 'string');
  if (!images.length || !valid) return res.status(400).json({ error: '사진이 없어요' });
  if (images.reduce((n, i) => n + i.data.length, 0) > MAX_BYTES) return res.status(413).json({ error: '사진이 너무 커요' });

  const note = String(body.note || '').slice(0, 500);
  if (provider === 'proxy') {
    try {
      return res.status(200).json(await summarizeWithProxy(images, { note }));
    } catch (e) {
      console.error(e);
      if (e instanceof ProxyError) {
        if (e.status === 429) return res.status(429).json({ error: '요청이 몰렸어요. 1~2분 뒤에 다시 해 주세요.' });
        return res.status(502).json({ error: e.message.startsWith('AI') ? e.message : `AI 서버 오류: ${e.message}` });
      }
      return res.status(500).json({ error: e.message || '정리하지 못했어요' });
    }
  }
  if (provider === 'gemini') {
    try {
      return res.status(200).json(await summarizeWithGemini(images, { note }));
    } catch (e) {
      console.error(e);
      if (e instanceof GeminiError) {
        if (e.status === 429) return res.status(429).json({ error: 'AI 무료 사용량이 잠시 꽉 찼어요. 1~2분 뒤에 다시 해 주세요.' });
        return res.status(502).json({ error: `AI 서버 오류 (${e.status})` });
      }
      return res.status(500).json({ error: e.message || '정리하지 못했어요' });
    }
  }

  const client = new Anthropic();
  try {
    const message = await client.beta.messages.stream(buildRequest(images, { note })).finalMessage();
    return res.status(200).json(parseResponse(message));
  } catch (e) {
    if (e instanceof Anthropic.RateLimitError) return res.status(429).json({ error: '요청이 몰렸어요. 잠시 후 다시 해 주세요.' });
    if (e instanceof Anthropic.APIError) return res.status(502).json({ error: `AI 서버 오류 (${e.status ?? '연결'})` });
    return res.status(500).json({ error: e.message || '정리하지 못했어요' });
  }
}
