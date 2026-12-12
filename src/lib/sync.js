// Row-level sync between this profile's IndexedDB and the account on the server.
//
// Every local write to a synced table is noted in the `outbox` table by a Dexie
// middleware. A sync pushes those rows (current value, or null if deleted), then
// pulls rows other devices changed since our cursor. Last write to reach the
// server wins per row; review logs never conflict because their ids are unique.
import Dexie from 'dexie';
import { api, ApiError } from './api.js';
import { getAccount, updateAccount } from './account.js';

export const SYNCED = ['decks', 'notetypes', 'notes', 'cards', 'revlog', 'media', 'summaries'];
const PUSH_ROWS = 500;
const PUSH_BYTES = 2_500_000;
const MAX_ROW_BYTES = 3_500_000;

let applyingRemote = false;
const localChange = new Set();
export const onLocalChange = (fn) => { localChange.add(fn); return () => localChange.delete(fn); };
const resetKey = (pid) => `jjapki.syncReset.${pid}`;
const okey = (t, id) => `${t}|${JSON.stringify(id)}`;

/** Dexie middleware: records which synced rows changed. */
export function syncMiddleware(getDb, pid) {
  return {
    stack: 'dbcore',
    name: 'jjapki-sync',
    create(down) {
      return {
        ...down,
        table(name) {
          const t = down.table(name);
          if (!SYNCED.includes(name)) return t;
          const kp = t.schema.primaryKey.keyPath;
          return {
            ...t,
            async mutate(req) {
              const res = await t.mutate(req);
              if (!applyingRemote) {
                let ids = null;
                if (req.type === 'add' || req.type === 'put') ids = req.keys || req.values.map((v) => v[kp]);
                else if (req.type === 'delete') ids = req.keys;
                else if (req.type === 'deleteRange') localStorage.setItem(resetKey(pid), '1'); // e.g. restore from backup
                if (ids?.length) {
                  const n = Date.now() + Math.random();
                  Dexie.ignoreTransaction(() => getDb().table('outbox').bulkPut(ids.map((id) => ({ k: okey(name, id), t: name, id, n }))))
                    .catch((e) => console.warn('outbox', e));
                }
                localChange.forEach((fn) => fn(pid));
              }
              return res;
            },
          };
        },
      };
    },
  };
}

// ---------- status (for the UI) ----------
const statusListeners = new Set();
let status = { phase: 'idle', error: null };
const setStatus = (s) => { status = { ...status, ...s }; statusListeners.forEach((fn) => fn(status)); };
export const getSyncStatus = () => status;
export const onSyncStatus = (fn) => { statusListeners.add(fn); return () => statusListeners.delete(fn); };

// ---------- helpers ----------
async function blobToB64(blob) {
  const buf = new Uint8Array(await blob.arrayBuffer());
  let bin = '';
  for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000));
  return btoa(bin);
}
function b64ToBlob(data, type) {
  const bin = atob(data);
  const arr = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
  return new Blob([arr], { type });
}
const toWire = async (t, row) => (t === 'media' && row ? { name: row.name, type: row.blob?.type || '', data: await blobToB64(row.blob) } : row ?? null);
const fromWire = (t, v) => (t === 'media' && v ? { name: v.name, blob: b64ToBlob(v.data, v.type) } : v);

async function queueAll(db) {
  const n = Date.now();
  for (const t of SYNCED) {
    const ids = await db.table(t).toCollection().primaryKeys();
    await db.table('outbox').bulkPut(ids.map((id) => ({ k: okey(t, id), t, id, n })));
  }
}

async function wipeLocal(db) {
  applyingRemote = true;
  try {
    await db.transaction('rw', [...SYNCED, 'outbox'], async () => {
      for (const t of [...SYNCED, 'outbox']) await db.table(t).clear();
    });
  } finally { applyingRemote = false; }
}

/** Nothing studied or written by the user yet (only the built-in decks). */
async function isPristine(db) {
  if (await db.table('revlog').count()) return false;
  if (await db.table('summaries').count()) return false;
  const own = await db.table('notes').filter((n) => !(n.tags || []).some((t) => t === '토익' || t === '예시')).count();
  return own === 0;
}

