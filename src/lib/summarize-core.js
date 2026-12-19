// Shared by the browser (own API key) and the Vercel function (server key).
// Builds the Claude request that turns a photo of a textbook page into
// a structured summary + flashcards, and validates what comes back.

export const MODEL = 'claude-opus-5-5';

export const SUMMARY_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['title', 'subject', 'sections', 'terms', 'cards'],
  properties: {
    title: { type: 'string', description: '이 페이지의 핵심 주제 (짧게)' },
    subject: { type: 'string', description: '과목/분야 (예: 생명과학, 경제학, 한국사)' },
    sections: {
      type: 'array',
      description: '개념별로 묶은 요약. 각 point 는 한 문장.',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['heading', 'points'],
        properties: {
          heading: { type: 'string' },
          points: { type: 'array', items: { type: 'string' } },
        },
      },
    },
    terms: {
      type: 'array',
      description: '꼭 알아야 할 용어와 정의',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['term', 'definition'],
        properties: { term: { type: 'string' }, definition: { type: 'string' } },
      },
    },
    cards: {
      type: 'array',
      description: '암기 카드',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['kind', 'front', 'back'],
        properties: {
          kind: { type: 'string', enum: ['qa', 'cloze'] },
          front: { type: 'string' },
          back: { type: 'string' },
        },
      },
    },
  },
};

const SYSTEM = `당신은 학생이 개념서(교과서·수험서) 페이지를 공부하도록 돕는 조교입니다.
사진 속 페이지를 읽고, 시험 공부에 바로 쓸 수 있도록 요약하고 암기 카드를 만듭니다.

요약 (sections):
- 페이지의 흐름대로 개념 단위로 3~7개 묶음을 만듭니다.
- 각 point 는 정의·원리·인과·비교·공식처럼 시험에 나올 내용을 한 문장으로 씁니다. 군더더기 표현은 뺍니다.
- 그림·표·도식에 담긴 정보도 글로 옮깁니다.

용어 (terms): 페이지에 나온 핵심 용어와 그 정의.

카드 (cards): 페이지 분량에 맞게 8~20장.
- kind "qa": front 는 하나의 답만 나오는 구체적인 질문, back 은 짧은 답 (필요하면 한 줄 설명 덧붙임).
- kind "cloze": front 는 핵심 문장에서 외울 부분을 {{c1::정답}} 으로 감싼 문장 (한 카드에 빈칸 1~2개, 두 번째는 {{c2::...}}). back 은 보충 설명이나 빈 문자열.
- 한 카드에는 한 가지 사실만. "~에 대해 설명하시오" 같은 넓은 질문은 만들지 않습니다.
- 정의·용어는 qa, 원리·과정·수치가 담긴 문장은 cloze 가 잘 맞습니다.

페이지에 없는 내용을 지어내지 않습니다. 글자가 흐려 읽을 수 없는 부분은 건너뜁니다.
페이지가 한국어면 한국어로, 다른 언어면 그 언어로 쓰되 설명은 한국어로 씁니다.
사진에 공부할 내용이 없으면 title 에 그 이유를 쓰고 나머지 배열은 비웁니다.`;

const userText = (n, note) => `${n > 1 ? `개념서 ${n}쪽을 한 번에 정리해 주세요.` : '이 개념서 페이지를 정리해 주세요.'}${note ? `\n\n추가 요청: ${note}` : ''}`;

/** Claude: request body for messages.create / stream. `images` = [{ mediaType, data(base64) }] */
export function buildRequest(images, { note = '' } = {}) {
  const content = [
    ...images.map((img) => ({ type: 'image', source: { type: 'base64', media_type: img.mediaType, data: img.data } })),
    { type: 'text', text: userText(images.length, note) },
  ];
  return {
    model: MODEL,
    max_tokens: 16000,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    output_config: { effort: 'medium', format: { type: 'json_schema', schema: SUMMARY_SCHEMA } },
    system: SYSTEM,
    messages: [{ role: 'user', content }],
  };
}

/** Gemini: body for POST v1beta/models/{model}:generateContent */
export function buildGeminiRequest(images, { note = '' } = {}) {
  return {
    systemInstruction: { parts: [{ text: SYSTEM }] },
    contents: [{
      role: 'user',
      parts: [
        ...images.map((img) => ({ inlineData: { mimeType: img.mediaType, data: img.data } })),
        { text: userText(images.length, note) },
      ],
    }],
    generationConfig: { responseMimeType: 'application/json', responseJsonSchema: SUMMARY_SCHEMA, maxOutputTokens: 16000 },
  };
}

