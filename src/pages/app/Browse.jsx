import { useEffect, useMemo, useState } from 'react';
import Icon from '../../components/Icon.jsx';
import { confirmAsk } from '../../components/Dialog.jsx';
import Modal from '../../components/Modal.jsx';
import CardView from '../../components/CardView.jsx';
import { useCollection, useLoad } from '../../lib/store.jsx';
import { stripHtml, renderCard } from '../../lib/template.js';
import { deckWithChildren, deleteNotes, syncNoteCards } from '../../lib/db.js';
import { CARD_NEW, CARD_REVIEW, dayNumber, formatDays } from '../../lib/scheduler.js';

const STATES = [
  { id: 'all', label: '전체' },
  { id: 'new', label: '새 카드' },
  { id: 'learn', label: '학습 중' },
  { id: 'review', label: '복습' },
  { id: 'mature', label: '외운 단어' },
  { id: 'suspended', label: '그만 보기' },
];

function stateOf(c) {
  if (c.suspended) return 'suspended';
  if (c.type === CARD_NEW) return 'new';
  if (c.type === CARD_REVIEW) return c.ivl >= 21 ? 'mature' : 'review';
  return 'learn';
}
const STATE_LABEL = { new: '새 카드', learn: '학습 중', review: '복습', mature: '외움', suspended: '그만 보기' };

export default function Browse() {
  const { data } = useLoad(async (db) => {
    const [decks, notes, cards, notetypes] = await Promise.all([db.decks.toArray(), db.notes.toArray(), db.cards.toArray(), db.notetypes.toArray()]);
    return { decks, notes: new Map(notes.map((n) => [n.id, n])), cards, notetypes: new Map(notetypes.map((n) => [n.id, n])) };
  });
  const [q, setQ] = useState('');
  const [state, setState] = useState('all');
  const [deck, setDeck] = useState(0);
  const [limit, setLimit] = useState(100);
  const [editing, setEditing] = useState(null);
  useEffect(() => setLimit(100), [q, state, deck]);

  const rows = useMemo(() => {
    if (!data) return [];
    const ids = deck ? new Set(deckWithChildren(data.decks, deck)) : null;
    const needle = q.trim().toLowerCase();
    const deckName = new Map(data.decks.map((d) => [d.id, d.name]));
    const out = [];
    for (const c of data.cards) {
      if (ids && !ids.has(c.did)) continue;
      const st = stateOf(c);
      if (state !== 'all' && st !== state && !(state === 'review' && st === 'mature')) continue;
      const n = data.notes.get(c.nid);
      if (!n) continue;
      const front = stripHtml(n.fields[0]);
      const back = stripHtml(n.fields[1] || '');
      if (needle && !(front.toLowerCase().includes(needle) || back.toLowerCase().includes(needle) || n.tags.some((t) => t.toLowerCase().includes(needle)))) continue;
      out.push({ c, n, front, back, st, deck: deckName.get(c.did) || '' });
    }
    out.sort((a, b) => a.c.due - b.c.due || a.c.id - b.c.id);
    return out;
  }, [data, q, state, deck]);

  if (!data) return <div className="loading"><span className="spinner" /></div>;
  const today = dayNumber();
  const deckOptions = [...data.decks].sort((a, b) => a.name.localeCompare(b.name, 'ko'));

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <p className="eyebrow">단어장</p>
          <h1>카드 {data.cards.length.toLocaleString()}장</h1>
        </div>
      </header>
      <div className="browse-tools">
        <div className="search">
          <Icon name="search" size={18} />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="단어, 뜻, 태그로 찾기" />
          {q && <button className="icon-btn icon-btn-sm" onClick={() => setQ('')} aria-label="지우기"><Icon name="x" size={16} /></button>}
        </div>
        <select value={deck} onChange={(e) => setDeck(Number(e.target.value))} className="deck-filter">
          <option value={0}>모든 덱</option>
          {deckOptions.map((d) => <option key={d.id} value={d.id}>{'  '.repeat(d.name.split('::').length - 1)}{d.name.split('::').pop()}</option>)}
        </select>
      </div>
      <div className="chips">
        {STATES.map((s) => <button key={s.id} className={`chip ${state === s.id ? 'on' : ''}`} onClick={() => setState(s.id)}>{s.label}</button>)}
      </div>

      <div className="list">
        {rows.slice(0, limit).map(({ c, n, front, back, st, deck }) => (
          <button key={c.id} className="list-row" onClick={() => setEditing({ card: c, note: n })}>
            <div className="list-main">
              <strong>{front || '(빈 카드)'}</strong>
              <span>{back}</span>
            </div>
            <div className="list-meta">
              <span className={`badge badge-${st}`}>{STATE_LABEL[st]}</span>
              <span className="list-deck">{deck.split('::').pop()}</span>
              {c.type === CARD_REVIEW && !c.suspended && <span className="list-due">{c.due <= today ? '오늘' : `${formatDays(c.due - today)} 뒤`}</span>}
            </div>
          </button>
        ))}
        {!rows.length && <div className="empty"><Icon name="search" size={28} /><p>찾는 카드가 없어요</p></div>}
      </div>
      {rows.length > limit && <button className="btn btn-ghost btn-block" onClick={() => setLimit((l) => l + 200)}>더 보기 ({(rows.length - limit).toLocaleString()}장 남음)</button>}

      {editing && <EditCard {...editing} decks={deckOptions} notetype={data.notetypes.get(editing.note.ntid)} onClose={() => setEditing(null)} />}
    </div>
  );
}

