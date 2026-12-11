// Card template rendering compatible with Anki's {{Field}} syntax
// (conditionals, {{FrontSide}}, cloze, hint, text, type filters).

const BASE_CSS = `.card {
  font-family: inherit;
  font-size: 22px;
  text-align: center;
  color: inherit;
  background: transparent;
}`;

export const STOCK_NOTETYPES = [
  {
    id: 'basic',
    name: '기본',
    kind: 'normal',
    fields: ['앞면', '뒷면'],
    templates: [{ name: '카드 1', qfmt: '{{앞면}}', afmt: '{{FrontSide}}\n\n<hr id=answer>\n\n{{뒷면}}' }],
    css: BASE_CSS,
    stock: true,
  },
  {
    id: 'reverse',
    name: '기본 (앞뒤 모두)',
    kind: 'normal',
    fields: ['앞면', '뒷면'],
    templates: [
      { name: '카드 1', qfmt: '{{앞면}}', afmt: '{{FrontSide}}\n\n<hr id=answer>\n\n{{뒷면}}' },
      { name: '카드 2', qfmt: '{{뒷면}}', afmt: '{{FrontSide}}\n\n<hr id=answer>\n\n{{앞면}}' },
    ],
    css: BASE_CSS,
    stock: true,
  },
  {
    id: 'optreverse',
    name: '기본 (선택적 뒤집기)',
    kind: 'normal',
    fields: ['앞면', '뒷면', '뒤집기'],
    templates: [
      { name: '카드 1', qfmt: '{{앞면}}', afmt: '{{FrontSide}}\n\n<hr id=answer>\n\n{{뒷면}}' },
      { name: '카드 2', qfmt: '{{#뒤집기}}{{뒷면}}{{/뒤집기}}', afmt: '{{FrontSide}}\n\n<hr id=answer>\n\n{{앞면}}' },
    ],
    css: BASE_CSS,
    stock: true,
  },
  {
    id: 'toeic',
    name: '영단어',
    kind: 'normal',
    fields: ['단어', '뜻', '품사', '예문'],
    templates: [
      {
        name: '단어 → 뜻',
        qfmt: '<div class="word">{{단어}}</div>\n{{#품사}}<div class="pos">{{품사}}</div>{{/품사}}',
        afmt: '{{FrontSide}}\n\n<hr id=answer>\n\n<div class="meaning">{{뜻}}</div>\n{{#예문}}<div class="example">{{예문}}</div>{{/예문}}',
      },
    ],
    css: BASE_CSS + `
.word { font-size: 1.6em; font-weight: 700; letter-spacing: -0.01em; }
.pos { margin-top: .5em; display: inline-block; font-size: .55em; padding: .2em .7em; border-radius: 999px; background: var(--accent-soft, #eef); color: var(--accent-strong, #44c); font-weight: 600; }
.meaning { font-size: 1.05em; font-weight: 600; }
.example { margin-top: .8em; font-size: .7em; opacity: .75; font-style: italic; }`,
    stock: true,
  },
  {
    id: 'cloze',
    name: '빈칸 (클로즈)',
    kind: 'cloze',
    fields: ['본문', '추가 정보'],
    templates: [{ name: '빈칸', qfmt: '{{cloze:본문}}', afmt: '{{cloze:본문}}<br>\n{{추가 정보}}' }],
    css: BASE_CSS + `\n.cloze { font-weight: 700; color: var(--accent, #4f6bed); }`,
    stock: true,
  },
];

export function stripHtml(html) {
  if (!html) return '';
  return String(html)
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/\[sound:[^\]]+\]/g, '')
    .trim();
}

function isEmptyField(v) {
  return !stripHtml(v) && !/<img/i.test(v || '');
}

const CLOZE_RE = /\{\{c(\d+)::([\s\S]*?)(?:::([\s\S]*?))?\}\}/g;

export function clozeNumbers(text) {
  const nums = new Set();
  for (const m of String(text || '').matchAll(CLOZE_RE)) nums.add(parseInt(m[1], 10));
  return [...nums].sort((a, b) => a - b);
}

