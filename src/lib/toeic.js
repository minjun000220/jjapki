// 토익 필수 1500 단어 덱: 하·중·상 500개씩 + 직접 추가하는 "내 단어"
import { DEFAULT_DECK_CONF } from './scheduler.js';
import { STOCK_NOTETYPES } from './template.js';
import { ensureDeckPath, newId, blankCard, nextPositions, getMeta, setMeta } from './db.js';

export const TOEIC_ROOT = '토익 필수 1500';
export const TOEIC_LEVELS = [
  { key: '하', deck: `${TOEIC_ROOT}::하 · 기초`, load: () => import('../data/toeic-low.js') },
  { key: '중', deck: `${TOEIC_ROOT}::중 · 중급`, load: () => import('../data/toeic-mid.js') },
  { key: '상', deck: `${TOEIC_ROOT}::상 · 고급`, load: () => import('../data/toeic-high.js') },
];
export const MY_WORDS_DECK = `${TOEIC_ROOT}::내 단어`;

export function parseWordList(text) {
  return text.trim().split('\n').map((line) => {
    const [word, pos, meaning] = line.split('|');
    return { word: word.trim(), pos: (pos || '').trim(), meaning: (meaning || '').trim() };
  }).filter((w) => w.word);
}

export async function isToeicInstalled(db) {
  return !!(await getMeta(db, 'toeicInstalled'));
}

export async function installToeicDeck(db) {
  const nt = STOCK_NOTETYPES.find((n) => n.id === 'toeic');
  if (!(await db.notetypes.get('toeic'))) await db.notetypes.put(nt);
  const conf = { ...DEFAULT_DECK_CONF, newPerDay: 20 };
  await ensureDeckPath(db, TOEIC_ROOT, conf);
  const lists = await Promise.all(TOEIC_LEVELS.map((l) => l.load()));
  let pos = await nextPositions(db, 1600);
  let total = 0;
  for (let i = 0; i < TOEIC_LEVELS.length; i++) {
    const level = TOEIC_LEVELS[i];
    const did = await ensureDeckPath(db, level.deck, conf);
    const deck = await db.decks.get(did);
    await db.decks.put({ ...deck, description: `토익 빈출 단어 ${level.key} 단계 500개` });
    const words = parseWordList(lists[i].default);
    const notes = [], cards = [];
    for (const w of words) {
      const nid = newId();
      notes.push({ id: nid, ntid: 'toeic', fields: [w.word, w.meaning, w.pos, ''], tags: ['토익', `난이도_${level.key}`], mod: Date.now() });
      cards.push(blankCard(newId(), nid, did, 0, pos++));
    }
    await db.transaction('rw', db.notes, db.cards, async () => {
      await db.notes.bulkPut(notes);
      await db.cards.bulkPut(cards);
    });
    total += words.length;
  }
  const mine = await ensureDeckPath(db, MY_WORDS_DECK, conf);
  const md = await db.decks.get(mine);
  await db.decks.put({ ...md, description: '직접 추가하거나 사진으로 찍어 넣은 단어가 여기에 모여요.' });
  await setMeta(db, 'toeicInstalled', true);
  return total;
}
