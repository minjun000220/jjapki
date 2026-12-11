import { CARD_NEW, CARD_LEARN, CARD_REVIEW, CARD_RELEARN, dayNumber, dayEndTs, normalizeConf } from './scheduler.js';
import { deckWithChildren } from './db.js';

export const LEARN_AHEAD_MS = 20 * 60 * 1000;

function shuffleSeeded(arr, seed) {
  let s = seed;
  const rnd = () => ((s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296);
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function aggregate(decks, map) {
  const out = new Map();
  for (const d of decks) {
    let n = 0;
    for (const k of decks) if (k.id === d.id || k.name.startsWith(d.name + '::')) n += map.get(k.id) || 0;
    out.set(d.id, n);
  }
  return out;
}

async function todayDone(db, today) {
  const logs = await db.revlog.where('day').equals(today).toArray();
  const newByDeck = new Map();
  const revByDeck = new Map();
  for (const l of logs) {
    if (l.wasNew) newByDeck.set(l.did, (newByDeck.get(l.did) || 0) + 1);
    else if (l.type === 1) revByDeck.set(l.did, (revByDeck.get(l.did) || 0) + 1);
  }
  return { newByDeck, revByDeck, logs };
}

/** Due counts for every deck (children included), honouring daily limits. */
export async function deckTreeCounts(db) {
  const now = Date.now();
  const today = dayNumber(now);
  const decks = await db.decks.toArray();
  const cards = await db.cards.filter((c) => !c.suspended).toArray();
  const done = await todayDone(db, today);
  const newByDeck = aggregate(decks, done.newByDeck);
  const revByDeck = aggregate(decks, done.revByDeck);
  const own = new Map(decks.map((d) => [d.id, { new: 0, learn: 0, review: 0, total: 0 }]));
  const endOfDay = dayEndTs(today);
  for (const c of cards) {
    const o = own.get(c.did);
    if (!o) continue;
    o.total++;
    if (c.type === CARD_NEW) o.new++;
    else if (c.type === CARD_LEARN || c.type === CARD_RELEARN) { if (c.due < endOfDay) o.learn++; }
    else if (c.type === CARD_REVIEW && c.due <= today) o.review++;
  }
  const result = new Map();
  // deepest first so that children are computed before parents
  const sorted = [...decks].sort((a, b) => b.name.split('::').length - a.name.split('::').length);
  for (const d of sorted) {
    const conf = normalizeConf(d.conf);
    const kids = decks.filter((k) => k.name.startsWith(d.name + '::') && k.name.split('::').length === d.name.split('::').length + 1);
    const o = own.get(d.id);
    let n = o.new, r = o.review, l = o.learn, t = o.total;
    for (const k of kids) {
      const kc = result.get(k.id);
      n += kc.new; r += kc.review; l += kc.learn; t += kc.total;
    }
    const newLeft = Math.max(0, conf.newPerDay - (newByDeck.get(d.id) || 0));
    const revLeft = Math.max(0, conf.revPerDay - (revByDeck.get(d.id) || 0));
    result.set(d.id, { new: Math.min(n, newLeft), review: Math.min(r, revLeft), learn: l, total: t });
  }
  return { decks, counts: result };
}

/** Build an in-memory study session for a deck (and its children). */
export async function buildSession(db, did) {
  const now = Date.now();
  const today = dayNumber(now);
  const decks = await db.decks.toArray();
  const all = !did;
  const ids = all ? decks.map((d) => d.id) : deckWithChildren(decks, did);
  const deck = all ? { id: 0, name: '모든 덱' } : decks.find((d) => d.id === did);
  const conf = all ? { ...normalizeConf(), newPerDay: 1e9, revPerDay: 1e9 } : normalizeConf(deck?.conf);
  const { newByDeck, revByDeck } = await todayDone(db, today);
  const cards = (await db.cards.where('did').anyOf(ids).toArray()).filter((c) => !c.suspended);
  const endOfDay = dayEndTs(today);

  const learn = cards.filter((c) => (c.type === CARD_LEARN || c.type === CARD_RELEARN) && c.due < endOfDay).sort((a, b) => a.due - b.due);
  let review = cards.filter((c) => c.type === CARD_REVIEW && c.due <= today).sort((a, b) => a.due - b.due || a.id - b.id);
  let fresh = cards.filter((c) => c.type === CARD_NEW).sort((a, b) => a.due - b.due || a.ord - b.ord || a.id - b.id);
  if (conf.newOrder === 'random') fresh = shuffleSeeded(fresh, today);

  // per-deck limits for each subdeck too
  const confOf = new Map(decks.map((d) => [d.id, normalizeConf(d.conf)]));
  const takeLimited = (list, usedMap, key) => {
    const used = new Map();
    const out = [];
    for (const c of list) {
      const lim = confOf.get(c.did)?.[key] ?? 0;
      const u = (usedMap.get(c.did) || 0) + (used.get(c.did) || 0);
      if (u < lim) { out.push(c); used.set(c.did, (used.get(c.did) || 0) + 1); }
    }
    return out;
  };
  // a deck's limit also caps its subdecks (Anki v3 behaviour)
  const parentCap = (list, usedMap, key) => {
    const byTop = new Map();
    const out = [];
    for (const c of list) {
      const name = decks.find((d) => d.id === c.did)?.name || '';
      const chain = decks.filter((d) => d.id !== c.did && name.startsWith(d.name + '::'));
      let ok = true;
      for (const p of chain) {
        const lim = confOf.get(p.id)?.[key] ?? 0;
        if ((usedMap.get(p.id) || 0) + (byTop.get(p.id) || 0) >= lim) { ok = false; break; }
      }
      if (!ok) continue;
      for (const p of chain) byTop.set(p.id, (byTop.get(p.id) || 0) + 1);
      out.push(c);
    }
    return out;
  };
  review = parentCap(takeLimited(review, revByDeck, 'revPerDay'), aggregate(decks, revByDeck), 'revPerDay');
  fresh = parentCap(takeLimited(fresh, newByDeck, 'newPerDay'), aggregate(decks, newByDeck), 'newPerDay');
  // review order: shuffle cards that fall on the same day, like Anki
  review = shuffleSeeded(review, today + (did || 0) % 997);

  return { did, deck, conf, confOf, learn, review, fresh, answered: 0, today };
}

/** Chooses the next card. Returns { card, from } or { waitUntil } or { done: true }. */
export function pickNext(session, now = Date.now()) {
  const { learn, review, fresh } = session;
  learn.sort((a, b) => a.due - b.due);
  if (learn[0] && learn[0].due <= now) return { card: learn[0], from: 'learn' };
  const total = review.length + fresh.length;
  if (total) {
    // spread new cards evenly through reviews
    const takeNew = fresh.length && (!review.length || (session.answered % Math.max(1, Math.round((review.length + fresh.length) / fresh.length))) === 0);
    if (takeNew) return { card: fresh[0], from: 'new' };
    return { card: review[0], from: 'review' };
  }
  if (learn[0] && learn[0].due <= now + LEARN_AHEAD_MS) return { card: learn[0], from: 'learn' };
  if (learn[0]) return { waitUntil: learn[0].due };
  return { done: true };
}

export function removeFromSession(session, cardId) {
  for (const k of ['learn', 'review', 'fresh']) {
    const i = session[k].findIndex((c) => c.id === cardId);
    if (i >= 0) session[k].splice(i, 1);
  }
}

export function requeue(session, card) {
  removeFromSession(session, card.id);
  if ((card.type === CARD_LEARN || card.type === CARD_RELEARN) && card.due < dayEndTs(session.today)) session.learn.push(card);
}

export function sessionCounts(session) {
  return { new: session.fresh.length, learn: session.learn.length, review: session.review.length };
}

/** Numbers for the home screen hero: studied today, streak, minutes. */
export async function todaySummary(db) {
  const today = dayNumber();
  const logs = await db.revlog.where('day').between(today - 400, today, true, true).toArray();
  const days = new Set(logs.map((l) => l.day));
  let streak = 0;
  for (let d = days.has(today) ? today : today - 1; days.has(d); d--) streak++;
  const todays = logs.filter((l) => l.day === today);
  const ms = todays.reduce((a, l) => a + (l.time || 0), 0);
  const correct = todays.filter((l) => l.ease > 1).length;
  return { studied: todays.length, streak, minutes: Math.round(ms / 60000), accuracy: todays.length ? Math.round((correct / todays.length) * 100) : null };
}