/** Gemini: generateContent response → validated summary (throws with a Korean message). */
export function parseGeminiResponse(res) {
  if (res?.promptFeedback?.blockReason) throw new Error('이 사진은 정리할 수 없다고 해요. 다른 페이지로 해 보세요.');
  const cand = res?.candidates?.[0];
  if (!cand) throw new Error('정리 결과가 비어 있어요. 다시 시도해 주세요.');
  if (cand.finishReason === 'MAX_TOKENS') throw new Error('내용이 너무 길어요. 한 번에 한 쪽씩 찍어 주세요.');
  if (cand.finishReason === 'SAFETY' || cand.finishReason === 'PROHIBITED_CONTENT') throw new Error('이 사진은 정리할 수 없다고 해요. 다른 페이지로 해 보세요.');
  const text = (cand.content?.parts || []).filter((p) => typeof p.text === 'string' && !p.thought).map((p) => p.text).join('');
  let raw;
  try { raw = JSON.parse(text.replace(/^```(?:json)?\s*|\s*```$/g, '')); } catch { throw new Error('정리 결과를 읽지 못했어요. 다시 시도해 주세요.'); }
  return normalizeSummary(raw);
}

/** OpenAI 호환 Chat Completions (레벨테스트 사이트 AI): request body */
export function buildOpenAIRequest(images, { note = '' } = {}) {
  return {
    model: 'gpt-4.1-mini',
    temperature: 0.2,
    max_tokens: 16000,
    response_format: { type: 'json_schema', json_schema: { name: 'jjapki_summary', strict: true, schema: SUMMARY_SCHEMA } },
    messages: [
      { role: 'system', content: SYSTEM },
      {
        role: 'user',
        content: [
          ...images.map((img) => ({ type: 'image_url', image_url: { url: `data:${img.mediaType};base64,${img.data}`, detail: 'high' } })),
          { type: 'text', text: userText(images.length, note) },
        ],
      },
    ],
  };
}

/** OpenAI 호환 응답 → validated summary (throws with a Korean message). */
export function parseOpenAIResponse(res) {
  const choice = res?.choices?.[0];
  if (!choice) throw new Error('정리 결과가 비어 있어요. 다시 시도해 주세요.');
  if (choice.message?.refusal) throw new Error('이 사진은 정리할 수 없다고 해요. 다른 페이지로 해 보세요.');
  if (choice.finish_reason === 'length') throw new Error('내용이 너무 길어요. 한 번에 한 쪽씩 찍어 주세요.');
  let raw;
  try { raw = JSON.parse(choice.message?.content || ''); } catch { throw new Error('정리 결과를 읽지 못했어요. 다시 시도해 주세요.'); }
  return normalizeSummary(raw);
}

const str = (v) => (typeof v === 'string' ? v.trim() : '');

/** Turns the final Message into a validated summary object (throws with a Korean message). */
export function parseResponse(message) {
  if (message.stop_reason === 'refusal') throw new Error('이 사진은 정리할 수 없다고 해요. 다른 페이지로 해 보세요.');
  if (message.stop_reason === 'max_tokens') throw new Error('내용이 너무 길어요. 한 번에 한 쪽씩 찍어 주세요.');
  const text = (message.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('');
  let raw;
  try { raw = JSON.parse(text); } catch { throw new Error('정리 결과를 읽지 못했어요. 다시 시도해 주세요.'); }
  return normalizeSummary(raw);
}

export function normalizeSummary(raw) {
  const sections = (Array.isArray(raw?.sections) ? raw.sections : [])
    .map((s) => ({ heading: str(s?.heading), points: (Array.isArray(s?.points) ? s.points : []).map(str).filter(Boolean) }))
    .filter((s) => s.heading || s.points.length);
  const terms = (Array.isArray(raw?.terms) ? raw.terms : [])
    .map((t) => ({ term: str(t?.term), definition: str(t?.definition) }))
    .filter((t) => t.term && t.definition);
  const cards = (Array.isArray(raw?.cards) ? raw.cards : [])
    .map((c) => ({ kind: c?.kind === 'cloze' && /\{\{c\d+::/.test(str(c?.front)) ? 'cloze' : 'qa', front: str(c?.front), back: str(c?.back) }))
    .filter((c) => c.front && (c.kind === 'cloze' || c.back));
  return { title: str(raw?.title) || '개념 정리', subject: str(raw?.subject), sections, terms, cards };
}
