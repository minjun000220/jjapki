// Minimal Upstash Redis REST client (no SDK needed).
// Vercel's Upstash integration sets KV_REST_API_URL / KV_REST_API_TOKEN;
// a plain Upstash database gives UPSTASH_REDIS_REST_URL / _TOKEN.
const env = () => ({
  url: (process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || '').replace(/\/+$/, ''),
  token: process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || '',
});

export const redisConfigured = () => { const { url, token } = env(); return !!(url && token); };

/** Runs commands in one round trip. Returns the results in order (throws on any error). */
export async function pipe(cmds) {
  const { url, token } = env();
  const res = await fetch(`${url}/pipeline`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(cmds),
  });
  if (!res.ok) throw new Error(`redis ${res.status}`);
  const out = await res.json();
  return out.map((r) => { if (r.error) throw new Error(`redis: ${r.error}`); return r.result; });
}

export const cmd = async (...args) => (await pipe([args]))[0];
