import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { signOut } from '../../lib/account.js';
import { getSyncStatus, onSyncStatus } from '../../lib/sync.js';
import Icon from '../../components/Icon.jsx';
import { ask, confirmAsk } from '../../components/Dialog.jsx';
import Modal from '../../components/Modal.jsx';
import { useCollection } from '../../lib/store.jsx';
import { ACCENT_PRESETS, SURFACES, FONTS, DEFAULT_THEME, readableOn } from '../../lib/theme.js';
import { createProfile, deleteProfile, listProfiles, saveProfiles, exportBackup, importBackup } from '../../lib/db.js';
import { installToeicDeck, TOEIC_ROOT } from '../../lib/toeic.js';
import { saveTextFile, isNative, isIOS } from '../../lib/native.js';
import { loadAiSettings, saveAiSettings } from '../../lib/summarize.js';

const RATING_META = [
  { key: 'again', label: '다시' },
  { key: 'hard', label: '어려움' },
  { key: 'good', label: '알맞음' },
  { key: 'easy', label: '쉬움' },
];

const RATING_PRESETS = [
  { name: '신호등', v: { again: '#e5484d', hard: '#f5a524', good: '#30a46c', easy: '#0b84d8' } },
  { name: '파스텔', v: { again: '#f4a3a8', hard: '#f7d59c', good: '#a6dcb8', easy: '#a8cdf0' } },
  { name: '모노', v: { again: '#3a3a3a', hard: '#6b6b6b', good: '#9a9a9a', easy: '#c8c8c8' } },
  { name: '강조색', v: null },
];

