// Account (login) state. Each local profile can be signed in to one account;
// that profile's cards then sync with the account on every device.
import { api } from './api.js';

const key = (pid) => `jjapki.account.${pid}`;
const listeners = new Set();

export function getAccount(pid) {
  try { return JSON.parse(localStorage.getItem(key(pid)) || 'null'); } catch { return null; }
}
export function setAccount(pid, acc) {
  if (acc) localStorage.setItem(key(pid), JSON.stringify(acc));
  else localStorage.removeItem(key(pid));
  listeners.forEach((fn) => fn());
}
export function updateAccount(pid, patch) {
  const acc = getAccount(pid);
  if (acc) setAccount(pid, { ...acc, ...patch });
}
export const onAccountChange = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };

const newDevice = () => Array.from(crypto.getRandomValues(new Uint8Array(9)), (b) => b.toString(16).padStart(2, '0')).join('');

/** Signs in (or signs up). Keeps sync progress when the same account signs in again on this profile. */
export async function signIn(pid, { action, username, password, name }) {
  const res = await api('/api/auth', { method: 'POST', body: { action, username, password, name } });
  const prev = getAccount(pid) || JSON.parse(localStorage.getItem(`${key(pid)}.last`) || 'null');
  const same = prev?.user?.id === res.user.id;
  setAccount(pid, {
    token: res.token,
    user: res.user,
    device: same && prev.device ? prev.device : newDevice(),
    cursor: same ? prev.cursor ?? 0 : 0,
    epoch: same ? prev.epoch ?? null : null,
    lastSync: same ? prev.lastSync ?? null : null,
  });
  return res.user;
}

export function signOut(pid) {
  const acc = getAccount(pid);
  if (acc) localStorage.setItem(`${key(pid)}.last`, JSON.stringify({ ...acc, token: null }));
  setAccount(pid, null);
}