function EditCard({ card, note, notetype, decks, onClose }) {
  const { db, bump, notify } = useCollection();
  const [fields, setFields] = useState(note.fields);
  const [tags, setTags] = useState(note.tags.join(' '));
  const [did, setDid] = useState(card.did);
  const [preview, setPreview] = useState(false);
  const nt = notetype || { fields: note.fields.map((_, i) => `필드 ${i + 1}`), templates: [{ qfmt: '{{필드 1}}', afmt: '{{필드 2}}' }] };

  const save = async () => {
    const updated = { ...note, fields, tags: tags.split(/\s+/).filter(Boolean), mod: Date.now() };
    await db.notes.put(updated);
    if (did !== card.did) await db.cards.where('nid').equals(note.id).modify({ did });
    if (notetype) await syncNoteCards(db, updated, notetype, did);
    bump(); notify('저장했어요'); onClose();
  };
  const toggleSuspend = async () => {
    await db.cards.put({ ...card, suspended: card.suspended ? 0 : 1 });
    bump(); notify(card.suspended ? '다시 공부 목록에 넣었어요' : '이 카드는 이제 나오지 않아요'); onClose();
  };
  const forget = async () => {
    if (!(await confirmAsk('이 카드의 학습 기록을 지우고 새 카드로 되돌릴까요?', { ok: '처음부터' }))) return;
    await db.cards.put({ ...card, type: CARD_NEW, ivl: 0, ease: 0, left: 0, reps: 0, lapses: 0, due: 0 });
    bump(); notify('새 카드로 되돌렸어요'); onClose();
  };
  const remove = async () => {
    if (!(await confirmAsk('이 노트와 카드를 지울까요?', { danger: true }))) return;
    await deleteNotes(db, [note.id]);
    bump(); notify('지웠어요'); onClose();
  };
  const rendered = notetype ? renderCard({ ...note, fields }, notetype, card) : null;

  return (
    <Modal title="카드 편집" onClose={onClose} wide footer={<>
      <button className="btn btn-ghost danger" onClick={remove}><Icon name="trash" size={16} /> 삭제</button>
      <button className="btn btn-ghost" onClick={toggleSuspend}>{card.suspended ? '다시 보기' : '그만 보기'}</button>
      <button className="btn btn-ghost" onClick={forget}>처음부터</button>
      <span className="spacer" />
      <button className="btn btn-primary" onClick={save}>저장</button>
    </>}>
      <div className="edit-grid">
        <div>
          {nt.fields.map((f, i) => (
            <label key={i} className="field">
              <span>{f}</span>
              <textarea rows={2} value={fields[i] || ''} onChange={(e) => setFields((fs) => { const n = [...fs]; n[i] = e.target.value; return n; })} />
            </label>
          ))}
          <div className="form-row">
            <label className="field"><span>덱</span>
              <select value={did} onChange={(e) => setDid(Number(e.target.value))}>
                {decks.map((d) => <option key={d.id} value={d.id}>{d.name.split('::').join(' › ')}</option>)}
              </select>
            </label>
            <label className="field"><span>태그</span><input value={tags} onChange={(e) => setTags(e.target.value)} /></label>
          </div>
          <p className="help">복습 {card.reps}회 · 틀린 횟수 {card.lapses}회{card.ivl ? ` · 간격 ${formatDays(card.ivl)}` : ''}{card.ease ? ` · 난이도 계수 ${Math.round(card.ease * 100)}%` : ''}</p>
        </div>
        {rendered && (
          <div className="edit-preview">
            <div className="segmented">
              <button className={!preview ? 'on' : ''} onClick={() => setPreview(false)}>앞면</button>
              <button className={preview ? 'on' : ''} onClick={() => setPreview(true)}>뒷면</button>
            </div>
            <div className="preview-card"><CardView html={preview ? rendered.a : rendered.q} css={rendered.css} /></div>
          </div>
        )}
      </div>
    </Modal>
  );
}
