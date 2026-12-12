// Import Anki .apkg / .colpkg packages (legacy collection.anki2/anki21 and
// the newer zstd-compressed collection.anki21b format) entirely in the browser.
import JSZip from 'jszip';
import initSqlJs from 'sql.js';
import wasmUrl from 'sql.js/dist/sql-wasm.wasm?url';
import { decompress as zstd } from 'fzstd';
import { DEFAULT_DECK_CONF, CARD_NEW, CARD_LEARN, CARD_REVIEW, CARD_RELEARN, dayNumber } from './scheduler.js';
import { newId, nextPositions } from './db.js';

let sqlPromise;
// Load the wasm bytes ourselves: iOS WebViews may serve .wasm with a MIME type
// that WebAssembly.instantiateStreaming rejects.
const getSql = () => (sqlPromise ||= fetch(wasmUrl)
  .then((r) => { if (!r.ok) throw new Error('wasm'); return r.arrayBuffer(); })
  .then((wasmBinary) => initSqlJs({ wasmBinary }))
  .catch((e) => { sqlPromise = null; throw e; }));

const isZstd = (u8) => u8.length > 4 && u8[0] === 0x28 && u8[1] === 0xb5 && u8[2] === 0x2f && u8[3] === 0xfd;
const maybeZstd = (u8) => (isZstd(u8) ? zstd(u8) : u8);

// ---- minimal protobuf reader (only what we need) ----
function readVarint(buf, pos) {
  let result = 0, shift = 0, b;
  do {
    b = buf[pos++];
    result += (b & 0x7f) * 2 ** shift;
    shift += 7;
  } while (b & 0x80);
  return [result, pos];
}
function parseProto(buf) {
  const out = {};
  let pos = 0;
  while (pos < buf.length) {
    let key;
    [key, pos] = readVarint(buf, pos);
    const field = Math.floor(key / 8), wire = key & 7;
    let val;
    if (wire === 0) [val, pos] = readVarint(buf, pos);
    else if (wire === 2) {
      let len;
      [len, pos] = readVarint(buf, pos);
      val = buf.subarray(pos, pos + len);
      pos += len;
    } else if (wire === 1) { val = buf.subarray(pos, pos + 8); pos += 8; }
    else if (wire === 5) { val = buf.subarray(pos, pos + 4); pos += 4; }
    else break;
    (out[field] ||= []).push(val);
  }
  return out;
}
const td = new TextDecoder();
const pStr = (p, f) => (p[f]?.[0] ? td.decode(p[f][0]) : '');
const pInt = (p, f) => (p[f]?.[0] ?? 0);

const MIME = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml', mp3: 'audio/mpeg', ogg: 'audio/ogg', wav: 'audio/wav', m4a: 'audio/mp4', mp4: 'video/mp4', webm: 'video/webm' };
const mimeOf = (name) => MIME[name.split('.').pop().toLowerCase()] || 'application/octet-stream';

function rows(db, sql) {
  const res = db.exec(sql);
  if (!res.length) return [];
  const { columns, values } = res[0];
  return values.map((v) => Object.fromEntries(columns.map((c, i) => [c, v[i]])));
}
function hasTable(db, name) {
  return rows(db, `select name from sqlite_master where type='table' and name='${name}'`).length > 0;
}

