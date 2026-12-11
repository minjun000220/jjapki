// 사진 속 단어장을 글자로 읽어(OCR) "단어 - 뜻" 쌍으로 정리
// tesseract.js 를 처음 쓸 때만 내려받아 브라우저 안에서 처리합니다 (사진은 서버로 보내지 않음).

let workerPromise = null;

export async function recognizeImage(file, onProgress = () => {}) {
  const { createWorker } = await import('tesseract.js');
  if (!workerPromise) {
    workerPromise = createWorker(['eng', 'kor'], 1, {
      logger: (m) => {
        if (m.status === 'recognizing text') onProgress({ stage: '글자 읽는 중', progress: m.progress });
        else if (m.status) onProgress({ stage: m.status.includes('load') ? '인식 엔진 준비 중 (처음 한 번만)' : '준비 중', progress: m.progress || 0 });
      },
    });
  }
  const worker = await workerPromise;
  const image = await downscale(file);
  const { data } = await worker.recognize(image);
  return data.text || '';
}

/** Big phone photos are slow to OCR; shrink to ~2000px and boost contrast. */
async function downscale(file) {
  const bmp = await createImageBitmap(file);
  const max = 2200;
  const scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bmp.width * scale);
  canvas.height = Math.round(bmp.height * scale);
  const ctx = canvas.getContext('2d');
  ctx.filter = 'grayscale(1) contrast(1.35)';
  ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  return canvas;
}

const POS_RE = /^(n|v|vt|vi|adj|a|adv|ad|prep|conj|pron|phr|명|동|형|부)\s*\.?\s*/i;
const HANGUL = /[가-힣]/;

function clean(s) {
  return s.replace(/[|_©®•·∙●○◦▪■□►▶]+/g, ' ').replace(/\s+/g, ' ').trim();
}

/**
 * Parse OCR text into [{ word, pos, meaning }].
 * Handles "1. apply v. 지원하다", "apply : 지원하다", "apply 지원하다",
 * and English on one line with the Korean meaning on the next line.
 */
export function parseVocab(text) {
  const lines = text.split(/\r?\n/).map(clean).filter(Boolean);
  const out = [];
  let pendingWord = null;
  for (let raw of lines) {
    raw = raw.replace(/^[\[(]?\d{1,4}[\])\].,:]?\s*/, '').replace(/^[□☐✓✔-]\s*/, '');
    let lead = '';
    const lp = raw.match(/^(n|v|adj|adv|prep|conj)\.\s+(?=[A-Za-z])/i);
    if (lp) { lead = lp[1]; raw = raw.slice(lp[0].length); }
    const m = raw.match(/^([A-Za-z][A-Za-z'’\- ]*[A-Za-z]|[A-Za-z])\.?\s*(?:[:：=\-–—~]\s*)?(.*)$/);
    if (m) {
      let word = m[1].trim();
      let rest = m[2].trim();
      let pos = lead;
      const tail = word.match(/\s+(n|v|vt|vi|adj|adv|prep|conj|pron|phr)$/i);
      if (tail) { pos = tail[1]; word = word.slice(0, tail.index).trim(); }
      const pm = rest.match(POS_RE);
      if (pm) { pos = pm[1].toLowerCase(); rest = rest.slice(pm[0].length); }
      if (HANGUL.test(rest)) {
        const meaning = rest.replace(/^[^가-힣(~]+/, '').trim();
        out.push({ word, pos: normalizePos(pos), meaning });
        pendingWord = null;
        continue;
      }
      if (!rest || rest.length < 3) { pendingWord = { word, pos: normalizePos(pos) }; continue; }
      pendingWord = null;
      continue;
    }
    if (pendingWord && HANGUL.test(raw)) {
      let pos = pendingWord.pos;
      let meaning = raw;
      const pm = meaning.match(POS_RE);
      if (pm) { pos = normalizePos(pm[1]); meaning = meaning.slice(pm[0].length); }
      out.push({ word: pendingWord.word, pos, meaning: meaning.trim() });
      pendingWord = null;
    }
  }
  // remove obvious junk & duplicates
  const seen = new Set();
  return out.filter((w) => {
    const k = w.word.toLowerCase();
    if (w.word.length < 2 || !w.meaning || seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

function normalizePos(p) {
  if (!p) return '';
  const k = p.toLowerCase();
  const map = { n: 'n.', 명: 'n.', v: 'v.', vt: 'v.', vi: 'v.', 동: 'v.', adj: 'adj.', a: 'adj.', 형: 'adj.', adv: 'adv.', ad: 'adv.', 부: 'adv.', prep: 'prep.', conj: 'conj.', pron: 'pron.', phr: 'phr.' };
  return map[k] || `${k}.`;
}
