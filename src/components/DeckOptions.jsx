import { useState } from 'react';
import Modal from './Modal.jsx';
import { normalizeConf, DEFAULT_DECK_CONF } from '../lib/scheduler.js';
import { useCollection } from '../lib/store.jsx';

const parseSteps = (s) => s.split(/[\s,]+/).map(Number).filter((n) => n > 0);

export default function DeckOptions({ deck, onClose }) {
  const { db, bump, notify } = useCollection();
  const [c, setC] = useState(() => normalizeConf(deck.conf));
  const [learn, setLearn] = useState(c.learnSteps.join(' '));
  const [relearn, setRelearn] = useState(c.relearnSteps.join(' '));
  const [applyKids, setApplyKids] = useState(true);
  const set = (k) => (e) => setC({ ...c, [k]: e.target.type === 'number' ? Number(e.target.value) : e.target.value });

  const save = async () => {
    const conf = { ...c, learnSteps: parseSteps(learn), relearnSteps: parseSteps(relearn), startEase: Number(c.startEase), easyBonus: Number(c.easyBonus) };
    const all = await db.decks.toArray();
    for (const d of all) {
      if (d.id === deck.id || (applyKids && d.name.startsWith(deck.name + '::'))) await db.decks.put({ ...d, conf });
    }
    bump(); notify('학습 설정을 저장했어요'); onClose();
  };

  return (
    <Modal title={`학습 설정 · ${deck.name.split('::').pop()}`} onClose={onClose} footer={<>
      <button className="btn btn-ghost" onClick={() => { setC({ ...DEFAULT_DECK_CONF }); setLearn('1 10'); setRelearn('10'); }}>기본값</button>
      <span className="spacer" />
      <button className="btn btn-ghost" onClick={onClose}>취소</button>
      <button className="btn btn-primary" onClick={save}>저장</button>
    </>}>
      <div className="form-grid">
        <label className="field"><span>하루 새 카드</span><input type="number" min="0" value={c.newPerDay} onChange={set('newPerDay')} /></label>
        <label className="field"><span>하루 최대 복습</span><input type="number" min="0" value={c.revPerDay} onChange={set('revPerDay')} /></label>
        <label className="field"><span>학습 단계 (분)</span><input value={learn} onChange={(e) => setLearn(e.target.value)} /></label>
        <label className="field"><span>재학습 단계 (분)</span><input value={relearn} onChange={(e) => setRelearn(e.target.value)} /></label>
        <label className="field"><span>졸업 간격 (일)</span><input type="number" min="1" value={c.gradIvl} onChange={set('gradIvl')} /></label>
        <label className="field"><span>쉬움 간격 (일)</span><input type="number" min="1" value={c.easyIvl} onChange={set('easyIvl')} /></label>
        <label className="field"><span>시작 난이도 계수</span><input type="number" step="0.05" min="1.3" value={c.startEase} onChange={set('startEase')} /></label>
        <label className="field"><span>최대 간격 (일)</span><input type="number" min="1" value={c.maxIvl} onChange={set('maxIvl')} /></label>
        <label className="field"><span>새 카드 순서</span>
          <select value={c.newOrder} onChange={set('newOrder')}><option value="added">추가한 순서</option><option value="random">무작위</option></select>
        </label>
      </div>
      <label className="check"><input type="checkbox" checked={applyKids} onChange={(e) => setApplyKids(e.target.checked)} /> 하위 덱에도 똑같이 적용</label>
      <p className="help">학습 단계 “1 10” 은 처음 본 카드를 1분 뒤, 10분 뒤에 다시 보여 준 다음 하루 뒤로 넘긴다는 뜻이에요.</p>
    </Modal>
  );
}
