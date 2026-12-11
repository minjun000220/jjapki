// jjapki scheduler — a JavaScript port of Anki's classic (SM-2 based) v3 scheduler
// state machine. See rslib/src/scheduler/states/* in https://github.com/ankitects/anki
// (AGPL-3.0-or-later). Constants and interval rules follow Anki's defaults.

export const CARD_NEW = 0;
export const CARD_LEARN = 1;
export const CARD_REVIEW = 2;
export const CARD_RELEARN = 3;

const DAY_SECS = 86400;
const MIN_EASE = 1.3;
const EASE_AGAIN = -0.2;
const EASE_HARD = -0.15;
const EASE_EASY = 0.15;

export const DEFAULT_DECK_CONF = {
  newPerDay: 20,
  revPerDay: 200,
  learnSteps: [1, 10], // minutes
  relearnSteps: [10], // minutes
  gradIvl: 1, // days
  easyIvl: 4, // days
  startEase: 2.5,
  easyBonus: 1.3,
  hardMult: 1.2,
  ivlMod: 1.0,
  lapseMult: 0.0,
  minIvl: 1,
  maxIvl: 36500,
  newOrder: 'added', // 'added' | 'random'
};

export function normalizeConf(conf) {
  return { ...DEFAULT_DECK_CONF, ...(conf || {}) };
}

/** Anki-style day number with a rollover hour (default 4am local time). */
export function dayNumber(ts = Date.now(), rolloverHour = 4) {
  const d = new Date(ts - rolloverHour * 3600 * 1000);
  return Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000);
}

/** Timestamp at which the given day number ends (next rollover). */
export function dayEndTs(day, rolloverHour = 4) {
  const utc = new Date((day + 1) * 86400000);
  const local = new Date(utc.getUTCFullYear(), utc.getUTCMonth(), utc.getUTCDate(), rolloverHour);
  return local.getTime();
}

// ---------- steps ----------
function stepSecs(stepsMinutes) {
  return (stepsMinutes || []).map((m) => Math.max(1, Math.round(m * 60)));
}

function roundInDays(secs) {
  return secs > DAY_SECS ? Math.round(secs / DAY_SECS) * DAY_SECS : secs;
}

function stepIndex(steps, remaining) {
  const total = steps.length;
  const rem = (remaining || 0) % 1000;
  return Math.max(0, total - rem);
}

function hardDelay(steps, remaining) {
  if (!steps.length) return null;
  const idx = stepIndex(steps, remaining);
  const current = steps[idx] ?? steps[0];
  if (idx !== 0) return current;
  if (steps[1] != null) return roundInDays(Math.floor((current + steps[1]) / 2));
  return roundInDays(Math.min(Math.floor((current * 3) / 2), current + DAY_SECS));
}

// ---------- fuzz (deterministic per card + reps, like Anki) ----------
const FUZZ_RANGES = [
  { start: 2.5, end: 7.0, factor: 0.15 },
  { start: 7.0, end: 20.0, factor: 0.1 },
  { start: 20.0, end: Infinity, factor: 0.05 },
];

function fuzzSeed(card) {
  let h = 2166136261 ^ (card.reps || 0);
  const s = String(card.id);
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return ((h >>> 0) % 10000) / 10000;
}

function fuzzBounds(interval, minimum, maximum) {
  if (interval < 2.5) return [Math.min(Math.max(Math.round(interval), minimum), maximum), Math.min(Math.max(Math.round(interval), minimum), maximum)];
  let delta = 1;
  for (const r of FUZZ_RANGES) delta += r.factor * Math.max(0, Math.min(interval, r.end) - r.start);
  let lower = Math.round(interval - delta);
  let upper = Math.round(interval + delta);
  lower = Math.min(Math.max(lower, minimum), maximum);
  upper = Math.min(Math.max(upper, lower), maximum);
  return [lower, upper];
}

function withFuzz(card, interval, minimum, maximum, fuzz = true) {
  if (!fuzz) return Math.min(Math.max(Math.round(interval), minimum), maximum);
  const [lo, hi] = fuzzBounds(interval, minimum, maximum);
  return Math.floor(lo + fuzzSeed(card) * (hi - lo + 1));
}

function constrainPassing(card, conf, interval, minimum, fuzz) {
  const ivl = interval * conf.ivlMod;
  const min = Math.max(minimum, conf.minIvl, 1);
  return withFuzz(card, ivl, min, conf.maxIvl, fuzz);
}

// ---------- next states ----------
/**
 * Returns the four possible outcomes for a card.
 * Each outcome: { type, ivl, ease, left, lapses, delaySecs?, days? }
 * delaySecs set for (re)learning outcomes, days set for review outcomes.
 */
