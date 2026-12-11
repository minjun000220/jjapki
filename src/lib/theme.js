// Per-profile appearance: every person picks their own colours.
import { currentProfileId } from './db.js';
import { syncStatusBar } from './native.js';

export const ACCENT_PRESETS = [
  { name: '인디고', value: '#5b5bd6' },
  { name: '바다', value: '#0b84d8' },
  { name: '민트', value: '#12a594' },
  { name: '숲', value: '#3e8e41' },
  { name: '머스터드', value: '#c98a00' },
  { name: '코랄', value: '#e5484d' },
  { name: '벚꽃', value: '#d6409f' },
  { name: '라벤더', value: '#8e4ec6' },
  { name: '먹', value: '#2b2b2b' },
];

export const SURFACES = [
  { id: 'paper', name: '종이', light: '#f7f5f0', dark: '#151515' },
  { id: 'plain', name: '흰색', light: '#ffffff', dark: '#0f1012' },
  { id: 'tinted', name: '강조색 물들임', light: null, dark: null },
  { id: 'slate', name: '슬레이트', light: '#f1f3f6', dark: '#11151b' },
];

export const FONTS = [
  { id: 'sans', name: '고딕', stack: '"Pretendard Variable", Pretendard, -apple-system, BlinkMacSystemFont, "Apple SD Gothic Neo", "Noto Sans KR", "Segoe UI", sans-serif' },
  { id: 'serif', name: '명조', stack: '"Noto Serif KR", "Nanum Myeongjo", "Apple Myungjo", Georgia, serif' },
  { id: 'rounded', name: '둥근', stack: '"SF Pro Rounded", "Nunito", "Apple SD Gothic Neo", "Noto Sans KR", system-ui, sans-serif' },
  { id: 'mono', name: '고정폭', stack: '"JetBrains Mono", "D2Coding", ui-monospace, SFMono-Regular, Menlo, monospace' },
];

export const DEFAULT_THEME = {
  mode: 'system',
  accent: '#5b5bd6',
  surface: 'paper',
  font: 'sans',
  radius: 14,
  cardSize: 26,
  rating: { again: '#e5484d', hard: '#f5a524', good: '#30a46c', easy: '#0b84d8' },
};

const key = (pid) => `jjapki.theme.${pid}`;

export function loadTheme(pid = currentProfileId()) {
  try {
    const t = JSON.parse(localStorage.getItem(key(pid)) || 'null');
    if (t) return { ...DEFAULT_THEME, ...t, rating: { ...DEFAULT_THEME.rating, ...(t.rating || {}) } };
  } catch {}
  return { ...DEFAULT_THEME, rating: { ...DEFAULT_THEME.rating } };
}

export function saveTheme(theme, pid = currentProfileId()) {
  localStorage.setItem(key(pid), JSON.stringify(theme));
}

function hexToRgb(hex) {
  let h = String(hex || '').replace('#', '');
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  const n = parseInt(h, 16);
  if (Number.isNaN(n)) return [91, 91, 214];
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function luminance([r, g, b]) {
  const f = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}
export function readableOn(hex) {
  return luminance(hexToRgb(hex)) > 0.45 ? '#111111' : '#ffffff';
}
function mix(hexA, hexB, t) {
  const a = hexToRgb(hexA), b = hexToRgb(hexB);
  const c = a.map((v, i) => Math.round(v * (1 - t) + b[i] * t));
  return '#' + c.map((v) => v.toString(16).padStart(2, '0')).join('');
}

export function isDark(theme) {
  if (theme.mode === 'dark') return true;
  if (theme.mode === 'light') return false;
  return typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches;
}

export function applyTheme(theme, el = document.documentElement) {
  const dark = isDark(theme);
  const surface = SURFACES.find((s) => s.id === theme.surface) || SURFACES[0];
  const bg = surface.id === 'tinted' ? (dark ? mix('#0e0e10', theme.accent, 0.12) : mix('#ffffff', theme.accent, 0.06)) : dark ? surface.dark : surface.light;
  const font = FONTS.find((f) => f.id === theme.font) || FONTS[0];
  const vars = {
    '--accent': theme.accent,
    '--accent-ink': readableOn(theme.accent),
    '--accent-soft': mix(bg, theme.accent, dark ? 0.22 : 0.12),
    '--accent-strong': dark ? mix(theme.accent, '#ffffff', 0.25) : mix(theme.accent, '#000000', 0.15),
    '--bg': bg,
    '--panel': dark ? mix(bg, '#ffffff', 0.05) : mix(bg, '#ffffff', 0.7),
    '--panel-2': dark ? mix(bg, '#ffffff', 0.09) : mix(bg, '#000000', 0.035),
    '--line': dark ? 'rgba(255,255,255,0.09)' : 'rgba(17,17,17,0.08)',
    '--text': dark ? '#ececec' : '#18181b',
    '--muted': dark ? '#9a9aa2' : '#6b6b73',
    '--radius': `${theme.radius}px`,
    '--font': font.stack,
    '--card-size': `${theme.cardSize}px`,
    '--again': theme.rating.again,
    '--hard': theme.rating.hard,
    '--good': theme.rating.good,
    '--easy': theme.rating.easy,
    '--again-ink': readableOn(theme.rating.again),
    '--hard-ink': readableOn(theme.rating.hard),
    '--good-ink': readableOn(theme.rating.good),
    '--easy-ink': readableOn(theme.rating.easy),
    '--shadow': dark ? '0 1px 0 rgba(255,255,255,0.04) inset, 0 12px 40px rgba(0,0,0,0.45)' : '0 1px 2px rgba(17,17,17,0.04), 0 12px 40px rgba(17,17,17,0.07)',
  };
  for (const [k, v] of Object.entries(vars)) el.style.setProperty(k, v);
  el.dataset.theme = dark ? 'dark' : 'light';
  el.style.colorScheme = dark ? 'dark' : 'light';
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', bg);
  syncStatusBar(dark, bg);
}
