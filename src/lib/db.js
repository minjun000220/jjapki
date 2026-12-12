import Dexie from 'dexie';
import { syncMiddleware } from './sync.js';
import { DEFAULT_DECK_CONF, CARD_NEW } from './scheduler.js';
import { STOCK_NOTETYPES, cardOrdsForNote } from './template.js';

// ---------- profiles (like Anki's user profiles: each person keeps their own collection & colours) ----------
const PROFILES_KEY = 'jjapki.profiles';
const CURRENT_KEY = 'jjapki.currentProfile';

export function listProfiles() {
  try {
    const list = JSON.parse(localStorage.getItem(PROFILES_KEY) || '[]');
    if (Array.isArray(list) && list.length) return list;
  } catch {}
  const first = [{ id: 'default', name: '나', created: Date.now() }];
  localStorage.setItem(PROFILES_KEY, JSON.stringify(first));
  return first;
}

export function saveProfiles(list) {
  localStorage.setItem(PROFILES_KEY, JSON.stringify(list));
}

export function currentProfileId() {
  const list = listProfiles();
  const id = localStorage.getItem(CURRENT_KEY);
  return list.some((p) => p.id === id) ? id : list[0].id;
}

export function setCurrentProfile(id) {
  localStorage.setItem(CURRENT_KEY, id);
}

export function createProfile(name) {
  const list = listProfiles();
  const p = { id: `p${Date.now().toString(36)}`, name: name.trim() || '새 프로필', created: Date.now() };
  saveProfiles([...list, p]);
  return p;
}

export async function deleteProfile(id) {
  const list = listProfiles().filter((p) => p.id !== id);
  saveProfiles(list.length ? list : [{ id: 'default', name: '나', created: Date.now() }]);
  localStorage.removeItem(`jjapki.theme.${id}`);
  localStorage.removeItem(`jjapki.account.${id}`);
  localStorage.removeItem(`jjapki.account.${id}.last`);
  if (dbCache.has(id)) { dbCache.get(id).close(); dbCache.delete(id); }
  await Dexie.delete(`jjapki-${id}`);
}

// ---------- collection database ----------
const dbCache = new Map();

export function openCollection(profileId = currentProfileId()) {
  if (dbCache.has(profileId)) return dbCache.get(profileId);
  const db = new Dexie(`jjapki-${profileId}`);
  db.version(1).stores({
    decks: 'id, name',
    notetypes: 'id, name',
    notes: 'id, ntid, mod, *tags',
    cards: 'id, nid, did, type, due, [did+type]',
    revlog: 'id, cid, did, day',
    media: 'name',
    meta: 'key',
  });
  // v2: AI summaries of concept-book pages ("개념 요약")
  db.version(2).stores({ summaries: 'id, did, created' });
  // v3: rows changed locally that the account sync still has to send
  db.version(3).stores({ outbox: 'k' });
  db.use(syncMiddleware(() => db, profileId));
  dbCache.set(profileId, db);
  return db;
}

let idCounter = 0;
export function newId() {
  idCounter = (idCounter + 1) % 1000;
  return Date.now() * 1000 + idCounter;
}

export async function getMeta(db, key, fallback = null) {
  const row = await db.meta.get(key);
  return row ? row.value : fallback;
}
export async function setMeta(db, key, value) {
  await db.meta.put({ key, value });
}

export async function ensureCollection(db) {
  const ready = await getMeta(db, 'initialized');
  if (ready) return false;
  await db.transaction('rw', db.decks, db.notetypes, db.notes, db.cards, db.meta, async () => {
    for (const nt of STOCK_NOTETYPES) await db.notetypes.put(nt);
    await db.decks.put({ id: 1, name: '기본', conf: { ...DEFAULT_DECK_CONF }, created: Date.now(), description: '' });
    await seedSampleDeck(db);
    await setMeta(db, 'initialized', true);
    await setMeta(db, 'nextPos', 1000);
  });
  return true;
}

async function seedSampleDeck(db) {
  const did = 2;
  await db.decks.put({
    id: did,
    name: 'jjapki 둘러보기',
    conf: { ...DEFAULT_DECK_CONF, newPerDay: 10 },
    created: Date.now(),
    description: '처음 쓰는 분을 위한 짧은 연습 덱입니다. 다 보고 나면 지워도 됩니다.',
  });
  const samples = [
    ['basic', ['간격 반복(spaced repetition)이란?', '잊어버리기 직전에 다시 복습하도록 간격을 점점 넓혀 가는 학습법입니다.']],
    ['basic', ['정답을 본 뒤 누르는 네 개의 버튼은?', '<b>다시</b> · <b>어려움</b> · <b>알맞음</b> · <b>쉬움</b><br>키보드 1 · 2 · 3 · 4 로도 누를 수 있어요.']],
    ['basic', ['앱 색깔은 어디서 바꾸나요?', '<b>설정 → 테마</b>에서 강조색, 배경, 버튼 색까지 마음대로 고를 수 있어요.']],
    ['reverse', ['ephemeral', '잠깐 동안만 지속되는, 덧없는']],
    ['reverse', ['diligent', '부지런한, 성실한']],
    ['cloze', ['{{c1::에빙하우스}}는 {{c2::망각 곡선}}을 처음 실험으로 보여 준 심리학자입니다.', '1885년 「기억에 관하여」']],
  ];
  let pos = 1;
  for (const [nt, fields] of samples) {
    const ntObj = STOCK_NOTETYPES.find((n) => n.id === nt);
    const nid = newId();
    await db.notes.put({ id: nid, ntid: nt, fields, tags: ['예시'], mod: Date.now() });
    for (const ord of cardOrdsForNote(ntObj, fields)) {
      await db.cards.put(blankCard(newId(), nid, did, ord, pos++));
    }
  }
}

