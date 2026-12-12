import { Link, useNavigate, useParams } from 'react-router-dom';
import Icon from '../../components/Icon.jsx';
import { confirmAsk } from '../../components/Dialog.jsx';
import SummaryView from '../../components/SummaryView.jsx';
import { useCollection, useLoad } from '../../lib/store.jsx';
import { summaryToText } from '../../lib/summarize.js';
import { isNative } from '../../lib/native.js';

const fmtDate = (ts) => new Date(ts).toLocaleDateString('ko-KR', { month: 'long', day: 'numeric' });

export default function Notes() {
  const { id } = useParams();
  return id ? <NoteDetail id={Number(id)} /> : <NoteList />;
}

function NoteList() {
  const { data } = useLoad(async (db) => {
    const [list, decks] = await Promise.all([db.summaries.orderBy('created').reverse().toArray(), db.decks.toArray()]);
    return { list, deckName: new Map(decks.map((d) => [d.id, d.name])) };
  });
  if (!data) return <div className="loading"><span className="spinner" /></div>;
  return (
    <div className="page">
      <header className="page-head">
        <div>
          <p className="eyebrow">요약 노트</p>
          <h1>정리한 개념 {data.list.length}개</h1>
        </div>
        <Link className="btn btn-primary" to="/app/add?tab=concept"><Icon name="camera" size={18} /> 개념서 찍기</Link>
      </header>
      {!data.list.length ? (
        <div className="empty panel">
          <Icon name="book" size={30} />
          <p>아직 요약 노트가 없어요.<br />개념서 페이지를 찍으면 AI가 요약하고 암기 카드까지 만들어 드려요.</p>
        </div>
      ) : (
        <div className="note-grid">
          {data.list.map((s) => (
            <Link key={s.id} to={`/app/notes/${s.id}`} className="note-card panel">
              <span className="note-subject">{s.subject || '개념'}</span>
              <h3>{s.title}</h3>
              <p>{s.sections.slice(0, 3).map((x) => x.heading).join(' · ')}</p>
              <span className="note-meta">{fmtDate(s.created)} · 카드 {s.cards}장{data.deckName.has(s.did) ? '' : ' · 덱 삭제됨'}</span>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

function NoteDetail({ id }) {
  const { db, bump, notify } = useCollection();
  const navigate = useNavigate();
  const { data } = useLoad(async (d) => {
    const s = await d.summaries.get(id);
    const deck = s ? await d.decks.get(s.did) : null;
    return { s, deck };
  }, [id]);
  if (!data) return <div className="loading"><span className="spinner" /></div>;
  const { s, deck } = data;
  if (!s) return <div className="page"><p className="help">요약을 찾지 못했어요. <Link to="/app/notes">목록으로</Link></p></div>;

  const copy = async () => {
    const text = summaryToText(s);
    if (isNative) {
      const { Share } = await import('@capacitor/share');
      await Share.share({ title: s.title, text });
      return;
    }
    try { await navigator.clipboard.writeText(text); notify('요약을 복사했어요'); }
    catch { notify('복사하지 못했어요', 'error'); }
  };
  const remove = async () => {
    if (!(await confirmAsk('이 요약 노트를 지울까요? 만든 카드는 그대로 남아요.', { danger: true }))) return;
    await db.summaries.delete(id);
    bump();
    navigate('/app/notes');
  };

  return (
    <div className="page note-detail">
      <header className="page-head">
        <div>
          <p className="eyebrow"><Link to="/app/notes">요약 노트</Link> · {s.subject || '개념'} · {fmtDate(s.created)}</p>
          <h1>{s.title}</h1>
        </div>
      </header>
      <div className="note-actions">
        {deck && <Link className="btn btn-primary btn-lg" to={`/app/study/${deck.id}`}><Icon name="play" size={18} /> 카드로 외우기</Link>}
        <button className="btn btn-ghost" onClick={copy}><Icon name={isNative ? 'upload' : 'file'} size={18} /> {isNative ? '공유' : '텍스트 복사'}</button>
        <button className="btn btn-ghost" onClick={remove}><Icon name="trash" size={18} /> 지우기</button>
      </div>
      <div className="panel summary-panel">
        <SummaryView summary={s} />
      </div>
      {deck && <p className="help">카드 {s.cards}장이 “{deck.name.split('::').join(' › ')}” 덱에 들어 있어요. 망각 곡선에 맞춰 복습 날짜가 잡혀요.</p>}
    </div>
  );
}