async function applyChanges(db, changes) {
  if (!changes.length) return 0;
  const pending = new Set(await db.table('outbox').toCollection().primaryKeys());
  const byTable = new Map();
  for (const c of changes) {
    if (!SYNCED.includes(c.t) || pending.has(okey(c.t, c.id))) continue; // our unsent edit wins
    if (!byTable.has(c.t)) byTable.set(c.t, { put: [], del: [] });
    if (c.v == null) byTable.get(c.t).del.push(c.id);
    else byTable.get(c.t).put.push(fromWire(c.t, c.v));
  }
  applyingRemote = true;
  try {
    await db.transaction('rw', [...byTable.keys()], async () => {
      for (const [t, { put, del }] of byTable) {
        if (put.length) await db.table(t).bulkPut(put);
        if (del.length) await db.table(t).bulkDelete(del);
      }
    });
  } finally { applyingRemote = false; }
  return changes.length;
}

// ---------- sync ----------
let running = null;
let again = false;

/**
 * Syncs the profile with its account. Resolves to true when local data changed.
 * opts.chooseFirstSync(): called when both this device and the account already
 * have cards; resolves to 'server' | 'merge' | null (decide later).
 */
export function syncNow(db, pid, opts = {}) {
  if (running) { again = true; return running; }
  running = (async () => {
    let changed = false;
    do {
      again = false;
      changed = (await runSync(db, pid, opts)) || changed;
    } while (again);
    return changed;
  })().finally(() => { running = null; });
  return running;
}

async function runSync(db, pid, opts) {
  const acc = getAccount(pid);
  if (!acc?.token) return false;
  setStatus({ phase: 'syncing', error: null });
  let changed = false;
  let { epoch, cursor = 0 } = acc;
  const call = (body) => api('/api/sync', { method: 'POST', token: acc.token, body: { device: acc.device, ...body } });
  const save = () => updateAccount(pid, { epoch, cursor });

  try {
    let reset = localStorage.getItem(resetKey(pid)) === '1';

    // First sync of this profile with this account.
    if (epoch == null) {
      const st = await api('/api/sync', { token: acc.token });
      if (st.count === 0) {
        reset = true;
      } else if (await isPristine(db)) {
        await wipeLocal(db); changed = true; cursor = 0; epoch = st.epoch;
      } else {
        const choice = await opts.chooseFirstSync?.();
        if (!choice) { setStatus({ phase: 'idle' }); return false; }
        if (choice === 'server') { await wipeLocal(db); changed = true; }
        else await queueAll(db);
        cursor = 0; epoch = st.epoch;
      }
      save();
    }
    if (reset) { await queueAll(db); localStorage.removeItem(resetKey(pid)); }

    // ---- push
    for (;;) {
      const batch = await db.table('outbox').orderBy('k').limit(PUSH_ROWS).toArray();
      if (!batch.length) break;
      const changes = [];
      const sent = [];
      let bytes = 0;
      for (const o of batch) {
        const v = await toWire(o.t, await db.table(o.t).get(o.id));
        const size = v ? JSON.stringify(v).length : 10;
        if (size > MAX_ROW_BYTES) { sent.push(o); continue; } // too big to sync (huge media file)
        if (changes.length && bytes + size > PUSH_BYTES) break;
        changes.push({ t: o.t, id: o.id, v });
        sent.push(o);
        bytes += size;
      }
      const res = await call({ epoch: reset ? undefined : epoch, cursor, reset, changes, pull: false });
      if (res.epochChanged) { // someone replaced the account's data (restore on another device)
        await wipeLocal(db); changed = true; cursor = 0; epoch = res.epoch; save();
        break;
      }
      epoch = res.epoch; reset = false; save();
      // forget what we sent, unless it changed again meanwhile
      await db.transaction('rw', 'outbox', async () => {
        for (const o of sent) {
          const cur = await db.table('outbox').get(o.k);
          if (cur && cur.n === o.n) await db.table('outbox').delete(o.k);
        }
      });
    }

    // ---- pull
    for (let guard = 0; guard < 10000; guard++) {
      const res = await call({ epoch, cursor, pull: true });
      if (res.epochChanged) { await wipeLocal(db); changed = true; cursor = 0; epoch = res.epoch; save(); continue; }
      if (await applyChanges(db, res.changes)) changed = true;
      cursor = res.cursor; epoch = res.epoch; save();
      if (!res.more) break;
    }

    updateAccount(pid, { lastSync: Date.now() });
    setStatus({ phase: 'idle', error: null, last: Date.now() });
  } catch (e) {
    console.warn('sync failed', e);
    const offline = e instanceof ApiError && e.status === 0;
    if (e instanceof ApiError && e.status === 401) updateAccount(pid, { expired: true });
    setStatus({ phase: offline ? 'offline' : 'error', error: e.message });
  }
  return changed;
}
