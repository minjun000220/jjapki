// In-app replacement for window.confirm / prompt, so dialogs are in Korean and
// match the theme (native WebView dialogs show English "OK / Cancel").
import { useEffect, useRef, useState } from 'react';
import Modal from './Modal.jsx';

let show = null;

/** ask({ title, message, ok, cancel, danger, input }) → Promise<boolean | string | null> */
export function ask(opts) {
  return new Promise((resolve) => {
    if (!show) { resolve(opts.input !== undefined ? null : false); return; }
    show({ ...opts, resolve });
  });
}
export const confirmAsk = (message, opts = {}) => ask({ message, ...opts });

export default function DialogHost() {
  const [d, setD] = useState(null);
  const [value, setValue] = useState('');
  const inputRef = useRef(null);
  useEffect(() => { show = (o) => { setValue(o.input ?? ''); setD(o); }; return () => { show = null; }; }, []);
  useEffect(() => { if (d?.input !== undefined) setTimeout(() => inputRef.current?.select(), 30); }, [d]);
  if (!d) return null;
  const isInput = d.input !== undefined;
  const done = (ok) => { setD(null); d.resolve(isInput ? (ok ? value : null) : ok); };
  return (
    <Modal
      title={d.title || (isInput ? '입력' : '확인')}
      onClose={() => done(false)}
      footer={(
        <>
          <button className="btn btn-ghost" onClick={() => done(false)}>{d.cancel || '취소'}</button>
          <button className={`btn ${d.danger ? 'btn-danger' : 'btn-primary'}`} onClick={() => done(true)}>{d.ok || (d.danger ? '지우기' : '확인')}</button>
        </>
      )}
    >
      {d.message && <p className="dialog-msg">{d.message}</p>}
      {isInput && (
        <input ref={inputRef} className="dialog-input" value={value} onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') done(true); }} />
      )}
    </Modal>
  );
}
