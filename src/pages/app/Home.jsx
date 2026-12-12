import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import Icon from '../../components/Icon.jsx';
import { confirmAsk } from '../../components/Dialog.jsx';
import Modal from '../../components/Modal.jsx';
import DeckOptions from '../../components/DeckOptions.jsx';
import { useCollection, useLoad } from '../../lib/store.jsx';
import { deckTreeCounts, todaySummary } from '../../lib/study.js';
import { deleteDeck, ensureDeckPath } from '../../lib/db.js';

function greeting() {
  const h = new Date().getHours();
  if (h < 5) return '늦은 밤이에요';
  if (h < 11) return '좋은 아침이에요';
  if (h < 17) return '좋은 오후예요';
  return '좋은 저녁이에요';
}

export default function Home() {
  const { db, bump, profiles, profileId, notify } = useCollection();
  const nav = useNavigate();
  const me = profiles.find((p) => p.id === profileId);
  const { data } = useLoad(async (db) => {
    const [tree, sum] = await Promise.all([deckTreeCounts(db), todaySummary(db)]);
    return { ...tree, sum };
  });
  const [menu, setMenu] = useState(null);
  const [options, setOptions] = useState(null);
  const [creating, setCreating] = useState(false);
  const [renaming, setRenaming] = useState(null);
  const [name, setName] = useState('');

  if (!data) return <div className="loading"><span className="spinner" /></div>;
  const { decks, counts, sum } = data;
  const ORDER = ['하', '중', '상', '내'];
  const rank = (d) => { const i = ORDER.indexOf(d.name.split('::').pop().slice(0, 1)); return i < 0 ? 9 : i; };
  const tops = decks
    .filter((d) => !d.name.includes('::'))
    .filter((d) => !(d.id === 1 && counts.get(d.id).total === 0 && decks.length > 1))
    .sort((a, b) => (counts.get(b.id).total > 0) - (counts.get(a.id).total > 0) || (b.name.startsWith('토익') - a.name.startsWith('토익')) || a.name.localeCompare(b.name, 'ko'));
  const childrenOf = (d) => decks.filter((k) => k.name.startsWith(d.name + '::') && k.name.split('::').length === d.name.split('::').length + 1).sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name, 'ko'));
  const due = tops.reduce((acc, d) => { const c = counts.get(d.id); return acc + c.new + c.learn + c.review; }, 0);
  const goal = Math.max(due + sum.studied, 1);
  const pct = Math.min(100, Math.round((sum.studied / goal) * 100));

  const createDeck = async () => {
    if (!name.trim()) return;
    await ensureDeckPath(db, name.trim());
    setCreating(false); setName(''); bump(); notify('새 덱을 만들었어요');
  };
  const rename = async () => {
    const d = renaming;
    const nn = name.trim();
    if (!nn || nn === d.name) { setRenaming(null); return; }
    const all = await db.decks.toArray();
    for (const k of all) {
      if (k.id === d.id) await db.decks.put({ ...k, name: nn });
      else if (k.name.startsWith(d.name + '::')) await db.decks.put({ ...k, name: nn + k.name.slice(d.name.length) });
    }
    setRenaming(null); setName(''); bump();
  };
  const remove = async (d) => {
    if (!(await confirmAsk(`"${d.name.split('::').join(' › ')}" 덱과 안의 카드를 모두 지울까요? 되돌릴 수 없어요.`, { title: '덱 지우기', danger: true }))) return;
    await deleteDeck(db, d.id); bump(); notify('덱을 지웠어요');
  };

  const label = (d) => d.name.split('::').pop();

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <p className="eyebrow">{new Date().toLocaleDateString('ko-KR', { month: 'long', day: 'numeric', weekday: 'long' })}</p>
          <h1>{greeting()}, {me?.name}님</h1>
        </div>
      </header>

      <section className="hero-today">
        <div className="hero-today-main">
          <p className="hero-label">오늘 공부할 카드</p>
          <p className="hero-number">{due}<span>장</span></p>
          <p className="hero-sub">
            {due === 0 ? (sum.studied ? '오늘 몫은 끝! 내일 다시 만나요.' : '지금은 공부할 카드가 없어요. 단어를 추가해 보세요.') : `약 ${Math.max(1, Math.round(due * 0.12))}분이면 끝나요`}
          </p>
          <div className="hero-actions">
            <button className="btn btn-primary btn-lg" disabled={!due} onClick={() => nav('/app/study/0')}>
              <Icon name="play" size={18} /> 전부 공부하기
            </button>
            <Link to="/app/add" className="btn btn-ghost btn-lg"><Icon name="camera" size={18} /> 사진으로 단어 추가</Link>
          </div>
        </div>
        <div className="hero-today-side">
          <div className="ring" style={{ '--p': pct }}>
            <div><strong>{sum.studied}</strong><span>오늘 본 카드</span></div>
          </div>
          <div className="mini-stats">
            <div><Icon name="flame" size={16} /><strong>{sum.streak}일</strong><span>연속</span></div>
            <div><Icon name="check" size={16} /><strong>{sum.accuracy ?? '–'}{sum.accuracy != null && '%'}</strong><span>정답률</span></div>
            <div><Icon name="sparkle" size={16} /><strong>{sum.minutes}분</strong><span>공부 시간</span></div>
          </div>
        </div>
      </section>

      <div className="section-head">
        <h2>내 덱</h2>
        <button className="btn btn-soft btn-sm" onClick={() => { setCreating(true); setName(''); }}><Icon name="plus" size={16} /> 새 덱</button>
      </div>

      <div className="deck-grid">
        {tops.map((d) => {
          const c = counts.get(d.id);
          const kids = childrenOf(d);
          const dueN = c.new + c.learn + c.review;
          return (
            <article key={d.id} className="deck-card">
              <button className="deck-card-main" onClick={() => dueN ? nav(`/app/study/${d.id}`) : notify('이 덱은 오늘 공부할 카드가 없어요')}>
                <div className="deck-title-row">
                  <h3>{d.name}</h3>
                  {dueN > 0 && <span className="deck-go"><Icon name="arrowRight" size={18} /></span>}
                </div>
                {d.description && <p className="deck-desc">{d.description}</p>}
                <div className="counts">
                  <span className="count count-new" title="새 카드">새 {c.new}</span>
                  <span className="count count-learn" title="학습 중">학습 {c.learn}</span>
                  <span className="count count-review" title="복습">복습 {c.review}</span>
                  <span className="count-total">전체 {c.total.toLocaleString()}장</span>
                </div>
              </button>
              {kids.length > 0 && (
                <div className="subdecks">
                  {kids.map((k) => {
                    const kc = counts.get(k.id);
                    const kd = kc.new + kc.learn + kc.review;
                    return (
                      <div key={k.id} className="subdeck">
                        <button className="subdeck-main" onClick={() => kd ? nav(`/app/study/${k.id}`) : notify(kc.total ? '오늘 몫은 끝났어요' : '아직 카드가 없어요. 추가해 보세요!')}>
                          <span className={`level-dot level-${label(k).slice(0, 1)}`} />
                          <span className="subdeck-name">{label(k)}</span>
                          <span className="subdeck-count">{kd > 0 ? `${kd}장` : kc.total ? '완료' : '비어 있음'}</span>
                        </button>
                        <button className="icon-btn icon-btn-sm" onClick={() => setMenu(menu === k.id ? null : k.id)} aria-label="덱 메뉴"><Icon name="more" size={18} /></button>
                        {menu === k.id && <DeckMenu onClose={() => setMenu(null)} onOptions={() => setOptions(k)} onRename={() => { setRenaming(k); setName(k.name); }} onDelete={() => remove(k)} />}
                      </div>
                    );
                  })}
                </div>
              )}
              <button className="icon-btn deck-more" onClick={() => setMenu(menu === d.id ? null : d.id)} aria-label="덱 메뉴"><Icon name="more" /></button>
              {menu === d.id && <DeckMenu onClose={() => setMenu(null)} onOptions={() => setOptions(d)} onRename={() => { setRenaming(d); setName(d.name); }} onDelete={() => remove(d)} />}
            </article>
          );
        })}
      </div>

      {creating && (
        <Modal title="새 덱 만들기" onClose={() => setCreating(false)} footer={<><button className="btn btn-ghost" onClick={() => setCreating(false)}>취소</button><button className="btn btn-primary" onClick={createDeck}>만들기</button></>}>
          <label className="field">
            <span>덱 이름</span>
            <input autoFocus value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && createDeck()} placeholder="예: 일본어 / 토익 필수 1500::내 단어" />
          </label>
          <p className="help">이름에 <code>::</code> 를 넣으면 하위 덱이 돼요.</p>
        </Modal>
      )}
      {renaming && (
        <Modal title="덱 이름 바꾸기" onClose={() => setRenaming(null)} footer={<><button className="btn btn-ghost" onClick={() => setRenaming(null)}>취소</button><button className="btn btn-primary" onClick={rename}>저장</button></>}>
          <label className="field">
            <span>덱 이름</span>
            <input autoFocus value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && rename()} />
          </label>
        </Modal>
      )}
      {options && <DeckOptions deck={options} onClose={() => setOptions(null)} />}
    </div>
  );
}

function DeckMenu({ onClose, onOptions, onRename, onDelete }) {
  const act = (fn) => () => { onClose(); fn(); };
  return (
    <>
      <div className="menu-scrim" onClick={onClose} />
      <div className="menu">
        <button onClick={act(onOptions)}><Icon name="settings" size={16} /> 학습 설정</button>
        <button onClick={act(onRename)}><Icon name="edit" size={16} /> 이름 바꾸기</button>
        <button className="danger" onClick={act(onDelete)}><Icon name="trash" size={16} /> 삭제</button>
      </div>
    </>
  );
}
