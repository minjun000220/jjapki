// Row-level sync for one account.
//
// Storage per user (Redis):
//   u:{uid}:rows   hash   "table|<id as JSON>" → JSON { v: row|null(deleted), d: deviceId, s: seq }
//   u:{uid}:log    zset   "table|id" scored by the seq of its latest write
//   u:{uid}:seq    counter of writes
//   u:{uid}:epoch  bumped when the account data is replaced wholesale (restore)
//
// GET  /api/sync → { epoch, seq, count }
// POST /api/sync { device, epoch, cursor, reset?, changes: [{ t, id, v }], pull? }
//   → { epoch, cursor, changes: [{ t, id, v }], more }   or { epochChanged: true, epoch }
import { pipe } from './_lib/redis.js';
import { authConfigured, cors, readBody, verifyToken } from './_lib/auth.js';

const TABLES = new Set(['decks', 'notetypes', 'notes', 'cards', 'revlog', 'media', 'summaries']);
const PULL_ROWS = 400;
const PULL_BYTES = 3_000_000; // stay under Vercel's 4.5MB response limit

export const config = { maxDuration: 60 };

export default async function handler(req, res) {
  if (cors(req, res)) return;
  if (!authConfigured()) return res.status(503).json({ error: '서버에 동기화 기능이 설정되지 않았어요.' });
  const who = verifyToken(req);
  if (!who) return res.status(401).json({ error: '다시 로그인해 주세요.' });
  const k = (s) => `u:${who.uid}:${s}`;

  try {
    if (req.method === 'GET') {
      const [epoch, seq, count] = await pipe([['GET', k('epoch')], ['GET', k('seq')], ['HLEN', k('rows')]]);
      return res.status(200).json({ epoch: Number(epoch) || 0, seq: Number(seq) || 0, count });
    }
    if (req.method !== 'POST') return res.status(405).json({ error: 'POST 만 받아요' });

    const body = readBody(req);
    const device = String(body.device || '').slice(0, 40);
    let epoch = Number(await pipe([['GET', k('epoch')]]).then((r) => r[0])) || 0;

    if (body.reset) {
      const r = await pipe([['INCR', k('epoch')], ['DEL', k('rows')], ['DEL', k('log')]]);
      epoch = r[0];
    } else if (body.epoch != null && Number(body.epoch) !== epoch) {
      return res.status(200).json({ epochChanged: true, epoch });
    }

    // ---- push
    const changes = (Array.isArray(body.changes) ? body.changes : []).filter((c) => TABLES.has(c?.t) && c.id != null);
    if (changes.length) {
      const end = await pipe([['INCRBY', k('seq'), changes.length]]).then((r) => r[0]);
      const hset = ['HSET', k('rows')];
      const zadd = ['ZADD', k('log')];
      changes.forEach((c, i) => {
        const field = `${c.t}|${JSON.stringify(c.id)}`; // keeps number vs string ids
        const s = end - changes.length + 1 + i;
        hset.push(field, JSON.stringify({ v: c.v ?? null, d: device, s }));
        zadd.push(s, field);
      });
      await pipe([hset, zadd]);
    }

    // ---- pull
    let cursor = Number(body.cursor) || 0;
    const out = [];
    let more = false;
    if (body.pull !== false) {
      const range = await pipe([['ZRANGEBYSCORE', k('log'), `(${cursor}`, '+inf', 'WITHSCORES', 'LIMIT', 0, PULL_ROWS]]).then((r) => r[0]);
      const fields = [];
      const scores = [];
      for (let i = 0; i < range.length; i += 2) { fields.push(range[i]); scores.push(Number(range[i + 1])); }
      if (fields.length) {
        const vals = await pipe([['HMGET', k('rows'), ...fields]]).then((r) => r[0]);
        let bytes = 0;
        for (let i = 0; i < fields.length; i++) {
          if (bytes > PULL_BYTES) { more = true; break; }
          cursor = scores[i];
          if (!vals[i]) continue;
          const row = JSON.parse(vals[i]);
          if (row.d === device) continue; // our own write
          const sep = fields[i].indexOf('|');
          out.push({ t: fields[i].slice(0, sep), id: JSON.parse(fields[i].slice(sep + 1)), v: row.v });
          bytes += vals[i].length;
        }
        if (fields.length === PULL_ROWS) more = true;
      }
    }
    return res.status(200).json({ epoch, cursor, changes: out, more });
  } catch (e) {
    console.error(e);
    return res.status(500).json({ error: '동기화 서버 오류' });
  }
}
