import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import Icon from '../components/Icon.jsx';
import { useCollection } from '../lib/store.jsx';
import { ACCENT_PRESETS, readableOn } from '../lib/theme.js';

const DEMO = [
  { word: 'postpone', pos: 'v.', mean: '연기하다, 미루다', level: '중' },
  { word: 'itinerary', pos: 'n.', mean: '여행 일정표', level: '중' },
  { word: 'reimburse', pos: 'v.', mean: '상환하다, 돌려주다', level: '중' },
  { word: 'meticulous', pos: 'adj.', mean: '꼼꼼한, 세심한', level: '상' },
  { word: 'deadline', pos: 'n.', mean: '마감 기한', level: '하' },
];
const IVL = ['1분', '6분', '10분', '4일'];

function useInstallPrompt() {
  const [evt, setEvt] = useState(null);
  useEffect(() => {
    const fn = (e) => { e.preventDefault(); setEvt(e); };
    window.addEventListener('beforeinstallprompt', fn);
    return () => window.removeEventListener('beforeinstallprompt', fn);
  }, []);
  return evt;
}

export default function Landing() {
  const { theme, setTheme } = useCollection();
  const [i, setI] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [rated, setRated] = useState(null);
  const install = useInstallPrompt();
  const card = DEMO[i % DEMO.length];

  const rate = (k) => {
    setRated(k);
    setTimeout(() => { setFlipped(false); setRated(null); setI((n) => n + 1); }, 420);
  };

  useEffect(() => {
    const io = new IntersectionObserver((es) => es.forEach((e) => e.isIntersecting && e.target.classList.add('in')), { threshold: 0.15 });
    document.querySelectorAll('.reveal-up').forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, []);

  return (
    <div className="landing">
      <header className="l-nav">
        <Link to="/" className="brand"><img src="/logo.svg" alt="" width="30" height="30" /><span>jjapki</span></Link>
        <nav className="l-links">
          <a href="#features">기능</a>
          <a href="#colors">나만의 색</a>
          <a href="#how">사용법</a>
        </nav>
        <Link to="/app" className="btn btn-primary btn-sm">앱 열기 <Icon name="arrowRight" size={16} /></Link>
      </header>

      <section className="l-hero">
        <div className="l-hero-copy">
          <span className="pill"><Icon name="sparkle" size={14} /> 토익 필수 단어 1500개 기본 탑재</span>
          <h1>잊기 직전에,<br /><em>딱 맞춰</em> 다시.</h1>
          <p className="l-lead">
            jjapki는 외운 단어를 까먹을 때쯤 다시 꺼내 주는 <b>간격 반복</b> 단어장이에요.
            단어장 사진만 찍으면 카드가 되고, 화면 색은 내 마음대로 바꿀 수 있어요. 설치 없이 브라우저에서 바로 시작하세요.
          </p>
          <div className="l-cta">
            <Link to="/app" className="btn btn-primary btn-xl">무료로 시작하기 <Icon name="arrowRight" size={18} /></Link>
            {install
              ? <button className="btn btn-ghost btn-xl" onClick={() => install.prompt()}><Icon name="download" size={18} /> 앱으로 설치</button>
              : <a href="#how" className="btn btn-ghost btn-xl">어떻게 쓰나요?</a>}
          </div>
          <p className="l-note">회원가입 없음 · 카드는 내 기기에만 저장 · 오프라인에서도 동작</p>
        </div>

        <div className="l-demo">
          <div className="demo-stack">
            <div className="demo-ghost g2" />
            <div className="demo-ghost g1" />
            <div className={`demo-card ${flipped ? 'flipped' : ''} ${rated ? `out out-${rated}` : ''}`} onClick={() => setFlipped(true)}>
              <div className="demo-face demo-front">
                <span className={`level-tag level-${card.level}`}>{card.level}</span>
                <div className="demo-word">{card.word}</div>
                <div className="demo-pos">{card.pos}</div>
                <p className="demo-hint">눌러서 뜻 보기</p>
              </div>
              <div className="demo-face demo-back">
                <div className="demo-word small">{card.word}</div>
                <div className="demo-line" />
                <div className="demo-mean">{card.mean}</div>
              </div>
            </div>
          </div>
          <div className={`ratings demo-ratings ${flipped ? 'show' : ''}`}>
            {['again', 'hard', 'good', 'easy'].map((k, j) => (
              <button key={k} className={`rate rate-${k}`} onClick={() => rate(k)} disabled={!flipped}>
                <span className="rate-ivl">{IVL[j]}</span>
                <span className="rate-label">{['다시', '어려움', '알맞음', '쉬움'][j]}</span>
              </button>
            ))}
          </div>
        </div>
      </section>

      <section className="l-strip">
        <div><strong>1,500</strong><span>토익 필수 단어 (하·중·상)</span></div>
        <div><strong>0원</strong><span>광고·결제 없음</span></div>
        <div><strong>📷</strong><span>사진 한 장으로 단어 추가</span></div>
        <div><strong>.apkg</strong><span>Anki 덱 그대로 가져오기</span></div>
      </section>

      <section id="features" className="l-section">
        <div className="l-section-head reveal-up">
          <p className="eyebrow">기능</p>
          <h2>외우는 데만 집중하세요.<br />언제 볼지는 jjapki가 정해요.</h2>
        </div>
        <div className="bento">
          <article className="bento-item b-curve reveal-up">
            <h3>까먹기 직전에 다시 보여 줘요</h3>
            <p>Anki에서 검증된 SM-2 알고리즘이 단어마다 다음 복습일을 계산해요. 쉬운 단어는 점점 드물게, 헷갈리는 단어는 자주.</p>
            <svg viewBox="0 0 320 130" className="curve-svg" aria-hidden="true">
              <path d="M10 20 C 40 90, 60 100, 80 104" className="c-fade" />
              <path d="M10 20 C 30 70, 50 78, 70 80 L70 20 C 100 60, 130 66, 150 68 L150 20 C 190 46, 230 52, 260 54 L260 20 C 280 32, 300 36, 312 37" className="c-main" />
              {[70, 150, 260].map((x) => <circle key={x} cx={x} cy="20" r="4.5" className="c-dot" />)}
            </svg>
          </article>
          <article className="bento-item b-toeic reveal-up">
            <h3>토익 1500, 난이도별로</h3>
            <p>하·중·상 500개씩 나눠 두었어요. 기초부터 차근차근, 혹은 부족한 단계만 골라서.</p>
            <div className="toeic-levels">
              <span className="lv lv-하"><b>하</b> 기초 500</span>
              <span className="lv lv-중"><b>중</b> 중급 500</span>
              <span className="lv lv-상"><b>상</b> 고급 500</span>
            </div>
          </article>
          <article className="bento-item b-photo reveal-up">
            <div className="phone">
              <div className="phone-notch" />
              <div className="phone-shot">
                <div className="scan-line" />
                <p>1. postpone v. 연기하다</p>
                <p>2. revenue n. 수익</p>
                <p>3. reimburse v. 상환하다</p>
                <p>4. vendor n. 판매업체</p>
              </div>
            </div>
            <div>
              <h3>단어장, 찍으면 끝</h3>
              <p>종이 단어장이나 프린트물을 찍으면 영어 단어와 뜻을 알아서 나눠 카드로 만들어요. 사진은 기기 밖으로 나가지 않아요.</p>
            </div>
          </article>
          <article className="bento-item b-offline reveal-up">
            <Icon name="wifiOff" size={28} />
            <h3>지하철에서도</h3>
            <p>홈 화면에 설치하면 앱처럼 열리고 인터넷 없이도 공부돼요.</p>
          </article>
          <article className="bento-item b-anki reveal-up">
            <Icon name="layers" size={28} />
            <h3>Anki 덱 호환</h3>
            <p>.apkg 파일의 카드, 이미지, 소리, 복습 기록까지 그대로 가져와요.</p>
          </article>
        </div>
      </section>

      <section id="colors" className="l-section l-colors">
        <div className="l-colors-copy reveal-up">
          <p className="eyebrow">나만의 색</p>
          <h2>매일 여는 앱이니까,<br />내 취향대로.</h2>
          <p>강조색, 배경, 글꼴, 답 버튼 색까지 하나하나 바꿀 수 있어요. 같은 기기를 여러 사람이 써도 사람마다 따로 저장돼요.</p>
          <div className="swatches big">
            {ACCENT_PRESETS.map((p) => (
              <button key={p.value} className={`swatch ${theme.accent.toLowerCase() === p.value ? 'on' : ''}`} style={{ '--c': p.value }} onClick={() => setTheme((t) => ({ ...t, accent: p.value }))} aria-label={p.name} title={p.name}>
                {theme.accent.toLowerCase() === p.value && <Icon name="check" size={16} stroke={3} style={{ color: readableOn(p.value) }} />}
              </button>
            ))}
          </div>
          <div className="segmented">
            {[['system', '자동'], ['light', '밝게'], ['dark', '어둡게']].map(([v, l]) => (
              <button key={v} className={theme.mode === v ? 'on' : ''} onClick={() => setTheme((t) => ({ ...t, mode: v }))}>{l}</button>
            ))}
          </div>
          <p className="l-note">↑ 눌러 보세요. 이 페이지와 앱의 색이 바로 바뀌어요.</p>
        </div>
        <div className="l-colors-mock reveal-up">
          <div className="mock-window">
            <div className="mock-bar"><i /><i /><i /></div>
            <div className="mock-body">
              <div className="mock-hero">
                <span>오늘 공부할 카드</span>
                <strong>42<small>장</small></strong>
                <div className="mock-btn">전부 공부하기</div>
              </div>
              <div className="mock-decks">
                {['하 · 기초', '중 · 중급', '상 · 고급'].map((d, k) => (
                  <div key={d} className="mock-deck"><span className={`level-dot level-${d[0]}`} />{d}<b>{[18, 15, 9][k]}</b></div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      <section id="how" className="l-section">
        <div className="l-section-head reveal-up">
          <p className="eyebrow">사용법</p>
          <h2>하루 10분, 세 단계면 충분해요</h2>
        </div>
        <ol className="steps">
          <li className="reveal-up"><span>1</span><h3>덱 고르기</h3><p>기본으로 들어 있는 토익 1500 덱에서 내 수준(하·중·상)을 골라요.</p></li>
          <li className="reveal-up"><span>2</span><h3>떠올리고 확인하기</h3><p>단어를 보고 뜻을 떠올린 뒤 정답을 확인하고, 얼마나 쉬웠는지 네 버튼 중 하나를 눌러요.</p></li>
          <li className="reveal-up"><span>3</span><h3>내일 또 열기</h3><p>다음에 볼 날은 jjapki가 정해 줘요. 매일 열기만 하면 돼요.</p></li>
        </ol>
      </section>

      <section className="l-final reveal-up">
        <h2>오늘 단어, 오늘 시작해요.</h2>
        <p>가입도 설치도 필요 없어요.</p>
        <Link to="/app" className="btn btn-xl btn-invert">jjapki 열기 <Icon name="arrowRight" size={18} /></Link>
      </section>

      <footer className="l-footer">
        <div className="brand"><img src="/logo.svg" alt="" width="24" height="24" /><span>jjapki</span></div>
        <p>
          <a href="https://github.com/ankitects/anki" target="_blank" rel="noreferrer">Anki</a>의 알고리즘을 바탕으로 만든 오픈 소스 웹앱 · GNU AGPL v3 ·
          {' '}<a href="https://github.com/minjun000220/jjapki" target="_blank" rel="noreferrer">소스 코드</a>
        </p>
      </footer>
    </div>
  );
}
