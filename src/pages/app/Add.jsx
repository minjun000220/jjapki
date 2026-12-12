import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import Icon from '../../components/Icon.jsx';
import { useCollection, useLoad } from '../../lib/store.jsx';
import { addNote, newId } from '../../lib/db.js';
import { cardOrdsForNote, clozeNumbers } from '../../lib/template.js';
import ConceptAdd from './ConceptAdd.jsx';
import { isIOS } from '../../lib/native.js';
import { MY_WORDS_DECK, TOEIC_LEVELS } from '../../lib/toeic.js';

const TABS = [
  { id: 'manual', icon: 'pen', label: '직접 입력' },
  { id: 'concept', icon: 'book', label: '개념서 요약' },
  { id: 'photo', icon: 'camera', label: '단어장 사진' },
  { id: 'file', icon: 'file', label: '파일로' },
];

function useDecksAndTypes() {
  return useLoad(async (db) => {
    const [decks, notetypes] = await Promise.all([db.decks.toArray(), db.notetypes.toArray()]);
    decks.sort((a, b) => a.name.localeCompare(b.name, 'ko'));
    notetypes.sort((a, b) => (a.stock === b.stock ? a.name.localeCompare(b.name, 'ko') : a.stock ? -1 : 1));
    return { decks, notetypes };
  });
}

function defaultDeckId(decks) {
  return (decks.find((d) => d.name === MY_WORDS_DECK) || decks.find((d) => d.id === 1) || decks[0])?.id;
}

export default function Add() {
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') || 'manual';
  return (
    <div className="page">
      <header className="page-head">
        <div>
          <p className="eyebrow">카드 추가</p>
          <h1>무엇을 외워 볼까요?</h1>
        </div>
      </header>
      <div className="segmented segmented-lg" role="tablist">
        {TABS.map((t) => (
          <button key={t.id} role="tab" aria-selected={tab === t.id} className={tab === t.id ? 'on' : ''} onClick={() => setParams({ tab: t.id })}>
            <Icon name={t.icon} size={18} /> {t.label}
          </button>
        ))}
      </div>
      {tab === 'manual' && <ManualAdd />}
      {tab === 'concept' && <ConceptAdd />}
      {tab === 'photo' && <PhotoAdd />}
      {tab === 'file' && <FileImport />}
    </div>
  );
}

function DeckSelect({ decks, value, onChange }) {
  return (
    <select value={value ?? ''} onChange={(e) => onChange(Number(e.target.value))}>
      {decks.map((d) => <option key={d.id} value={d.id}>{d.name.split('::').join(' › ')}</option>)}
    </select>
  );
}

