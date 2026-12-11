import { useMemo, useState } from 'react';
import { useLoad } from '../../lib/store.jsx';
import { dayNumber, CARD_NEW, CARD_REVIEW } from '../../lib/scheduler.js';
import { deckWithChildren } from '../../lib/db.js';
import { TOEIC_LEVELS } from '../../lib/toeic.js';

export default function Stats() {
  const { data } = useLoad(async (db) => {
    const [cards, revlog, decks] = await Promise.all([db.cards.toArray(), db.revlog.toArray(), db.decks.toArray()]);
    return { cards, revlog, decks };
  });
  const [hover, setHover] = useState(null);

  const s = useMemo(() => {
    if (!data) return null;
    const today = dayNumber();
    const { cards, revlog, decks } = data;
    const byDay = new Map();
    for (const l of revlog) byDay.set(l.day, (byDay.get(l.day) || 0) + 1);
    const weeks = 26;
    const start = today - weeks * 7 + 1 - ((new Date().getDay() + 6) % 7 === 0 ? 0 : 0);
    const heat = [];
    for (let d = start; d <= today; d++) heat.push({ d, n: byDay.get(d) || 0 });
    const max = Math.max(1, ...heat.map((h) => h.n));
    const forecast = Array.from({ length: 30 }, (_, i) => ({ i, n: 0 }));
    for (const c of cards) {
      if (c.suspended || c.type !== CARD_REVIEW) continue;
      const k = Math.max(0, c.due - today);
      if (k < 30) forecast[k].n++;
    }
    const fmax = Math.max(1, ...forecast.map((f) => f.n));
    const states = { new: 0, learn: 0, young: 0, mature: 0, suspended: 0 };
    for (const c of cards) {
      if (c.suspended) states.suspended++;
      else if (c.type === CARD_NEW) states.new++;
      else if (c.type === CARD_REVIEW) c.ivl >= 21 ? states.mature++ : states.young++;
      else states.learn++;
    }
    const last30 = revlog.filter((l) => l.day > today - 30);
    const acc = last30.length ? Math.round((last30.filter((l) => l.ease > 1).length / last30.length) * 100) : null;
    const levels = TOEIC_LEVELS.map((l) => {
      const d = decks.find((x) => x.name === l.deck);
      if (!d) return null;
      const ids = new Set(deckWithChildren(decks, d.id));
      const cs = cards.filter((c) => ids.has(c.did));
      const seen = cs.filter((c) => c.type !== CARD_NEW).length;
      const mature = cs.filter((c) => c.type === CARD_REVIEW && c.ivl >= 21).length;
      return { key: l.key, total: cs.length, seen, mature };
    }).filter(Boolean);
    return { heat, max, forecast, fmax, states, total: cards.length, reviews: revlog.length, acc, levels, todayN: byDay.get(today) || 0 };
  }, [data]);

  if (!s) return <div className="loading"><span className="spinner" /></div>;
  const stTotal = Math.max(1, Object.values(s.states).reduce((a, b) => a + b, 0));
  const STATE_META = [
    ['new', '새 카드'], ['learn', '학습 중'], ['young', '복습 (3주 미만)'], ['mature', '외운 단어 (3주 이상)'], ['suspended', '그만 보기'],
  ];

  return (
    <div className="page">
      <header className="page-head"><div><p className="eyebrow">통계</p><h1>얼마나 외웠을까?</h1></div></header>

      <div className="tiles">
        <div className="tile"><span>오늘 본 카드</span><strong>{s.todayN}</strong></div>
        <div className="tile"><span>외운 단어</span><strong>{s.states.mature.toLocaleString()}</strong></div>
        <div className="tile"><span>30일 정답률</span><strong>{s.acc ?? '–'}{s.acc != null && <small>%</small>}</strong></div>
        <div className="tile"><span>전체 복습 횟수</span><strong>{s.reviews.toLocaleString()}</strong></div>
      </div>

      {s.levels.length > 0 && (
        <section className="panel">
          <h3 className="panel-title">토익 1500 진도</h3>
          <div className="levels">
            {s.levels.map((l) => (
              <div key={l.key} className="level">
                <div className="level-head"><span className={`level-dot level-${l.key}`} /> <strong>{l.key}</strong><span>{l.seen} / {l.total} 학습 · 외움 {l.mature}</span></div>
                <div className="level-bar">
                  <span className="lb-mature" style={{ width: `${(l.mature / Math.max(1, l.total)) * 100}%` }} />
                  <span className="lb-seen" style={{ width: `${((l.seen - l.mature) / Math.max(1, l.total)) * 100}%` }} />
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="panel">
        <h3 className="panel-title">공부한 날 <span className="muted-inline">최근 26주</span></h3>
        <div className="heatmap" onMouseLeave={() => setHover(null)}>
          {s.heat.map((h) => (
            <span key={h.d} className="heat" style={{ '--a': h.n ? 0.2 + 0.8 * (h.n / s.max) : 0 }} onMouseEnter={() => setHover(h)} title={`${dayLabel(h.d)} · ${h.n}장`} />
          ))}
        </div>
        <p className="help">{hover ? `${dayLabel(hover.d)} · 카드 ${hover.n}장` : '칸에 마우스를 올리면 그날 본 카드 수가 보여요.'}</p>
      </section>

      <div className="two-col">
        <section className="panel">
          <h3 className="panel-title">앞으로 30일 복습 예정</h3>
          <div className="bars">
            {s.forecast.map((f) => (
              <div key={f.i} className="bar-col" title={`${f.i === 0 ? '오늘' : `${f.i}일 뒤`} · ${f.n}장`}>
                <span style={{ height: `${(f.n / s.fmax) * 100}%` }} />
              </div>
            ))}
          </div>
          <div className="bars-axis"><span>오늘</span><span>2주 뒤</span><span>30일 뒤</span></div>
        </section>
        <section className="panel">
          <h3 className="panel-title">카드 상태 <span className="muted-inline">{s.total.toLocaleString()}장</span></h3>
          <div className="stack">
            {STATE_META.map(([k]) => <span key={k} className={`st-${k}`} style={{ width: `${(s.states[k] / stTotal) * 100}%` }} />)}
          </div>
          <ul className="legend">
            {STATE_META.map(([k, label]) => <li key={k}><i className={`st-${k}`} />{label}<b>{s.states[k].toLocaleString()}</b></li>)}
          </ul>
        </section>
      </div>
    </div>
  );
}

function dayLabel(day) {
  const d = new Date(day * 86400000);
  return `${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일`;
}
