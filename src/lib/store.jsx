import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { openCollection, ensureCollection, currentProfileId, setCurrentProfile, listProfiles } from './db.js';
import { loadTheme, saveTheme, applyTheme } from './theme.js';
import { installToeicDeck } from './toeic.js';
import { getAccount, onAccountChange } from './account.js';
import { syncNow, onLocalChange } from './sync.js';
import { ask } from '../components/Dialog.jsx';

const chooseFirstSync = () => ask({
  title: '이 기기에도 카드가 있어요',
  message: '계정에 저장된 카드와 이 기기의 카드가 서로 달라요.\n\n· 계정 것으로 바꾸기: 이 기기의 카드·기록을 지우고 계정 것을 받아요.\n· 둘 다 합치기: 양쪽 카드를 모두 남겨요. 같은 덱이 두 번 보일 수 있어요.',
  buttons: [
    { label: '나중에', value: null },
    { label: '둘 다 합치기', value: 'merge' },
    { label: '계정 것으로 바꾸기', value: 'server', primary: true },
  ],
});

const Ctx = createContext(null);

export function CollectionProvider({ children }) {
  const [profileId, setProfileId] = useState(currentProfileId);
  const [profiles, setProfiles] = useState(listProfiles);
  const [theme, setThemeState] = useState(() => loadTheme(profileId));
  const [ready, setReady] = useState(false);
  const [version, setVersion] = useState(0);
  const [toast, setToast] = useState(null);
  const db = useMemo(() => openCollection(profileId), [profileId]);

  useEffect(() => {
    let alive = true;
    setReady(false);
    (async () => {
      const fresh = await ensureCollection(db);
      if (fresh) await installToeicDeck(db);
      if (alive) { setReady(true); setVersion((v) => v + 1); }
    })().catch((e) => { console.error(e); if (alive) setReady(true); });
    return () => { alive = false; };
  }, [db]);

  useEffect(() => {
    applyTheme(theme);
    if (theme.mode !== 'system') return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const fn = () => applyTheme(theme);
    mq.addEventListener('change', fn);
    return () => mq.removeEventListener('change', fn);
  }, [theme]);

  const setTheme = useCallback((t) => {
    setThemeState((prev) => {
      const next = typeof t === 'function' ? t(prev) : t;
      saveTheme(next, profileId);
      return next;
    });
  }, [profileId]);

  const switchProfile = useCallback((id) => {
    setCurrentProfile(id);
    setProfileId(id);
    setThemeState(loadTheme(id));
    setProfiles(listProfiles());
  }, []);

  const bump = useCallback(() => setVersion((v) => v + 1), []);

  // ---- account sync: on start, after local edits (debounced), on focus, every 2 minutes
  const [account, setAccountState] = useState(() => getAccount(profileId));
  useEffect(() => { setAccountState(getAccount(profileId)); return onAccountChange(() => setAccountState(getAccount(profileId))); }, [profileId]);
  const loggedIn = !!account?.token;
  const sync = useCallback(async () => {
    if (!getAccount(profileId)?.token) return;
    const changed = await syncNow(db, profileId, { chooseFirstSync });
    if (changed) bump();
  }, [db, profileId, bump]);
  useEffect(() => {
    if (!ready || !loggedIn) return;
    sync();
    let timer = null;
    const soon = () => { clearTimeout(timer); timer = setTimeout(sync, 4000); };
    const offLocal = onLocalChange((pid) => pid === profileId && soon());
    const onVisible = () => document.visibilityState === 'visible' && sync();
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('online', sync);
    const iv = setInterval(() => document.visibilityState === 'visible' && sync(), 120000);
    return () => { offLocal(); clearTimeout(timer); clearInterval(iv); document.removeEventListener('visibilitychange', onVisible); window.removeEventListener('online', sync); };
  }, [ready, loggedIn, sync, profileId]);
  const notify = useCallback((msg, kind = 'ok') => {
    setToast({ msg, kind, id: Date.now() });
  }, []);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 2600);
    return () => clearTimeout(t);
  }, [toast]);

  const value = { db, ready, version, bump, theme, setTheme, profileId, profiles, setProfiles, switchProfile, notify, toast, account, sync };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useCollection = () => useContext(Ctx);

/** Run an async loader whenever the collection changes. */
export function useLoad(fn, deps = []) {
  const { db, version, ready } = useCollection();
  const [state, setState] = useState({ data: null, loading: true });
  useEffect(() => {
    if (!ready) return;
    let alive = true;
    fn(db).then((data) => alive && setState({ data, loading: false })).catch((e) => { console.error(e); alive && setState({ data: null, loading: false, error: e }); });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [db, version, ready, ...deps]);
  return state;
}