function renderCloze(text, ord, side) {
  const active = ord + 1;
  let hasActive = false;
  let out = text;
  // repeat to handle simple nesting from the inside out
  for (let i = 0; i < 5; i++) {
    const next = out.replace(/\{\{c(\d+)::((?:(?!\{\{c\d+::)[\s\S])*?)(?:::((?:(?!\{\{c\d+::)[\s\S])*?))?\}\}/g, (_, n, body, hint) => {
      if (parseInt(n, 10) === active) {
        hasActive = true;
        if (side === 'q') return `<span class="cloze" data-cloze="1">[${hint ? escapeHtml(hint) : '...'}]</span>`;
        return `<span class="cloze">${body}</span>`;
      }
      return body;
    });
    if (next === out) break;
    out = next;
  }
  return hasActive ? out : '';
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
}

function applyFilters(value, filters, ctx) {
  let v = value ?? '';
  for (const f of filters.slice().reverse()) {
    const name = f.toLowerCase();
    if (name === 'cloze') v = renderCloze(v, ctx.ord, ctx.side);
    else if (name === 'text') v = escapeHtml(stripHtml(v));
    else if (name === 'hint') {
      if (!isEmptyField(v)) {
        const id = `h${Math.random().toString(36).slice(2, 8)}`;
        v = `<details class="hint" id="${id}"><summary>힌트</summary>${v}</details>`;
      }
    } else if (name === 'type') v = '';
    else if (name === 'kana') v = v.replace(/ ?([^ >]+?)\[(.+?)\]/g, '$2');
    else if (name === 'kanji') v = v.replace(/ ?([^ >]+?)\[(.+?)\]/g, '$1');
    else if (name === 'furigana') v = v.replace(/ ?([^ >]+?)\[(.+?)\]/g, '<ruby><rb>$1</rb><rt>$2</rt></ruby>');
    else if (name.startsWith('tts')) v = '';
  }
  return v;
}

/**
 * Render a template string.
 * ctx: { fields: {name: value}, ord, side: 'q'|'a', frontSide, tags, deck, cardName }
 */
export function renderTemplate(tmpl, ctx) {
  let src = String(tmpl || '');
  const lookup = (name) => {
    const n = name.trim();
    if (n === 'FrontSide') return ctx.frontSide || '';
    if (n === 'Tags') return (ctx.tags || []).join(' ');
    if (n === 'Deck') return ctx.deck || '';
    if (n === 'Subdeck') return (ctx.deck || '').split('::').pop();
    if (n === 'Card') return ctx.cardName || '';
    if (n === 'Type') return ctx.notetypeName || '';
    return ctx.fields[n];
  };
  // conditionals (innermost first, repeat)
  for (let i = 0; i < 20; i++) {
    const next = src.replace(/\{\{([#^])\s*([^}]+?)\s*\}\}((?:(?!\{\{[#^])[\s\S])*?)\{\{\/\s*\2\s*\}\}/g, (_, kind, name, body) => {
      const val = lookup(name);
      const empty = name.includes(':') ? false : isEmptyField(val);
      return (kind === '#' ? !empty : empty) ? body : '';
    });
    if (next === src) break;
    src = next;
  }
  return src.replace(/\{\{\s*([^{}]+?)\s*\}\}/g, (whole, expr) => {
    if (expr.startsWith('!')) return '';
    const parts = expr.split(':');
    const name = parts.pop();
    const val = lookup(name);
    if (val === undefined) return parts.length ? '' : `<span class="missing">{{${escapeHtml(name)}}}</span>`;
    return applyFilters(val, parts, ctx);
  });
}

function fieldMap(notetype, fields) {
  const map = {};
  notetype.fields.forEach((f, i) => { map[f] = fields[i] ?? ''; });
  return map;
}

/** Which card ordinals a note should generate. */
export function cardOrdsForNote(notetype, fields) {
  if (!notetype) return [];
  const map = fieldMap(notetype, fields);
  if (notetype.kind === 'cloze') {
    const tmpl = notetype.templates[0]?.qfmt || '';
    const clozeFields = [...tmpl.matchAll(/\{\{[^}]*cloze:([^}]+)\}\}/g)].map((m) => m[1].trim());
    const nums = new Set();
    for (const f of clozeFields.length ? clozeFields : notetype.fields) for (const n of clozeNumbers(map[f])) nums.add(n);
    return [...nums].map((n) => n - 1);
  }
  const emptyMap = Object.fromEntries(notetype.fields.map((f) => [f, '']));
  const ords = [];
  notetype.templates.forEach((t, ord) => {
    const full = stripHtml(renderTemplate(t.qfmt, { fields: map, ord, side: 'q' }).replace(/<span class="missing">.*?<\/span>/g, ''));
    const empty = stripHtml(renderTemplate(t.qfmt, { fields: emptyMap, ord, side: 'q' }).replace(/<span class="missing">.*?<\/span>/g, ''));
    const hasImg = /<img/i.test(renderTemplate(t.qfmt, { fields: map, ord, side: 'q' }));
    if ((full && full !== empty) || hasImg) ords.push(ord);
  });
  return ords;
}

/** Render a card's question and answer HTML. */
export function renderCard(note, notetype, card, extra = {}) {
  const fields = fieldMap(notetype, note.fields);
  const tmpl = notetype.kind === 'cloze' ? notetype.templates[0] : notetype.templates[card.ord] || notetype.templates[0];
  const base = { fields, ord: card.ord, tags: note.tags, deck: extra.deck, cardName: tmpl?.name, notetypeName: notetype.name };
  const q = renderTemplate(tmpl?.qfmt, { ...base, side: 'q' });
  const a = renderTemplate(tmpl?.afmt, { ...base, side: 'a', frontSide: q });
  return { q, a, css: notetype.css || BASE_CSS };
}

/** Short plain-text preview of a card (used by the browser). */
export function cardPreview(note, notetype, card) {
  try {
    const { q } = renderCard(note, notetype, card);
    return stripHtml(q).replace(/\s+/g, ' ').slice(0, 160) || stripHtml(note.fields[0]).slice(0, 160);
  } catch {
    return stripHtml(note.fields[0]).slice(0, 160);
  }
}
