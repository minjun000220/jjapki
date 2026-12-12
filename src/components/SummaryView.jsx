/** Read-only rendering of an AI page summary (sections + key terms). */
export default function SummaryView({ summary, compact = false }) {
  return (
    <div className={`summary-view ${compact ? 'compact' : ''}`}>
      {summary.sections.map((s, i) => (
        <section key={i} className="sum-sec">
          <h4><span className="sum-num">{i + 1}</span>{s.heading}</h4>
          <ul>{s.points.map((p, j) => <li key={j}>{p}</li>)}</ul>
        </section>
      ))}
      {summary.terms.length > 0 && (
        <section className="sum-terms">
          <h4>핵심 용어</h4>
          <dl>
            {summary.terms.map((t, i) => (
              <div key={i}><dt>{t.term}</dt><dd>{t.definition}</dd></div>
            ))}
          </dl>
        </section>
      )}
    </div>
  );
}

/** Shows {{c1::answer}} as a highlighted blank-with-answer for previews. */
export function ClozePreview({ text }) {
  const parts = text.split(/(\{\{c\d+::.*?\}\})/g);
  return (
    <>
      {parts.map((p, i) => {
        const m = p.match(/^\{\{c\d+::(.*?)(?:::(.*?))?\}\}$/);
        return m ? <mark key={i} className="cloze-mark">{m[1]}</mark> : <span key={i}>{p}</span>;
      })}
    </>
  );
}