export async function importApkg(colDb, file, onProgress = () => {}) {
  onProgress('파일 여는 중…');
  const zip = await JSZip.loadAsync(file);
  const colName = ['collection.anki21b', 'collection.anki21', 'collection.anki2'].find((n) => zip.file(n));
  if (!colName) throw new Error('Anki 덱 파일(.apkg)이 아닌 것 같아요.');
  const raw = maybeZstd(new Uint8Array(await zip.file(colName).async('uint8array')));
  const SQL = await getSql();
  const src = new SQL.Database(raw);

  onProgress('노트 유형과 덱 읽는 중…');
  // ---- notetypes ----
  const notetypes = new Map(); // anki mid -> our notetype
  const decks = new Map(); // anki did -> name
  let colCrt = 0;
  const colRow = rows(src, 'select * from col')[0] || {};
  colCrt = colRow.crt || 0;

  if (hasTable(src, 'notetypes')) {
    for (const r of rows(src, 'select id, name, config from notetypes')) {
      const cfg = parseProto(r.config || new Uint8Array());
      notetypes.set(String(r.id), { name: r.name, kind: pInt(cfg, 1) === 1 ? 'cloze' : 'normal', css: pStr(cfg, 3), fields: [], templates: [] });
    }
    for (const r of rows(src, 'select ntid, ord, name from fields order by ntid, ord')) notetypes.get(String(r.ntid))?.fields.push(r.name);
    for (const r of rows(src, 'select ntid, ord, name, config from templates order by ntid, ord')) {
      const cfg = parseProto(r.config || new Uint8Array());
      notetypes.get(String(r.ntid))?.templates.push({ name: r.name, qfmt: pStr(cfg, 1), afmt: pStr(cfg, 2) });
    }
    for (const r of rows(src, 'select id, name from decks')) decks.set(String(r.id), String(r.name).replace(/\x1f/g, '::'));
  }
  if (!notetypes.size && colRow.models) {
    const models = JSON.parse(colRow.models);
    for (const [mid, m] of Object.entries(models)) {
      notetypes.set(String(mid), {
        name: m.name,
        kind: m.type === 1 ? 'cloze' : 'normal',
        css: m.css || '',
        fields: (m.flds || []).sort((a, b) => a.ord - b.ord).map((f) => f.name),
        templates: (m.tmpls || []).sort((a, b) => a.ord - b.ord).map((t) => ({ name: t.name, qfmt: t.qfmt, afmt: t.afmt })),
      });
    }
  }
  if (!decks.size && colRow.decks) {
    for (const [id, d] of Object.entries(JSON.parse(colRow.decks))) decks.set(String(id), d.name);
  }

  // ---- write notetypes (re-use an identical one if it already exists) ----
  const existingNts = await colDb.notetypes.toArray();
  const ntIdMap = new Map();
  for (const [mid, nt] of notetypes) {
    const same = existingNts.find((e) => e.name === nt.name && JSON.stringify(e.fields) === JSON.stringify(nt.fields) && JSON.stringify(e.templates) === JSON.stringify(nt.templates));
    if (same) ntIdMap.set(mid, same.id);
    else {
      const id = `nt${newId()}`;
      await colDb.notetypes.put({ id, ...nt, importedFrom: mid });
      ntIdMap.set(mid, id);
    }
  }

  // ---- decks ----
  const deckIdMap = new Map();
  const ourDecks = await colDb.decks.toArray();
  const ensureDeck = async (name) => {
    const parts = name.split('::');
    let path = '', id = null;
    for (const p of parts) {
      path = path ? `${path}::${p}` : p;
      const found = ourDecks.find((d) => d.name === path);
      if (found) id = found.id;
      else {
        id = newId();
        const d = { id, name: path, conf: { ...DEFAULT_DECK_CONF }, created: Date.now(), description: '' };
        ourDecks.push(d);
        await colDb.decks.put(d);
      }
    }
    return id;
  };

  onProgress('노트 가져오는 중…');
  const notes = rows(src, 'select id, mid, flds, tags from notes');
  const cards = rows(src, 'select id, nid, did, ord, type, queue, due, ivl, factor, reps, lapses, left from cards');
  const today = dayNumber();
  const ankiToday = colCrt ? Math.floor((Date.now() / 1000 - colCrt) / 86400) : null;
  const noteIdMap = new Map();
  const pos0 = await nextPositions(colDb, notes.length + 1);
  const notesOut = [];
  notes.forEach((n, i) => {
    const nid = newId();
    noteIdMap.set(String(n.id), { nid, pos: pos0 + i });
    notesOut.push({ id: nid, ntid: ntIdMap.get(String(n.mid)) || 'basic', fields: String(n.flds).split('\x1f'), tags: String(n.tags || '').trim().split(/\s+/).filter(Boolean), mod: Date.now() });
  });
  const cardsOut = [];
  for (const c of cards) {
    const nn = noteIdMap.get(String(c.nid));
    if (!nn) continue;
    let did = deckIdMap.get(String(c.did));
    if (!did) {
      did = await ensureDeck(decks.get(String(c.did)) || '가져온 덱');
      deckIdMap.set(String(c.did), did);
    }
    let type = CARD_NEW, due = nn.pos, ivl = 0;
    const ease = c.factor ? c.factor / 1000 : 0;
    if (c.type === 2 && ankiToday != null) {
      type = CARD_REVIEW;
      ivl = Math.max(1, c.ivl);
      due = today + (c.due - ankiToday);
    } else if (c.type === 1 || c.type === 3) {
      type = c.type === 1 ? CARD_LEARN : CARD_RELEARN;
      ivl = Math.max(0, c.ivl);
      due = Date.now();
    }
    cardsOut.push({ id: newId(), nid: nn.nid, did, ord: c.ord, type, due, ivl, ease, left: (c.left || 0) % 1000, reps: c.reps || 0, lapses: c.lapses || 0, suspended: c.queue === -1 ? 1 : 0, flag: 0, mod: Date.now() });
  }
  await colDb.transaction('rw', colDb.notes, colDb.cards, async () => {
    await colDb.notes.bulkPut(notesOut);
    await colDb.cards.bulkPut(cardsOut);
  });

  // ---- media ----
  let mediaCount = 0;
  const mediaFile = zip.file('media');
  if (mediaFile) {
    onProgress('이미지·소리 가져오는 중…');
    const mraw = maybeZstd(new Uint8Array(await mediaFile.async('uint8array')));
    let entries = [];
    const asText = td.decode(mraw).trim();
    if (asText.startsWith('{')) {
      entries = Object.entries(JSON.parse(asText)).map(([idx, name]) => [idx, name]);
    } else {
      const list = parseProto(mraw)[1] || [];
      entries = list.map((e, i) => {
        const p = parseProto(e);
        return [String(p[255]?.[0] ?? i), pStr(p, 1)];
      });
    }
    for (const [idx, name] of entries) {
      const f = zip.file(idx);
      if (!f || !name) continue;
      const data = maybeZstd(new Uint8Array(await f.async('uint8array')));
      await colDb.media.put({ name, blob: new Blob([data], { type: mimeOf(name) }) });
      mediaCount++;
    }
  }
  src.close();
  return { notes: notesOut.length, cards: cardsOut.length, decks: deckIdMap.size, media: mediaCount };
}