// ---------------------------------------------------------------- manual
function ManualAdd() {
  const { db, bump, notify } = useCollection();
  const { data } = useDecksAndTypes();
  const [ntId, setNtId] = useState(() => localStorage.getItem('jjapki.lastNotetype') || 'toeic');
  const [did, setDid] = useState(null);
  const [fields, setFields] = useState([]);
  const [tags, setTags] = useState('');
  const [added, setAdded] = useState(0);
  const firstRef = useRef(null);

  const nt = useMemo(() => data?.notetypes.find((n) => n.id === ntId) || data?.notetypes[0], [data, ntId]);
  useEffect(() => { if (data && did == null) setDid(Number(localStorage.getItem('jjapki.lastDeck')) || defaultDeckId(data.decks)); }, [data, did]);
  useEffect(() => { if (nt) setFields((f) => nt.fields.map((_, i) => f[i] || '')); }, [nt]);
  if (!data || !nt) return null;
  const validDid = data.decks.some((d) => d.id === did) ? did : defaultDeckId(data.decks);

  const willCreate = cardOrdsForNote(nt, fields).length;
  const save = async () => {
    if (!willCreate) {
      notify(nt.kind === 'cloze' ? '빈칸을 {{c1::이렇게}} 표시해 주세요' : '앞면(첫 칸)을 채워 주세요', 'error');
      return;
    }
    await addNote(db, { notetype: nt, did: validDid, fields, tags: tags.split(/\s+/).filter(Boolean) });
    localStorage.setItem('jjapki.lastNotetype', nt.id);
    localStorage.setItem('jjapki.lastDeck', String(validDid));
    setFields(nt.fields.map(() => ''));
    setAdded((n) => n + 1);
    bump();
    notify(`카드 ${willCreate}장을 추가했어요`);
    firstRef.current?.focus();
  };

  const makeCloze = (i) => {
    const el = document.getElementById(`field-${i}`);
    if (!el) return;
    const { selectionStart: s, selectionEnd: e, value } = el;
    const n = Math.max(0, ...clozeNumbers(value)) + 1;
    const sel = value.slice(s, e) || '…';
    const next = `${value.slice(0, s)}{{c${n}::${sel}}}${value.slice(e)}`;
    setFields((f) => f.map((v, j) => (j === i ? next : v)));
  };

  return (
    <div className="panel add-panel">
      <div className="form-row">
        <label className="field"><span>종류</span>
          <select value={nt.id} onChange={(e) => setNtId(e.target.value)}>
            {data.notetypes.map((n) => <option key={n.id} value={n.id}>{n.name}</option>)}
          </select>
        </label>
        <label className="field"><span>덱</span><DeckSelect decks={data.decks} value={validDid} onChange={setDid} /></label>
      </div>
      {nt.fields.map((f, i) => (
        <label key={`${nt.id}-${i}`} className="field">
          <span className="field-label-row">
            {f}
            {nt.kind === 'cloze' && i === 0 && <button type="button" className="chip-btn" onClick={() => makeCloze(i)}>[…] 빈칸 만들기</button>}
          </span>
          <textarea
            id={`field-${i}`}
            ref={i === 0 ? firstRef : undefined}
            rows={i === 0 ? 2 : nt.id === 'toeic' && i === 2 ? 1 : 2}
            value={fields[i] || ''}
            placeholder={nt.id === 'toeic' ? ['예: postpone', '예: 연기하다, 미루다', '예: v.', '예: The meeting was postponed.'][i] : ''}
            onChange={(e) => setFields((fs) => fs.map((v, j) => (j === i ? e.target.value : v)))}
            onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); save(); } }}
          />
        </label>
      ))}
      <label className="field"><span>태그 <em>(띄어쓰기로 구분)</em></span><input value={tags} onChange={(e) => setTags(e.target.value)} placeholder="예: 토익 Day3" /></label>
      <div className="form-actions">
        <span className="help">{added > 0 ? `이번에 ${added}개 추가함 · ` : ''}<kbd>Ctrl</kbd>+<kbd>Enter</kbd> 로 바로 추가</span>
        <button className="btn btn-primary btn-lg" onClick={save}><Icon name="plus" size={18} /> 추가</button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- photo (OCR)
