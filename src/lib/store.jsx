import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { openCollection, ensureCollection, currentProfileId, setCurrentProfile, listProfiles } from './db.js';
import { loadTheme, saveTheme, applyTheme } from './theme.js';
import { installToeicDeck } from './toeic.js';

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
  const notify = useCallback((msg, kind = 'ok') => {
    setToast({ msg, kind, id: Date.now() });
  }, []);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 2600);
    return () => clearTimeout(t);
  }, [toast]);

  const value = { db, ready, version, bump, theme, setTheme, profileId, profiles, setProfiles, switchProfile, notify, toast };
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
