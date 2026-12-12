// Redis access for accounts & sync. Works with either:
//  • a REST endpoint (Upstash, incl. Vercel's "Upstash for Redis"): *_REST_API_URL + *_REST_API_TOKEN
//    (any prefix, e.g. KV_REST_API_URL or STORAGE_REST_API_URL), or UPSTASH_REDIS_REST_URL/_TOKEN
//  • a normal Redis connection string (Vercel's "Redis", Redis Cloud, …): REDIS_URL / KV_URL / *_REDIS_URL
function findRest() {
  const e = process.env;
  if (e.UPSTASH_REDIS_REST_URL && e.UPSTASH_REDIS_REST_TOKEN) return { url: e.UPSTASH_REDIS_REST_URL, token: e.UPSTASH_REDIS_REST_TOKEN };
  for (const k of Object.keys(e)) {
    if (!k.endsWith('_REST_API_URL')) continue;
    const token = e[k.replace(/_URL$/, '_TOKEN')];
    if (e[k] && token) return { url: e[k], token };
  }
  return null;
}
function findTcp() {
  const e = process.env;
  const k = ['REDIS_URL', 'KV_URL'].find((x) => e[x]) || Object.keys(e).find((x) => /REDIS_URL$/.test(x) && /^rediss?:\/\//.test(e[x] || ''));
  return k && /^rediss?:\/\//.test(e[k]) ? e[k] : null;
}

export const redisConfigured = () => !!(findRest() || findTcp());

/** Which Redis variables we can see (names only, for setup diagnostics). */
export function redisDiagnostics() {
  const names = Object.keys(process.env).filter((k) => /REDIS|KV_|REST_API/.test(k)).sort();
  return { rest: !!findRest(), tcp: !!findTcp(), names };
}

let tcpClient = null;
async function tcp(url) {
  if (!tcpClient) {
    const { createClient } = await import('redis');
    const c = createClient({ url, socket: { connectTimeout: 8000 } });
    c.on('error', (e) => console.error('redis', e.message));
    tcpClient = c.connect().then(() => c).catch((e) => { tcpClient = null; throw e; });
  }
  return tcpClient;
}

/** Runs commands in order. Returns the results (throws on any error). */
export async function pipe(cmds) {
  const rest = findRest();
  if (rest) {
    const res = await fetch(`${rest.url.replace(/\/+$/, '')}/pipeline`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${rest.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(cmds),
    });
    if (!res.ok) throw new Error(`redis ${res.status}`);
    const out = await res.json();
    return out.map((r) => { if (r.error) throw new Error(`redis: ${r.error}`); return r.result; });
  }
  const url = findTcp();
  if (!url) throw new Error('redis not configured');
  const c = await tcp(url);
  const out = [];
  for (const args of cmds) out.push(await c.sendCommand(args.map(String)));
  return out;
}

export const cmd = async (...args) => (await pipe([args]))[0];