export function nextStates(card, confIn, now = Date.now(), opts = {}) {
  const conf = normalizeConf(confIn);
  const fuzz = opts.fuzz !== false;
  const today = dayNumber(now, opts.rolloverHour);
  const learn = stepSecs(conf.learnSteps);
  const relearn = stepSecs(conf.relearnSteps);
  const out = {};

  if (card.type === CARD_NEW || card.type === CARD_LEARN) {
    const remaining = card.type === CARD_NEW ? learn.length : card.left;
    const idx = stepIndex(learn, remaining);
    const graduate = (days) => ({ type: CARD_REVIEW, ivl: days, ease: conf.startEase, left: 0, lapses: card.lapses || 0, days });
    const grad = Math.max(1, conf.gradIvl);
    const easy = Math.max(grad + 1, conf.easyIvl);
    // again
    out[1] = learn.length
      ? { type: CARD_LEARN, ivl: 0, ease: card.ease || conf.startEase, left: learn.length, lapses: card.lapses || 0, delaySecs: learn[0] }
      : graduate(withFuzz(card, grad, 1, conf.maxIvl, fuzz));
    // hard
    const hd = hardDelay(learn, remaining);
    out[2] = hd != null
      ? { type: CARD_LEARN, ivl: 0, ease: card.ease || conf.startEase, left: remaining, lapses: card.lapses || 0, delaySecs: hd }
      : graduate(withFuzz(card, grad, 1, conf.maxIvl, fuzz));
    // good
    out[3] = learn[idx + 1] != null
      ? { type: CARD_LEARN, ivl: 0, ease: card.ease || conf.startEase, left: learn.length - (idx + 1), lapses: card.lapses || 0, delaySecs: learn[idx + 1] }
      : graduate(withFuzz(card, grad, 1, conf.maxIvl, fuzz));
    // easy
    out[4] = graduate(withFuzz(card, easy, 1, conf.maxIvl, fuzz));
    return out;
  }

  if (card.type === CARD_RELEARN) {
    const remaining = card.left;
    const idx = stepIndex(relearn, remaining);
    const ivl = Math.max(1, card.ivl || 1);
    const toReview = (days) => ({ type: CARD_REVIEW, ivl: days, ease: card.ease, left: 0, lapses: card.lapses, days });
    out[1] = relearn.length
      ? { type: CARD_RELEARN, ivl, ease: card.ease, left: relearn.length, lapses: card.lapses, delaySecs: relearn[0] }
      : toReview(ivl);
    const hd = hardDelay(relearn, remaining);
    out[2] = hd != null
      ? { type: CARD_RELEARN, ivl, ease: card.ease, left: remaining, lapses: card.lapses, delaySecs: hd }
      : toReview(ivl);
    out[3] = relearn[idx + 1] != null
      ? { type: CARD_RELEARN, ivl, ease: card.ease, left: relearn.length - (idx + 1), lapses: card.lapses, delaySecs: relearn[idx + 1] }
      : toReview(ivl);
    out[4] = toReview(Math.min(ivl + 1, conf.maxIvl));
    return out;
  }

  // review
  const ivl = Math.max(1, card.ivl || 1);
  const ease = card.ease || conf.startEase;
  const daysLate = Math.max(0, today - card.due);
  const lapses = (card.lapses || 0) + 1;
  const failIvl = Math.min(Math.max(Math.round(ivl * conf.lapseMult), conf.minIvl, 1), conf.maxIvl);
  const failEase = Math.max(MIN_EASE, ease + EASE_AGAIN);
  out[1] = relearn.length
    ? { type: CARD_RELEARN, ivl: failIvl, ease: failEase, left: relearn.length, lapses, delaySecs: relearn[0] }
    : { type: CARD_REVIEW, ivl: failIvl, ease: failEase, left: 0, lapses, days: failIvl };

  const hardMin = conf.hardMult <= 1 ? 0 : ivl + 1;
  const hard = constrainPassing(card, conf, ivl * conf.hardMult, hardMin, fuzz);
  const goodMin = conf.hardMult <= 1 ? ivl + 1 : hard + 1;
  const good = constrainPassing(card, conf, (ivl + daysLate / 2) * ease, goodMin, fuzz);
  const easy = constrainPassing(card, conf, (ivl + daysLate) * ease * conf.easyBonus, good + 1, fuzz);
  out[2] = { type: CARD_REVIEW, ivl: hard, ease: Math.max(MIN_EASE, ease + EASE_HARD), left: 0, lapses: card.lapses || 0, days: hard };
  out[3] = { type: CARD_REVIEW, ivl: good, ease, left: 0, lapses: card.lapses || 0, days: good };
  out[4] = { type: CARD_REVIEW, ivl: easy, ease: ease + EASE_EASY, left: 0, lapses: card.lapses || 0, days: easy };
  return out;
}

/** Applies a rating (1=again, 2=hard, 3=good, 4=easy). Returns { card, log }. */
export function answerCard(card, rating, conf, now = Date.now(), timeTakenMs = 0, opts = {}) {
  const states = nextStates(card, conf, now, opts);
  const s = states[rating];
  const today = dayNumber(now, opts.rolloverHour);
  const next = {
    ...card,
    type: s.type,
    ivl: s.ivl,
    ease: s.ease,
    left: s.left,
    lapses: s.lapses,
    reps: (card.reps || 0) + 1,
    mod: now,
  };
  if (s.delaySecs != null) {
    next.due = now + s.delaySecs * 1000;
  } else {
    next.due = today + s.days;
  }
  const kind = card.type === CARD_REVIEW ? 1 : card.type === CARD_RELEARN ? 2 : 0;
  const log = {
    id: now,
    cid: card.id,
    did: card.did,
    ease: rating,
    ivl: s.delaySecs != null ? -s.delaySecs : s.days,
    lastIvl: card.type === CARD_REVIEW ? card.ivl : 0,
    factor: Math.round(s.ease * 1000),
    time: Math.min(timeTakenMs, 60000),
    type: kind,
    wasNew: card.type === CARD_NEW ? 1 : 0,
    day: today,
  };
  return { card: next, log };
}

/** Human readable interval like Anki's answer buttons. */
export function formatInterval(state) {
  if (!state) return '';
  if (state.delaySecs != null) {
    const s = state.delaySecs;
    if (s < 60) return `${s}초`;
    if (s < 3600) return `${Math.round(s / 60)}분`;
    if (s < DAY_SECS) return `${+(s / 3600).toFixed(1)}시간`;
    return formatDays(s / DAY_SECS);
  }
  return formatDays(state.days);
}

export function formatDays(d) {
  if (d < 1) return '1일 미만';
  if (d < 30) return `${Math.round(d)}일`;
  if (d < 365) return `${+(d / 30).toFixed(1)}개월`;
  return `${+(d / 365).toFixed(1)}년`;
}
