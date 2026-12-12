// Vercel serverless function: POST /api/summarize
// body: { images: [{ mediaType, data }], note? }  →  summary JSON
// Needs ANTHROPIC_API_KEY in the Vercel project's environment variables.
// When accounts are configured (AUTH_SECRET + Redis), a login token is required.
import Anthropic from '@anthropic-ai/sdk';
import { buildRequest, parseResponse } from '../src/lib/summarize-core.js';
import { authConfigured, cors, verifyToken } from './_lib/auth.js';

const MAX_IMAGES = 4;
const MAX_BYTES = 4 * 1024 * 1024; // Vercel's request body limit is ~4.5MB

export const config = { maxDuration: 120 };

export default async function handler(req, res) {
  if (cors(req, res)) return;
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST 만 받아요' });
  if (!process.env.ANTHROPIC_API_KEY) return res.status(503).json({ error: '서버에 AI 키가 설정되지 않았어요. 설정에서 내 API 키를 넣어 주세요.' });

  // With accounts switched on, only signed-in users may spend the server's key.
  if (authConfigured() && !verifyToken(req)) return res.status(401).json({ error: '로그인하면 AI 요약을 쓸 수 있어요.', login: true });

  const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {};
  const images = Array.isArray(body.images) ? body.images.slice(0, MAX_IMAGES) : [];
  const valid = images.every((i) => /^image\/(jpeg|png|webp|gif)$/.test(i?.mediaType) && typeof i?.data === 'string');
  if (!images.length || !valid) return res.status(400).json({ error: '사진이 없어요' });
  if (images.reduce((n, i) => n + i.data.length, 0) > MAX_BYTES) return res.status(413).json({ error: '사진이 너무 커요' });

  const client = new Anthropic();
  try {
    const message = await client.beta.messages.stream(buildRequest(images, { note: String(body.note || '').slice(0, 500) })).finalMessage();
    return res.status(200).json(parseResponse(message));
  } catch (e) {
    if (e instanceof Anthropic.RateLimitError) return res.status(429).json({ error: '요청이 몰렸어요. 잠시 후 다시 해 주세요.' });
    if (e instanceof Anthropic.APIError) return res.status(502).json({ error: `AI 서버 오류 (${e.status ?? '연결'})` });
    return res.status(500).json({ error: e.message || '정리하지 못했어요' });
  }
}