export default function Settings() {
  const { theme, setTheme, profiles, profileId, switchProfile, setProfiles, db, bump, notify, account } = useCollection();
  const [newProfile, setNewProfile] = useState(null);
  const restoreRef = useRef(null);
  const set = (patch) => setTheme((t) => ({ ...t, ...patch }));
  const setRating = (k, v) => setTheme((t) => ({ ...t, rating: { ...t.rating, [k]: v } }));

  const addProfile = () => {
    if (!newProfile?.trim()) return;
    const p = createProfile(newProfile);
    setProfiles(listProfiles());
    setNewProfile(null);
    switchProfile(p.id);
    notify(`${p.name} 프로필로 바꿨어요`);
  };
  const renameProfile = async (p) => {
    const name = await ask({ title: '이름 바꾸기', input: p.name, ok: '바꾸기' });
    if (!name?.trim()) return;
    saveProfiles(listProfiles().map((x) => (x.id === p.id ? { ...x, name: name.trim() } : x)));
    setProfiles(listProfiles());
  };
  const removeProfile = async (p) => {
    if (!(await confirmAsk(`"${p.name}" 프로필과 그 안의 카드·기록을 모두 지울까요?`, { title: '프로필 지우기', danger: true }))) return;
    await deleteProfile(p.id);
    const list = listProfiles();
    setProfiles(list);
    if (p.id === profileId) switchProfile(list[0].id);
  };

  const backup = async () => {
    const data = await exportBackup(db);
    const name = `jjapki-${profiles.find((p) => p.id === profileId)?.name || 'backup'}-${new Date().toISOString().slice(0, 10)}.json`;
    try { await saveTextFile(name, JSON.stringify(data)); } catch (e) { if (!/cancel/i.test(e?.message || '')) notify('백업 파일을 저장하지 못했어요', 'error'); }
  };
  const restore = async (file) => {
    if (!file) return;
    const msg = account?.token
      ? '지금 프로필의 카드를 백업 파일 내용으로 바꿀까요?\n로그인한 계정과 다른 기기도 이 내용으로 바뀌어요.'
      : '지금 프로필의 카드를 백업 파일 내용으로 바꿀까요?';
    if (!(await confirmAsk(msg, { title: '복원', ok: '바꾸기' }))) return;
    try {
      await importBackup(db, JSON.parse(await file.text()));
      bump(); notify('백업을 복원했어요');
    } catch (e) { notify(e.message || '복원하지 못했어요', 'error'); }
  };
  const reinstallToeic = async () => {
    const exists = await db.decks.where('name').equals(`${TOEIC_ROOT}::하 · 기초`).first();
    if (exists && !(await confirmAsk('토익 덱이 이미 있어요. 그래도 1500개를 한 번 더 넣을까요?', { ok: '넣기' }))) return;
    const n = await installToeicDeck(db);
    bump(); notify(`토익 단어 ${n}개를 넣었어요`);
  };

  const ratingIsAccent = theme.rating.good === theme.accent;

  return (
    <div className="page">
      <header className="page-head"><div><p className="eyebrow">설정</p><h1>나에게 맞게</h1></div></header>

      <AccountPanel />

      {/* ---------------- profiles ---------------- */}
      <section className="panel">
        <h3 className="panel-title"><Icon name="user" /> 사용자</h3>
        <p className="help">사람마다 카드, 기록, <b>색깔</b>이 따로 저장돼요. 한 기기를 가족이나 친구와 같이 써도 섞이지 않아요.</p>
        <div className="profiles">
          {profiles.map((p) => (
            <div key={p.id} className={`profile ${p.id === profileId ? 'on' : ''}`}>
              <button className="profile-main" onClick={() => switchProfile(p.id)}>
                <span className="avatar" style={p.id === profileId ? undefined : { background: 'var(--panel-2)', color: 'var(--text)' }}>{p.name.slice(0, 1)}</span>
                <span>{p.name}</span>
                {p.id === profileId && <span className="badge badge-new">사용 중</span>}
              </button>
              <button className="icon-btn icon-btn-sm" onClick={() => renameProfile(p)} aria-label="이름 바꾸기"><Icon name="edit" size={16} /></button>
              {profiles.length > 1 && <button className="icon-btn icon-btn-sm" onClick={() => removeProfile(p)} aria-label="삭제"><Icon name="trash" size={16} /></button>}
            </div>
          ))}
          <button className="profile profile-add" onClick={() => setNewProfile('')}><Icon name="plus" size={18} /> 사람 추가</button>
        </div>
      </section>

      {/* ---------------- theme ---------------- */}
      <section className="panel theme-panel">
        <h3 className="panel-title"><Icon name="palette" /> 색깔과 모양</h3>
        <div className="theme-grid">
          <div className="theme-controls">
            <div className="setting">
              <span className="setting-label">화면 모드</span>
              <div className="segmented">
                {[['system', '자동'], ['light', '밝게'], ['dark', '어둡게']].map(([v, l]) => (
                  <button key={v} className={theme.mode === v ? 'on' : ''} onClick={() => set({ mode: v })}>{l}</button>
                ))}
              </div>
            </div>

            <div className="setting">
              <span className="setting-label">강조색</span>
              <div className="swatches">
                {ACCENT_PRESETS.map((p) => (
                  <button key={p.value} className={`swatch ${theme.accent.toLowerCase() === p.value ? 'on' : ''}`} style={{ '--c': p.value }} onClick={() => set({ accent: p.value })} title={p.name} aria-label={p.name}>
                    {theme.accent.toLowerCase() === p.value && <Icon name="check" size={14} stroke={3} style={{ color: readableOn(p.value) }} />}
                  </button>
                ))}
                <label className="swatch swatch-custom" title="직접 고르기">
                  <input type="color" value={theme.accent} onChange={(e) => set({ accent: e.target.value })} />
                  <Icon name="plus" size={14} />
                </label>
              </div>
            </div>

            <div className="setting">
              <span className="setting-label">배경</span>
              <div className="surface-opts">
                {SURFACES.map((s) => (
                  <button key={s.id} className={`surface-opt ${theme.surface === s.id ? 'on' : ''}`} onClick={() => set({ surface: s.id })}>
                    <span className="surface-chip" style={{ background: s.id === 'tinted' ? `color-mix(in srgb, ${theme.accent} 14%, white)` : s.light }} />
                    {s.name}
                  </button>
                ))}
              </div>
            </div>

            <div className="setting">
              <span className="setting-label">답 버튼 색</span>
              <div className="chips">
                {RATING_PRESETS.map((p) => (
                  <button key={p.name} className={`chip ${(p.v ? JSON.stringify(p.v) === JSON.stringify(theme.rating) : ratingIsAccent) ? 'on' : ''}`}
                    onClick={() => set({ rating: p.v || { again: '#9a9aa2', hard: '#c4c4cc', good: theme.accent, easy: theme.accent } })}>
                    {p.name}
                  </button>
                ))}
              </div>
              <div className="rating-pickers">
                {RATING_META.map((r) => (
                  <label key={r.key} className="rating-picker" style={{ background: theme.rating[r.key], color: readableOn(theme.rating[r.key]) }}>
                    <input type="color" value={theme.rating[r.key]} onChange={(e) => setRating(r.key, e.target.value)} />
                    {r.label}
                  </label>
                ))}
              </div>
            </div>

            <div className="setting">
              <span className="setting-label">글꼴</span>
              <div className="segmented">
                {FONTS.map((f) => <button key={f.id} className={theme.font === f.id ? 'on' : ''} style={{ fontFamily: f.stack }} onClick={() => set({ font: f.id })}>{f.name}</button>)}
              </div>
            </div>

            <div className="setting">
              <span className="setting-label">카드 글자 크기 <b>{theme.cardSize}px</b></span>
              <input type="range" min="16" max="44" value={theme.cardSize} onChange={(e) => set({ cardSize: Number(e.target.value) })} />
            </div>
            <div className="setting">
              <span className="setting-label">모서리 둥글기 <b>{theme.radius}px</b></span>
              <input type="range" min="0" max="28" value={theme.radius} onChange={(e) => set({ radius: Number(e.target.value) })} />
            </div>
            <button className="link-btn" onClick={() => setTheme({ ...DEFAULT_THEME, rating: { ...DEFAULT_THEME.rating } })}>기본 색으로 되돌리기</button>
          </div>

          <div className="theme-preview" aria-hidden="true">
            <p className="eyebrow">미리 보기</p>
            <div className="preview-study">
              <div className="bar"><span style={{ width: '62%' }} /></div>
              <div className="preview-card-big">
                <div className="pv-word">postpone</div>
                <div className="pv-pos">v.</div>
                <div className="pv-line" />
                <div className="pv-mean">연기하다, 미루다</div>
              </div>
              <div className="ratings ratings-mini">
                {RATING_META.map((r, i) => (
                  <span key={r.key} className={`rate rate-${r.key}`}><span className="rate-ivl">{['1분', '6분', '1일', '4일'][i]}</span><span className="rate-label">{r.label}</span></span>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ---------------- data ---------------- */}
      <AiSettings />

      <section className="panel">
        <h3 className="panel-title"><Icon name="layers" /> 데이터</h3>
        <p className="help">카드는 이 기기의 브라우저 안에 저장돼요. 다른 기기로 옮기거나 혹시 모를 일에 대비해 가끔 백업해 두세요.</p>
        <div className="btn-row">
          <button className="btn btn-soft" onClick={backup}><Icon name="download" size={18} /> 백업 파일 받기</button>
          <button className="btn btn-soft" onClick={() => restoreRef.current?.click()}><Icon name="upload" size={18} /> 백업에서 복원</button>
          <button className="btn btn-soft" onClick={reinstallToeic}><Icon name="book" size={18} /> 토익 1500 덱 다시 넣기</button>
          <input ref={restoreRef} type="file" accept={isIOS ? undefined : 'application/json,.json'} hidden onChange={(e) => { restore(e.target.files[0]); e.target.value = ''; }} />
        </div>
      </section>

      <section className="panel about">
        <h3 className="panel-title">jjapki에 대해</h3>
        <p className="help">
          jjapki는 오픈 소스 플래시카드 프로그램 <a href="https://github.com/ankitects/anki" target="_blank" rel="noreferrer">Anki</a>의 복습 알고리즘(SM-2 기반 v3 스케줄러)과 카드 템플릿 방식을 웹으로 옮긴 앱이에요.
          Anki와 같은 GNU AGPL v3 라이선스를 따릅니다. Anki 및 AnkiWeb과는 관계가 없는 독립 프로젝트예요.
        </p>
      </section>

      {newProfile !== null && (
        <Modal title="사람 추가" onClose={() => setNewProfile(null)} footer={<><button className="btn btn-ghost" onClick={() => setNewProfile(null)}>취소</button><button className="btn btn-primary" onClick={addProfile}>추가</button></>}>
          <label className="field"><span>이름</span><input autoFocus value={newProfile} onChange={(e) => setNewProfile(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && addProfile()} placeholder="예: 민준" /></label>
          <p className="help">새 사람에게는 토익 1500 덱이 기본으로 들어가고, 색깔도 따로 고를 수 있어요.</p>
        </Modal>
      )}
    </div>
  );
}

function AiSettings() {
  const { notify } = useCollection();
  const [s, setS] = useState(loadAiSettings);
  const [show, setShow] = useState(false);
  const save = () => { saveAiSettings(s); setS(loadAiSettings()); notify('AI 요약 설정을 저장했어요'); };
  return (
    <section className="panel" id="ai">
      <h3 className="panel-title"><Icon name="sparkle" /> AI 요약 (개념서)</h3>
      <p className="help">
        개념서 사진은 jjapki 서버의 AI(Google Gemini 등)가 요약해요. 로그인만 하면 따로 넣을 건 없어요.
        {isNative ? ' 앱은 아래 서버 주소가 필요해요 (앱에 미리 들어 있으면 비워 둬도 돼요).' : ''}
      </p>
      <label className="field"><span>(선택) 내 Claude API 키 <em>— 서버 대신 내 키로 쓰고 싶을 때 · 이 기기에만 저장</em></span>
        <div className="row-gap">
          <input type={show ? 'text' : 'password'} value={s.apiKey} onChange={(e) => setS({ ...s, apiKey: e.target.value })} placeholder="sk-ant-..." autoComplete="off" spellCheck={false} />
          <button className="icon-btn" onClick={() => setShow((v) => !v)} aria-label="키 보기"><Icon name="eye" size={18} /></button>
        </div>
      </label>
      <label className="field"><span>서버 주소 <em>(jjapki를 배포한 사이트 · 로그인·동기화도 이 주소를 써요)</em></span>
        <input value={s.serverUrl} onChange={(e) => setS({ ...s, serverUrl: e.target.value })} placeholder="https://jjapki.vercel.app" inputMode="url" autoCapitalize="off" spellCheck={false} />
      </label>
      <p className="help">내 Claude 키는 console.anthropic.com 에서 만들 수 있고 쓴 만큼 요금이 나가요. 키를 넣으면 사진이 이 기기에서 Anthropic으로 바로 전송돼요.</p>
      <div className="form-actions"><button className="btn btn-primary" onClick={save}>저장</button></div>
    </section>
  );
}

function ago(ts) {
  if (!ts) return '아직 안 함';
  const s = Math.round((Date.now() - ts) / 1000);
  if (s < 60) return '방금';
  if (s < 3600) return `${Math.round(s / 60)}분 전`;
  if (s < 86400) return `${Math.round(s / 3600)}시간 전`;
  return new Date(ts).toLocaleDateString('ko-KR');
}

function AccountPanel() {
  const { account, profileId, sync, notify } = useCollection();
  const [st, setSt] = useState(getSyncStatus);
  const [, tick] = useState(0);
  useEffect(() => onSyncStatus(setSt), []);
  useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 30000); return () => clearInterval(t); }, []);

  if (!account?.token) {
    return (
      <section className="panel account-panel">
        <h3 className="panel-title"><Icon name="user" /> 계정</h3>
        <p className="help">로그인하면 휴대폰·아이폰·웹에서 같은 카드와 복습 기록을 이어서 쓰고, AI 요약도 쓸 수 있어요. 지금은 이 기기에만 저장돼요.</p>
        <div className="row-gap">
          <Link className="btn btn-primary" to="/app/login">로그인</Link>
          <Link className="btn btn-ghost" to="/app/login?mode=signup">회원가입</Link>
        </div>
      </section>
    );
  }
  const logout = async () => {
    const ok = await confirmAsk('이 기기의 카드와 기록은 그대로 남고, 동기화만 멈춰요.', { title: '로그아웃', ok: '로그아웃' });
    if (!ok) return;
    signOut(profileId);
    notify('로그아웃했어요');
  };
  const label = account.expired ? '로그인이 만료됐어요. 다시 로그인해 주세요.'
    : st.phase === 'syncing' ? '동기화 중…'
    : st.phase === 'offline' ? `인터넷 연결이 없어요 · 마지막 동기화 ${ago(account.lastSync)}`
    : st.phase === 'error' ? `동기화 실패: ${st.error}`
    : account.epoch == null ? '첫 동기화를 기다리는 중'
    : `동기화됨 · ${ago(account.lastSync)}`;
  return (
    <section className="panel account-panel">
      <h3 className="panel-title"><Icon name="user" /> 계정</h3>
      <div className="account-row">
        <span className="avatar avatar-lg">{account.user.name.slice(0, 1)}</span>
        <div className="account-who">
          <b>{account.user.name}</b>
          <span>@{account.user.username}</span>
        </div>
      </div>
      <p className={`sync-line sync-${account.expired ? 'error' : st.phase}`}><span className="sync-dot" />{label}</p>
      <div className="row-gap">
        {account.expired
          ? <Link className="btn btn-primary" to="/app/login">다시 로그인</Link>
          : <button className="btn btn-soft" onClick={sync} disabled={st.phase === 'syncing'}>지금 동기화</button>}
        <button className="btn btn-ghost" onClick={logout}>로그아웃</button>
      </div>
    </section>
  );
}
