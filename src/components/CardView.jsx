import { useEffect, useRef } from 'react';
import DOMPurify from 'dompurify';
import { useCollection } from '../lib/store.jsx';

const urlCache = new Map();

async function mediaUrl(db, name) {
  const key = `${db.name}/${name}`;
  if (urlCache.has(key)) return urlCache.get(key);
  const row = await db.media.get(name);
  const url = row ? URL.createObjectURL(row.blob) : null;
  urlCache.set(key, url);
  return url;
}

const HOST_CSS = `
:host { display: block; color: var(--text); font-family: var(--font); }
.card { font-size: var(--card-size) !important; line-height: 1.55; word-break: keep-all; overflow-wrap: anywhere; }
.card img { max-width: 100%; height: auto; border-radius: 10px; }
hr#answer { border: 0; height: 1px; background: var(--line); margin: 1.1em auto; width: 60%; }
.cloze { color: var(--accent-strong) !important; font-weight: 700; }
.missing { color: var(--again); font-size: .6em; }
audio { width: 100%; max-width: 320px; margin: .4em auto; display: block; }
details.hint { font-size: .7em; color: var(--muted); }
table { margin: 0 auto; border-collapse: collapse; }
td, th { padding: .2em .5em; }
a { color: var(--accent-strong); }
`;

/** Renders note HTML inside a shadow root so imported deck CSS can't leak into the app. */
export default function CardView({ html, css = '', className = '' }) {
  const ref = useRef(null);
  const { db } = useCollection();

  useEffect(() => {
    const host = ref.current;
    if (!host) return;
    const root = host.shadowRoot || host.attachShadow({ mode: 'open' });
    const withSound = String(html || '').replace(/\[sound:([^\]]+)\]/g, (_, f) => `<audio controls preload="none" data-media="${f}"></audio>`);
    const clean = DOMPurify.sanitize(withSound, { ADD_TAGS: ['audio', 'source', 'ruby', 'rt', 'rb', 'details', 'summary'], ADD_ATTR: ['data-media', 'controls', 'preload'], FORBID_TAGS: ['script', 'iframe', 'object', 'embed', 'form'] });
    const safeCss = String(css).replace(/@import[^;]+;/g, '');
    root.innerHTML = `<style>${HOST_CSS}\n${safeCss}</style><div class="card">${clean}</div>`;
    let alive = true;
    root.querySelectorAll('img[src], [data-media]').forEach(async (el) => {
      const name = el.getAttribute('data-media') || el.getAttribute('src');
      if (!name || /^(https?:|data:|blob:)/.test(name)) return;
      const url = await mediaUrl(db, decodeURIComponent(name));
      if (!alive || !url) return;
      if (el.tagName === 'AUDIO') el.src = url;
      else el.src = url;
    });
    return () => { alive = false; };
  }, [html, css, db]);

  return <div ref={ref} className={`card-view ${className}`} />;
}
