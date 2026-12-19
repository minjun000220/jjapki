import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import Icon from '../../components/Icon.jsx';
import SummaryView, { ClozePreview } from '../../components/SummaryView.jsx';
import { useCollection, useLoad } from '../../lib/store.jsx';
import { addNote, ensureDeckPath, newId } from '../../lib/db.js';
import { aiRoute, summarizePages } from '../../lib/summarize.js';
import { serverInfo } from '../../lib/api.js';

export const CONCEPT_ROOT = '개념 노트';
const MAX_PAGES = 4;

export default function ConceptAdd() {
  const { db, bump, notify, account } = useCollection();
  const navigate = useNavigate();
  const { data } = useLoad(async (d) => {
    const [decks, notetypes] = await Promise.all([d.decks.toArray(), d.notetypes.toArray()]);
    decks.sort((a, b) => a.name.localeCompare(b.name, 'ko'));
    return { decks, notetypes };
  });
  const [pages, setPages] = useState([]); // [{file, url}]
  const [note, setNote] = useState('');
  const [stage, setStage] = useState(null);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null); // summary
  const [cards, setCards] = useState([]);
  const [title, setTitle] = useState('');
  const [target, setTarget] = useState('new'); // 'new' | deck id
  const [saving, setSaving] = useState(false);
  const camRef = useRef(null);
  const fileRef = useRef(null);
  const route = aiRoute();
  const [info, setInfo] = useState(null);
  const [needLogin, setNeedLogin] = useState(false);
  useEffect(() => { if (route?.kind === 'server') serverInfo().then(setInfo); }, [route?.kind]);

  useEffect(() => () => pages.forEach((p) => URL.revokeObjectURL(p.url)), []); // eslint-disable-line

  const addFiles = (list) => {
    const files = [...(list || [])].filter((f) => f.type.startsWith('image/'));
    if (!files.length) return;
    setPages((ps) => [...ps, ...files.map((file) => ({ file, url: URL.createObjectURL(file), id: newId() }))].slice(0, MAX_PAGES));
    setError('');
  };
  const removePage = (id) => setPages((ps) => ps.filter((p) => p.id !== id));

  const run = async () => {
    setError(''); setResult(null);
    try {
      const s = await summarizePages(pages.map((p) => p.file), { note, onStage: setStage });
      setResult(s);
      setTitle(s.title);
      setCards(s.cards.map((c) => ({ ...c, id: newId(), on: true })));
      if (!s.cards.length && !s.sections.length) setError(s.title || '공부할 내용을 찾지 못했어요.');
    } catch (e) {
      console.error(e);
      if (e.login) setNeedLogin(true);
      setError(e.message || '정리하지 못했어요.');
    } finally {
      setStage(null);
    }
  };

  const reset = () => { setPages([]); setResult(null); setCards([]); setNote(''); setError(''); };
  const update = (id, k, v) => setCards((cs) => cs.map((c) => (c.id === id ? { ...c, [k]: v } : c)));
  const valid = (c) => c.front.trim() && (c.kind === 'cloze' ? /\{\{c\d+::.+?\}\}/.test(c.front) : c.back.trim());
  const chosen = cards.filter((c) => c.on && valid(c));

  const save = async () => {
    setSaving(true);
    try {
      const deckName = `${CONCEPT_ROOT}::${(title.trim() || '개념 정리').replace(/::/g, ' ')}`;
      const did = target === 'new' ? await ensureDeckPath(db, deckName, { newPerDay: 30 }) : Number(target);
      const basic = data.notetypes.find((n) => n.id === 'basic');
      const cloze = data.notetypes.find((n) => n.id === 'cloze');
      const tags = ['개념요약', ...(result.subject ? [result.subject.replace(/\s+/g, '_')] : [])];
      let made = 0;
      for (const c of chosen) {
        made += c.kind === 'cloze'
          ? await addNote(db, { notetype: cloze, did, fields: [c.front.trim(), c.back.trim()], tags })
          : await addNote(db, { notetype: basic, did, fields: [c.front.trim(), c.back.trim()], tags });
      }
      const sid = newId();
      await db.summaries.put({ id: sid, did, title: title.trim() || result.title, subject: result.subject, sections: result.sections, terms: result.terms, cards: made, created: Date.now() });
      bump();
      notify(`요약 노트와 카드 ${made}장을 만들었어요`);
      reset();
      navigate(`/app/notes/${sid}`);
    } catch (e) {
      console.error(e);
      notify('저장하지 못했어요', 'error');
    } finally {
      setSaving(false);
    }
  };

  if (!data) return null;

  if (route?.kind === 'server' && !account?.token && (info?.auth || needLogin)) {
    return (
      <div className="dropzone">
        <div className="dropzone-art"><Icon name="user" size={34} /></div>
        <h3>로그인하면 AI 요약을 바로 쓸 수 있어요</h3>
        <p>개념서 페이지를 찍으면 요약 노트와 암기 카드를 만들어 드려요.<br />로그인하면 휴대폰·웹 어디서든 같은 노트를 볼 수 있어요.</p>
        <div className="dropzone-actions">
          <Link className="btn btn-primary btn-lg" to="/app/login?next=/app/add?tab=concept">로그인</Link>
          <Link className="btn btn-ghost btn-lg" to="/app/login?mode=signup&next=/app/add?tab=concept">회원가입</Link>
        </div>
        <p className="help">내 Claude API 키가 있으면 <Link to="/app/settings#ai">설정</Link>에 넣고 로그인 없이 써도 돼요.</p>
      </div>
    );
  }
  if (route?.kind === 'server' && info && !info.error && !info.ai) {
    return (
      <div className="dropzone">
        <div className="dropzone-art"><Icon name="sparkle" size={34} /></div>
        <h3>서버에 AI 키가 아직 없어요</h3>
        <p>관리자가 서버에 AI_PROXY_URL·AI_PROXY_KEY (레벨테스트 사이트 AI) 나 GEMINI_API_KEY 를 넣거나,<br />설정에서 내 Claude API 키를 넣으면 쓸 수 있어요.</p>
        <Link className="btn btn-primary btn-lg" to="/app/settings#ai"><Icon name="settings" size={18} /> 설정으로 가기</Link>
      </div>
    );
  }
  if (!route) {
    return (
      <div className="dropzone">
        <div className="dropzone-art"><Icon name="sparkle" size={34} /></div>
        <h3>AI 요약을 쓰려면 설정이 필요해요</h3>
        <p>앱에서는 Claude API 키나 jjapki 요약 서버 주소를 한 번 넣어 주세요.</p>
        <Link className="btn btn-primary btn-lg" to="/app/settings#ai"><Icon name="settings" size={18} /> 설정으로 가기</Link>
      </div>
    );
  }

  // ---- step 1: pick pages
  if (!result) {
    return (
      <div className="concept-add">
        {!pages.length ? (
          <div className="dropzone" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); addFiles(e.dataTransfer.files); }}>
            <div className="dropzone-art"><Icon name="book" size={34} /></div>
            <h3>개념서 페이지를 찍어 주세요</h3>
            <p>AI가 페이지를 읽고 핵심만 요약한 뒤,<br />바로 외울 수 있는 문답·빈칸 카드로 만들어 드려요.</p>
            <div className="dropzone-actions">
              <button className="btn btn-primary btn-lg" onClick={() => camRef.current?.click()}><Icon name="camera" size={18} /> 카메라로 찍기</button>
              <button className="btn btn-ghost btn-lg" onClick={() => fileRef.current?.click()}><Icon name="upload" size={18} /> 앨범에서 고르기</button>
            </div>
            <ul className="tips">
              <li>한 번에 최대 {MAX_PAGES}쪽까지 함께 정리할 수 있어요</li>
              <li>그림·표·도식도 읽어서 요약에 넣어요</li>
              <li>만들어진 카드는 저장 전에 고치거나 뺄 수 있어요</li>
            </ul>
          </div>
        ) : (
          <div className="panel concept-pick">
            <div className="results-head">
              <h3>찍은 페이지 {pages.length}쪽</h3>
              {pages.length < MAX_PAGES && !stage && (
                <div className="row-gap">
                  <button className="chip-btn" onClick={() => camRef.current?.click()}><Icon name="camera" size={14} /> 한 쪽 더 찍기</button>
                  <button className="chip-btn" onClick={() => fileRef.current?.click()}><Icon name="upload" size={14} /> 앨범</button>
                </div>
              )}
            </div>
            <div className="page-thumbs">
              {pages.map((p, i) => (
                <figure key={p.id} className="page-thumb">
                  <img src={p.url} alt={`${i + 1}쪽`} />
                  <figcaption>{i + 1}쪽</figcaption>
                  {!stage && <button className="icon-btn icon-btn-sm thumb-x" onClick={() => removePage(p.id)} aria-label="빼기"><Icon name="x" size={14} /></button>}
                </figure>
              ))}
            </div>
            <label className="field"><span>AI에게 한마디 <em>(선택)</em></span>
              <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="예: 시험 범위는 광합성 부분만 / 공식 위주로 / 카드는 쉽게" disabled={!!stage} />
            </label>
            {error && <p className="form-error">{error}</p>}
            {stage ? (
              <div className="ocr-progress">
                <span className="spinner" />
                <p>{stage}…</p>
                <p className="help">페이지 분량에 따라 30초~1분쯤 걸려요.</p>
              </div>
            ) : (
              <div className="form-actions">
                <button className="link-btn" onClick={reset}>처음부터</button>
                <button className="btn btn-primary btn-lg" onClick={run}><Icon name="sparkle" size={18} /> 요약하고 카드 만들기</button>
              </div>
            )}
          </div>
        )}
        <input ref={camRef} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { addFiles(e.target.files); e.target.value = ''; }} />
        <input ref={fileRef} type="file" accept="image/*" multiple hidden onChange={(e) => { addFiles(e.target.files); e.target.value = ''; }} />
      </div>
    );
  }

  // ---- step 2: review summary + cards
  const conceptDecks = data.decks.filter((d) => d.name.startsWith(`${CONCEPT_ROOT}::`));
  return (
    <div className="concept-result">
      <div className="panel summary-panel">
        <p className="eyebrow">{result.subject || 'AI 요약'}</p>
        <input className="summary-title-input" value={title} onChange={(e) => setTitle(e.target.value)} aria-label="제목" />
        <SummaryView summary={result} />
      </div>
      <div className="panel concept-cards">
        <div className="results-head">
          <h3>암기 카드 {cards.length}장</h3>
          <button className="link-btn" onClick={() => setCards((cs) => [...cs, { id: newId(), kind: 'qa', front: '', back: '', on: true }])}>+ 카드 추가</button>
        </div>
        <div className="gen-cards">
          {cards.map((c) => (
            <div key={c.id} className={`gen-card ${c.on ? '' : 'off'}`}>
              <div className="gen-card-top">
                <input type="checkbox" checked={c.on} onChange={(e) => update(c.id, 'on', e.target.checked)} aria-label="넣을지 선택" />
                <div className="mini-seg">
                  <button className={c.kind === 'qa' ? 'on' : ''} onClick={() => update(c.id, 'kind', 'qa')}>문답</button>
                  <button className={c.kind === 'cloze' ? 'on' : ''} onClick={() => update(c.id, 'kind', 'cloze')}>빈칸</button>
                </div>
                {c.kind === 'cloze' && <span className="cloze-preview"><ClozePreview text={c.front} /></span>}
              </div>
              <textarea rows={2} value={c.front} onChange={(e) => update(c.id, 'front', e.target.value)} placeholder={c.kind === 'cloze' ? '문장 속 외울 부분을 {{c1::이렇게}}' : '질문'} />
              <textarea rows={1} value={c.back} onChange={(e) => update(c.id, 'back', e.target.value)} placeholder={c.kind === 'cloze' ? '보충 설명 (선택)' : '답'} />
              {c.on && !valid(c) && <p className="form-error">{c.kind === 'cloze' ? '빈칸 {{c1::…}} 이 필요해요' : '질문과 답을 채워 주세요'}</p>}
            </div>
          ))}
        </div>
        <div className="form-actions">
          <label className="field field-inline"><span>넣을 덱</span>
            <select value={target} onChange={(e) => setTarget(e.target.value)}>
              <option value="new">새 덱: {CONCEPT_ROOT} › {title.trim() || '개념 정리'}</option>
              {conceptDecks.length > 0 && <option disabled>──────</option>}
              {conceptDecks.map((d) => <option key={d.id} value={d.id}>{d.name.split('::').join(' › ')}</option>)}
              <option disabled>──────</option>
              {data.decks.filter((d) => !conceptDecks.includes(d)).map((d) => <option key={d.id} value={d.id}>{d.name.split('::').join(' › ')}</option>)}
            </select>
          </label>
          <button className="btn btn-ghost" onClick={reset} disabled={saving}>버리기</button>
          <button className="btn btn-primary btn-lg" onClick={save} disabled={saving}><Icon name="check" size={18} /> 요약 저장 · 카드 {chosen.length}장</button>
        </div>
      </div>
    </div>
  );
}
