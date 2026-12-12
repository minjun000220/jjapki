import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import Icon from '../components/Icon.jsx';
import { useCollection } from '../lib/store.jsx';
import { signIn } from '../lib/account.js';
import { apiBase, resetServerInfo, serverInfo } from '../lib/api.js';
import { listProfiles, saveProfiles } from '../lib/db.js';
import { loadAiSettings, saveAiSettings } from '../lib/summarize.js';

export default function Login() {
  const { profileId, setProfiles, notify, account } = useCollection();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [mode, setMode] = useState(params.get('mode') === 'signup' ? 'signup' : 'login');
  const [username, setUsername] = useState(account?.user?.username || '');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [server, setServer] = useState(() => loadAiSettings().serverUrl);
  const [info, setInfo] = useState(null);
  const needServer = apiBase() == null;
  const back = params.get('next') || '/app';

  useEffect(() => { if (!needServer) serverInfo().then(setInfo); }, [needServer]);

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    if (needServer || server !== loadAiSettings().serverUrl) {
      if (!/^https?:\/\/.+/.test(server.trim())) { setError('서버 주소를 https:// 로 시작하게 적어 주세요.'); return; }
      saveAiSettings({ ...loadAiSettings(), serverUrl: server });
      resetServerInfo();
    }
    setBusy(true);
    try {
      const user = await signIn(profileId, { action: mode, username, password, name });
      saveProfiles(listProfiles().map((p) => (p.id === profileId ? { ...p, name: user.name } : p)));
      setProfiles(listProfiles());
      notify(mode === 'signup' ? `${user.name}님, 가입했어요` : `${user.name}님, 반가워요`);
      navigate(back, { replace: true });
    } catch (err) {
      setError(err.message || '로그인하지 못했어요.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="auth-page">
      <Link to="/app" className="brand auth-brand"><img src="/logo.svg" alt="" width="30" height="30" /><span>jjapki</span></Link>
      <form className="auth-card panel" onSubmit={submit}>
        <h1>{mode === 'signup' ? '계정 만들기' : '로그인'}</h1>
        <p className="help">로그인하면 휴대폰·아이폰·웹에서 같은 카드와 복습 기록을 이어서 쓰고, AI 요약도 쓸 수 있어요.</p>
        <div className="segmented auth-seg" role="tablist">
          <button type="button" className={mode === 'login' ? 'on' : ''} onClick={() => { setMode('login'); setError(''); }}>로그인</button>
          <button type="button" className={mode === 'signup' ? 'on' : ''} onClick={() => { setMode('signup'); setError(''); }}>회원가입</button>
        </div>

        {info && !info.auth && !info.error && <SetupNote info={info} />}

        {(needServer || server) && (
          <label className="field"><span>서버 주소</span>
            <input value={server} onChange={(e) => setServer(e.target.value)} placeholder="https://jjapki.vercel.app" inputMode="url" autoCapitalize="off" spellCheck={false} />
          </label>
        )}
        {mode === 'signup' && (
          <label className="field"><span>이름</span>
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="예: 민준" maxLength={20} autoComplete="name" />
          </label>
        )}
        <label className="field"><span>아이디</span>
          <input value={username} onChange={(e) => setUsername(e.target.value.toLowerCase())} placeholder="영어 소문자·숫자 4~20자" autoCapitalize="off" autoCorrect="off" spellCheck={false} autoComplete="username" />
        </label>
        <label className="field"><span>비밀번호</span>
          <div className="row-gap">
            <input type={show ? 'text' : 'password'} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="6자 이상" autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} />
            <button type="button" className="icon-btn" onClick={() => setShow((v) => !v)} aria-label="비밀번호 보기"><Icon name="eye" size={18} /></button>
          </div>
        </label>
        {error && <p className="form-error">{error}</p>}
        <button className="btn btn-primary btn-lg auth-submit" disabled={busy}>
          {busy ? <span className="spinner spinner-sm" /> : null}{mode === 'signup' ? '가입하고 시작하기' : '로그인'}
        </button>
        <Link to="/app" className="link-btn auth-skip">로그인 없이 이 기기에서만 쓰기</Link>
      </form>
    </div>
  );
}

function SetupNote({ info }) {
  const miss = info.missing || [];
  return (
    <div className="form-note">
      <b>이 서버는 아직 로그인 기능이 꺼져 있어요.</b>
      <ul>
        {miss.includes('AUTH_SECRET') && <li>Vercel 환경 변수에 <code>AUTH_SECRET</code> 이 안 보여요. Production 에 체크했는지 확인하고 다시 배포(Redeploy)하세요.</li>}
        {miss.includes('REDIS') && (
          <li>
            Redis 연결 정보가 안 보여요. Storage 에서 만든 Redis 를 이 프로젝트에 <b>Connect</b> 하고 다시 배포하세요.
            {info.redisVars?.length > 0 && <> (보이는 변수: {info.redisVars.join(', ')})</>}
          </li>
        )}
        {miss.includes('REDIS_CONNECT') && <li>Redis 에 연결하지 못했어요: {info.redisError}</li>}
      </ul>
    </div>
  );
}