export function blankCard(id, nid, did, ord, pos) {
  return { id, nid, did, ord, type: CARD_NEW, due: pos, ivl: 0, ease: 0, left: 0, reps: 0, lapses: 0, suspended: 0, flag: 0, mod: Date.now() };
}

export async function nextPositions(db, count) {
  const start = (await getMeta(db, 'nextPos', 1000)) || 1000;
  await setMeta(db, 'nextPos', start + count);
  return start;
}

/** Adds a note and its cards. Returns number of cards created. */
export async function addNote(db, { notetype, did, fields, tags = [] }) {
  const ords = cardOrdsForNote(notetype, fields);
  if (!ords.length) return 0;
  const nid = newId();
  const pos = await nextPositions(db, 1);
  await db.transaction('rw', db.notes, db.cards, async () => {
    await db.notes.put({ id: nid, ntid: notetype.id, fields, tags, mod: Date.now() });
    for (const ord of ords) await db.cards.put(blankCard(newId(), nid, did, ord, pos));
  });
  return ords.length;
}

/** After editing a note, create any newly required cards (e.g. a new cloze number). */
export async function syncNoteCards(db, note, notetype, did) {
  const existing = await db.cards.where('nid').equals(note.id).toArray();
  const have = new Set(existing.map((c) => c.ord));
  const want = cardOrdsForNote(notetype, note.fields);
  const pos = await nextPositions(db, 1);
  let added = 0;
  for (const ord of want) {
    if (!have.has(ord)) {
      await db.cards.put(blankCard(newId(), note.id, did ?? existing[0]?.did ?? 1, ord, pos));
      added++;
    }
  }
  return added;
}

export async function deleteNotes(db, nids) {
  await db.transaction('rw', db.notes, db.cards, async () => {
    await db.cards.where('nid').anyOf(nids).delete();
    await db.notes.bulkDelete(nids);
  });
}

/** Decks plus all their descendants (Anki uses "Parent::Child" names). */
export function deckWithChildren(decks, did) {
  const root = decks.find((d) => d.id === did);
  if (!root) return [did];
  return decks.filter((d) => d.id === did || d.name.startsWith(root.name + '::')).map((d) => d.id);
}

export async function deleteDeck(db, did) {
  const decks = await db.decks.toArray();
  const ids = deckWithChildren(decks, did);
  await db.transaction('rw', db.decks, db.cards, db.notes, db.summaries, async () => {
    await db.summaries.where('did').anyOf(ids).delete();
    const cards = await db.cards.where('did').anyOf(ids).toArray();
    const nids = [...new Set(cards.map((c) => c.nid))];
    await db.cards.where('did').anyOf(ids).delete();
    // remove notes that no longer have any card
    for (const nid of nids) {
      if ((await db.cards.where('nid').equals(nid).count()) === 0) await db.notes.delete(nid);
    }
    await db.decks.bulkDelete(ids);
  });
}

export async function ensureDeckPath(db, name, conf) {
  const parts = name.split('::').map((s) => s.trim()).filter(Boolean);
  let path = '';
  let id = null;
  for (const part of parts) {
    path = path ? `${path}::${part}` : part;
    const found = await db.decks.where('name').equals(path).first();
    if (found) id = found.id;
    else {
      id = newId();
      await db.decks.put({ id, name: path, conf: { ...DEFAULT_DECK_CONF, ...(conf || {}) }, created: Date.now(), description: '' });
    }
  }
  return id;
}

// ---------- backup ----------
export async function exportBackup(db) {
  const [decks, notetypes, notes, cards, revlog, mediaRows, meta, summaries] = await Promise.all([
    db.decks.toArray(), db.notetypes.toArray(), db.notes.toArray(), db.cards.toArray(), db.revlog.toArray(), db.media.toArray(), db.meta.toArray(), db.summaries.toArray(),
  ]);
  const media = [];
  for (const m of mediaRows) {
    const buf = new Uint8Array(await m.blob.arrayBuffer());
    let bin = '';
    for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000));
    media.push({ name: m.name, type: m.blob.type, data: btoa(bin) });
  }
  return { app: 'jjapki', version: 1, exported: Date.now(), decks, notetypes, notes, cards, revlog, media, meta, summaries };
}

export async function importBackup(db, data) {
  if (data?.app !== 'jjapki') throw new Error('jjapki 백업 파일이 아닙니다.');
  await db.transaction('rw', [db.decks, db.notetypes, db.notes, db.cards, db.revlog, db.media, db.meta, db.summaries], async () => {
    await Promise.all([db.decks.clear(), db.notetypes.clear(), db.notes.clear(), db.cards.clear(), db.revlog.clear(), db.media.clear(), db.meta.clear(), db.summaries.clear()]);
    await db.summaries.bulkPut(data.summaries || []);
    await db.decks.bulkPut(data.decks || []);
    await db.notetypes.bulkPut(data.notetypes || []);
    await db.notes.bulkPut(data.notes || []);
    await db.cards.bulkPut(data.cards || []);
    await db.revlog.bulkPut(data.revlog || []);
    await db.meta.bulkPut(data.meta || []);
    for (const m of data.media || []) {
      const bin = atob(m.data);
      const arr = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
      await db.media.put({ name: m.name, blob: new Blob([arr], { type: m.type }) });
    }
  });
}