function PhotoAdd() {
  const { db, bump, notify } = useCollection();
  const { data } = useDecksAndTypes();
  const [img, setImg] = useState(null);
  const [stage, setStage] = useState(null); // {stage, progress}
  const [rows, setRows] = useState([]);
  const [rawText, setRawText] = useState('');
  const [showRaw, setShowRaw] = useState(false);
  const [did, setDid] = useState(null);
  const camRef = useRef(null);
  const fileRef = useRef(null);

  useEffect(() => { if (data && did == null) setDid(defaultDeckId(data.decks)); }, [data, did]);

  const onFile = async (file) => {
    if (!file) return;
    setImg(URL.createObjectURL(file));
    setRows([]);
    setStage({ stage: '사진 준비 중', progress: 0 });
    try {
      const { recognizeImage, parseVocab } = await import('../../lib/ocr.js');
      const text = await recognizeImage(file, setStage);
      setRawText(text);
      const words = parseVocab(text);
      setRows(words.map((w) => ({ ...w, id: newId(), on: true })));
      setStage(null);
      if (!words.length) notify('단어를 찾지 못했어요. 더 밝고 반듯하게 찍어 보세요.', 'error');
    } catch (e) {
      console.error(e);
      setStage(null);
      notify('글자 인식에 실패했어요. 인터넷 연결을 확인해 주세요.', 'error');
    }
  };

  const update = (id, k, v) => setRows((rs) => rs.map((r) => (r.id === id ? { ...r, [k]: v } : r)));
  const selected = rows.filter((r) => r.on && r.word.trim() && r.meaning.trim());

  const save = async () => {
    const nt = data.notetypes.find((n) => n.id === 'toeic') || data.notetypes[0];
    for (const r of selected) {
      await addNote(db, { notetype: nt, did, fields: [r.word.trim(), r.meaning.trim(), r.pos.trim(), ''], tags: ['사진추가'] });
    }
    bump();
    notify(`단어 ${selected.length}개를 추가했어요`);
    setRows([]); setImg(null); setRawText('');
  };

  if (!data) return null;
  const levelDecks = data.decks.filter((d) => d.name === MY_WORDS_DECK || TOEIC_LEVELS.some((l) => l.deck === d.name));

  return (
    <div className="photo-add">
      {!img && (
        <div className="dropzone" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); onFile(e.dataTransfer.files[0]); }}>
          <div className="dropzone-art"><Icon name="camera" size={34} /></div>
          <h3>단어장 사진을 찍어 주세요</h3>
          <p>“영어 단어 + 한국어 뜻”이 한 줄씩 적힌 페이지면 자동으로 나눠 드려요.<br />사진은 기기 밖으로 나가지 않고 브라우저 안에서만 읽어요.</p>
          <div className="dropzone-actions">
            <button className="btn btn-primary btn-lg" onClick={() => camRef.current?.click()}><Icon name="camera" size={18} /> 카메라로 찍기</button>
            <button className="btn btn-ghost btn-lg" onClick={() => fileRef.current?.click()}><Icon name="upload" size={18} /> 앨범에서 고르기</button>
          </div>
          <input ref={camRef} type="file" accept="image/*" capture="environment" hidden onChange={(e) => onFile(e.target.files[0])} />
          <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => onFile(e.target.files[0])} />
          <ul className="tips">
            <li>그림자 없이 밝은 곳에서, 페이지를 화면에 꽉 차게</li>
            <li>한 번에 한 페이지씩 찍으면 더 정확해요</li>
            <li>인식이 틀린 곳은 다음 화면에서 바로 고칠 수 있어요</li>
          </ul>
        </div>
      )}

      {img && (
        <div className="photo-grid">
          <div className="photo-preview panel">
            <img src={img} alt="찍은 단어장" />
            <button className="btn btn-ghost btn-sm" onClick={() => { setImg(null); setRows([]); }}><Icon name="camera" size={16} /> 다시 찍기</button>
          </div>
          <div className="panel photo-results">
            {stage ? (
              <div className="ocr-progress">
                <span className="spinner" />
                <p>{stage.stage}…</p>
                <div className="bar"><span style={{ width: `${Math.round((stage.progress || 0) * 100)}%` }} /></div>
                <p className="help">처음 한 번은 인식 엔진(약 10MB)을 내려받느라 조금 걸려요.</p>
              </div>
            ) : (
              <>
                <div className="results-head">
                  <h3>찾은 단어 {rows.length}개</h3>
                  <button className="link-btn" onClick={() => setRows((rs) => [...rs, { id: newId(), word: '', pos: '', meaning: '', on: true }])}>+ 줄 추가</button>
                </div>
                <div className="ocr-rows">
                  {rows.map((r) => (
                    <div key={r.id} className={`ocr-row ${r.on ? '' : 'off'}`}>
                      <input type="checkbox" checked={r.on} onChange={(e) => update(r.id, 'on', e.target.checked)} aria-label="추가할지 선택" />
                      <input className="ocr-word" value={r.word} onChange={(e) => update(r.id, 'word', e.target.value)} placeholder="단어" />
                      <input className="ocr-pos" value={r.pos} onChange={(e) => update(r.id, 'pos', e.target.value)} placeholder="품사" />
                      <input className="ocr-meaning" value={r.meaning} onChange={(e) => update(r.id, 'meaning', e.target.value)} placeholder="뜻" />
                    </div>
                  ))}
                  {!rows.length && <p className="help">단어를 찾지 못했어요. 아래 “인식된 글자 보기”로 확인하거나 직접 줄을 추가해 보세요.</p>}
                </div>
                {rawText && <button className="link-btn" onClick={() => setShowRaw((v) => !v)}>{showRaw ? '인식된 글자 숨기기' : '인식된 글자 보기'}</button>}
                {showRaw && <pre className="raw-text">{rawText}</pre>}
                <div className="form-actions">
                  <label className="field field-inline"><span>넣을 덱</span>
                    <select value={did ?? ''} onChange={(e) => setDid(Number(e.target.value))}>
                      {(levelDecks.length ? levelDecks : data.decks).map((d) => <option key={d.id} value={d.id}>{d.name.split('::').pop()}</option>)}
                      {levelDecks.length > 0 && <option disabled>──────</option>}
                      {levelDecks.length > 0 && data.decks.filter((d) => !levelDecks.includes(d)).map((d) => <option key={d.id} value={d.id}>{d.name.split('::').join(' › ')}</option>)}
                    </select>
                  </label>
                  <button className="btn btn-primary btn-lg" disabled={!selected.length} onClick={save}><Icon name="check" size={18} /> {selected.length}개 추가</button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- file import
function FileImport() {
  const { db, bump, notify } = useCollection();
  const { data } = useDecksAndTypes();
  const [progress, setProgress] = useState(null);
  const [text, setText] = useState('');
  const [did, setDid] = useState(null);
  const ref = useRef(null);
  useEffect(() => { if (data && did == null) setDid(defaultDeckId(data.decks)); }, [data, did]);

  const importApkgFile = async (file) => {
    if (!file) return;
    if (!/\.(apkg|colpkg|zip)$/i.test(file.name)) { notify('.apkg 파일을 골라 주세요', 'error'); return; }
    try {
      const { importApkg } = await import('../../lib/apkg.js');
      const r = await importApkg(db, file, setProgress);
      setProgress(null); bump();
      notify(`노트 ${r.notes}개 · 카드 ${r.cards}장 · 덱 ${r.decks}개를 가져왔어요`);
    } catch (e) {
      console.error(e); setProgress(null);
      notify(e.message || '가져오지 못했어요', 'error');
    }
  };

  const importText = async () => {
    const nt = data.notetypes.find((n) => n.id === 'toeic');
    let n = 0;
    for (const line of text.split('\n')) {
      const parts = line.split(/\t|\s*[|;]\s*|\s+-\s+|\s*:\s+/).map((s) => s.trim()).filter(Boolean);
      if (parts.length < 2) continue;
      const [word, ...rest] = parts;
      const posIdx = rest.findIndex((p) => /^(n|v|adj|adv|prep|conj)\.?$/i.test(p));
      const pos = posIdx >= 0 ? rest.splice(posIdx, 1)[0] : '';
      await addNote(db, { notetype: nt, did, fields: [word, rest.join(', '), pos, ''], tags: [] });
      n++;
    }
    bump(); setText('');
    notify(n ? `단어 ${n}개를 추가했어요` : '형식을 확인해 주세요 (단어 [탭] 뜻)', n ? 'ok' : 'error');
  };

  if (!data) return null;
  return (
    <div className="import-grid">
      <div className="panel">
        <h3 className="panel-title"><Icon name="layers" /> Anki 덱 파일 (.apkg)</h3>
        <p className="help">Anki에서 내보낸 덱이나 AnkiWeb 공유 덱을 그대로 가져와요. 이미지·소리와 복습 기록도 함께 옮겨져요.</p>
        <button className="btn btn-soft btn-lg" onClick={() => ref.current?.click()} disabled={!!progress}><Icon name="upload" size={18} /> {progress || '파일 고르기'}</button>
        <input ref={ref} type="file" accept={isIOS ? undefined : '.apkg,.colpkg'} hidden onChange={(e) => { importApkgFile(e.target.files[0]); e.target.value = ''; }} />
      </div>
      <div className="panel">
        <h3 className="panel-title"><Icon name="file" /> 텍스트 붙여넣기</h3>
        <p className="help">엑셀이나 메모장에서 “단어 [탭] 뜻” 또는 “단어 | 품사 | 뜻”으로 된 줄을 붙여 넣으세요.</p>
        <textarea rows={7} value={text} onChange={(e) => setText(e.target.value)} placeholder={'postpone\t연기하다\nrevenue | n. | 수익'} />
        <div className="form-actions">
          <label className="field field-inline"><span>덱</span><DeckSelect decks={data.decks} value={did} onChange={setDid} /></label>
          <button className="btn btn-primary" disabled={!text.trim()} onClick={importText}>추가</button>
        </div>
      </div>
    </div>
  );
}
