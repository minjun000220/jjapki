import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useParams, Link } from 'react-router-dom';
import Icon from '../../components/Icon.jsx';
import CardView from '../../components/CardView.jsx';
import { useCollection } from '../../lib/store.jsx';
import { buildSession, pickNext, requeue, sessionCounts, removeFromSession } from '../../lib/study.js';
import { answerCard, nextStates, formatInterval, CARD_NEW } from '../../lib/scheduler.js';
import { renderCard } from '../../lib/template.js';

const RATINGS = [
  { ease: 1, key: 'again', label: '다시' },
  { ease: 2, key: 'hard', label: '어려움' },
  { ease: 3, key: 'good', label: '알맞음' },
  { ease: 4, key: 'easy', label: '쉬움' },
];

export default function Study() {
  const { did: didParam } = useParams();
  const did = Number(didParam) || 0;
  const { db, ready, bump, notify } = useCollection();
  const nav = useNavigate();
  const session = useRef(null);
  const [current, setCurrent] = useState(null); // { card, note, nt, q, a, css, states }
  const [revealed, setRevealed] = useState(false);
  const [status, setStatus] = useState('loading'); // loading | card | wait | done
  const [waitUntil, setWaitUntil] = useState(0);
  const [counts, setCounts] = useState({ new: 0, learn: 0, review: 0 });
  const [total, setTotal] = useState(0);
  const [undoStack, setUndoStack] = useState([]);
  const [deckName, setDeckName] = useState('');
  const shownAt = useRef(Date.now());
  const busy = useRef(false);

  const showNext = useCallback(async () => {
    const s = session.current;
    const pick = pickNext(s);
    setCounts(sessionCounts(s));
    setRevealed(false);
    if (pick.done) { setStatus('done'); setCurrent(null); return; }
    if (pick.waitUntil) { setStatus('wait'); setWaitUntil(pick.waitUntil); setCurrent(null); return; }
    const card = pick.card;
    const note = await db.notes.get(card.nid);
    if (!note) { removeFromSession(s, card.id); return showNext(); }
    const nt = (await db.notetypes.get(note.ntid)) || (await db.notetypes.get('basic'));
    const deck = await db.decks.get(card.did);
    const { q, a, css } = renderCard(note, nt, card, { deck: deck?.name });
    const conf = s.confOf.get(card.did) || s.conf;
    setCurrent({ card, note, nt, q, a, css, conf, states: nextStates(card, conf), deckName: deck?.name });
    setStatus('card');
    shownAt.current = Date.now();
  }, [db]);

  useEffect(() => {
    if (!ready) return;
    (async () => {
      const s = await buildSession(db, did);
      session.current = s;
      setDeckName(s.deck?.name || '');
      setTotal(s.learn.length + s.review.length + s.fresh.length);
      await showNext();
    })();
  }, [db, did, ready, showNext]);

  // waiting for a learning card: poll every second
  useEffect(() => {
    if (status !== 'wait') return;
    const t = setInterval(() => {
      if (Date.now() + 20 * 60 * 1000 >= waitUntil) { clearInterval(t); showNext(); }
      else setWaitUntil((w) => w);
    }, 1000);
    return () => clearInterval(t);
  }, [status, waitUntil, showNext]);

  const answer = useCallback(async (ease) => {
    if (!current || busy.current) return;
    busy.current = true;
    try {
      const s = session.current;
      const before = current.card;
      const { card, log } = answerCard(before, ease, current.conf, Date.now(), Date.now() - shownAt.current);
      await db.transaction('rw', db.cards, db.revlog, async () => {
        await db.cards.put(card);
        await db.revlog.put(log);
      });
      setUndoStack((u) => [...u.slice(-19), { before, logId: log.id, from: before.type === CARD_NEW ? 'fresh' : null }]);
      s.answered++;
      requeue(s, card);
      if (navigator.vibrate) navigator.vibrate(8);
      await showNext();
    } finally {
      busy.current = false;
    }
  }, [current, db, showNext]);

  const undo = useCallback(async () => {
    const last = undoStack[undoStack.length - 1];
    if (!last) return;
    const s = session.current;
    await db.transaction('rw', db.cards, db.revlog, async () => {
      await db.cards.put(last.before);
      await db.revlog.delete(last.logId);
    });
    removeFromSession(s, last.before.id);
    const c = last.before;
    if (c.type === CARD_NEW) s.fresh.unshift(c);
    else if (c.type === 2) s.review.unshift(c);
    else s.learn.unshift({ ...c, due: 0 });
    s.answered = Math.max(0, s.answered - 1);
    setUndoStack((u) => u.slice(0, -1));
    // show the restored card right away
    const pickCard = c;
    const note = await db.notes.get(pickCard.nid);
    const nt = (await db.notetypes.get(note.ntid)) || (await db.notetypes.get('basic'));
    const { q, a, css } = renderCard(note, nt, pickCard);
    const conf = s.confOf.get(pickCard.did) || s.conf;
    setCurrent({ card: pickCard, note, nt, q, a, css, conf, states: nextStates(pickCard, conf) });
    setCounts(sessionCounts(s));
    setRevealed(false);
    setStatus('card');
    notify('되돌렸어요');
  }, [undoStack, db, notify]);

  const suspend = async () => {
    if (!current) return;
    await db.cards.put({ ...current.card, suspended: 1 });
    removeFromSession(session.current, current.card.id);
    notify('이 카드는 이제 나오지 않아요 (단어장에서 다시 켤 수 있어요)');
    showNext();
  };

  useEffect(() => {
    const onKey = (e) => {
      if (e.target.closest?.('input, textarea, select')) return;
      if (status !== 'card') return;
      if (!revealed && (e.key === ' ' || e.key === 'Enter')) { e.preventDefault(); setRevealed(true); return; }
      if (revealed) {
        if (['1', '2', '3', '4'].includes(e.key)) { e.preventDefault(); answer(Number(e.key)); }
        if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); answer(3); }
      }
      if ((e.key === 'z' && (e.metaKey || e.ctrlKey)) || e.key === 'u') { e.preventDefault(); undo(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [status, revealed, answer, undo]);

  const leave = () => { bump(); nav('/app'); };
  const remaining = counts.new + counts.learn + counts.review;
  const progress = total ? Math.min(100, Math.round(((session.current?.answered || 0) / Math.max(total, (session.current?.answered || 0) + remaining)) * 100)) : 0;

  return (
    <div className="study">
      <header className="study-top">
        <button className="icon-btn" onClick={leave} aria-label="그만하기"><Icon name="x" /></button>
        <div className="study-progress">
          <div className="study-deck">{deckName.split('::').join(' › ')}</div>
          <div className="bar"><span style={{ width: `${progress}%` }} /></div>
        </div>
        <button className="icon-btn" onClick={undo} disabled={!undoStack.length} aria-label="되돌리기" title="되돌리기 (U)"><Icon name="undo" /></button>
      </header>

      <div className="study-counts">
        <span className="count count-new">새 {counts.new}</span>
        <span className="count count-learn">학습 {counts.learn}</span>
        <span className="count count-review">복습 {counts.review}</span>
      </div>

      {status === 'loading' && <div className="loading"><span className="spinner" /></div>}

      {status === 'card' && current && (
        <>
          <div className={`study-card ${revealed ? 'is-revealed' : ''}`} onClick={() => !revealed && setRevealed(true)}>
            <CardView key={`${current.card.id}-${revealed}`} html={revealed ? current.a : current.q} css={current.css} className="study-card-content" />
            {!revealed && <p className="tap-hint">탭해서 정답 보기</p>}
            <button className="study-card-menu" onClick={(e) => { e.stopPropagation(); suspend(); }} title="이 카드 그만 보기"><Icon name="pause" size={16} /> 그만 보기</button>
          </div>
          <div className="answer-area">
            {!revealed ? (
              <button className="btn btn-primary btn-xl reveal" onClick={() => setRevealed(true)}>
                정답 보기 <kbd>Space</kbd>
              </button>
            ) : (
              <div className="ratings">
                {RATINGS.map((r) => (
                  <button key={r.ease} className={`rate rate-${r.key}`} onClick={() => answer(r.ease)}>
                    <span className="rate-ivl">{formatInterval(current.states[r.ease])}</span>
                    <span className="rate-label">{r.label}</span>
                    <kbd>{r.ease}</kbd>
                  </button>
                ))}
              </div>
            )}
          </div>
        </>
      )}

      {status === 'wait' && (
        <div className="study-end">
          <div className="end-emoji">⏳</div>
          <h2>잠깐 쉬어 가요</h2>
          <p>방금 배운 카드를 {new Date(waitUntil).toLocaleTimeString('ko-KR', { hour: 'numeric', minute: '2-digit' })}에 다시 보여 드릴게요.</p>
          <div className="end-actions">
            <button className="btn btn-primary" onClick={() => { session.current.learn.forEach((c) => (c.due = Math.min(c.due, Date.now()))); showNext(); }}>지금 바로 계속</button>
            <button className="btn btn-ghost" onClick={leave}>홈으로</button>
          </div>
        </div>
      )}

      {status === 'done' && (
        <div className="study-end">
          <div className="end-emoji">🎉</div>
          <h2>{session.current?.answered ? '오늘 몫을 다 끝냈어요!' : '지금은 공부할 카드가 없어요'}</h2>
          <p>{session.current?.answered ? `카드 ${session.current.answered}장을 봤어요. 내일 딱 맞춰 다시 알려 드릴게요.` : '새 단어를 추가하거나 다른 덱을 골라 보세요.'}</p>
          <div className="end-actions">
            <button className="btn btn-primary" onClick={leave}>홈으로</button>
            <Link className="btn btn-ghost" to="/app/add">단어 추가</Link>
          </div>
        </div>
      )}
    </div>
  );
}
