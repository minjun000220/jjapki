# jjapki · 짭키

> 잊기 직전에, 딱 맞춰 다시.

**jjapki**는 [Anki](https://github.com/ankitects/anki)의 간격 반복 알고리즘과 카드 템플릿 방식을 웹으로 옮긴 플래시카드 웹사이트이자 웹앱(PWA)입니다. 설치하지 않고 브라우저에서 바로 쓸 수 있고, 홈 화면에 추가하면 앱처럼 열리며 오프라인에서도 동작합니다.

## 주요 기능

- **간격 반복**: Anki의 v3 스케줄러(SM-2 기반)를 JavaScript로 옮겼습니다. 학습 단계, 졸업·쉬움 간격, 난이도 계수, 간격 흔들기(fuzz), 재학습, 하루 한도, 새벽 4시 기준 날짜 넘김까지 같은 규칙을 따릅니다.
- **토익 필수 1500 덱 기본 제공**: 처음 열면 **하 · 기초 / 중 · 중급 / 상 · 고급** 500개씩, 그리고 직접 추가하는 **내 단어** 덱이 자동으로 만들어집니다.
- **사진으로 단어 추가**: 단어장 사진을 찍으면 브라우저 안에서 글자를 인식(tesseract.js, 영어+한국어)하고 “단어 · 품사 · 뜻”으로 나눠 줍니다. 추가하기 전에 확인하고 고칠 수 있고, 사진은 서버로 보내지 않습니다.
- **개념서 사진 → 요약 노트 + 암기 카드**: 교과서·수험서 페이지를 찍으면(한 번에 4쪽까지) Claude가 읽고 개념별 요약과 핵심 용어를 정리한 뒤, 문답 카드와 빈칸 카드를 만들어 줍니다. 저장 전에 카드를 고치거나 뺄 수 있고, 요약은 **노트** 탭에, 카드는 `개념 노트 › 제목` 덱에 들어가 망각 곡선대로 복습됩니다.
- **직접 입력 / 붙여넣기 / Anki 덱 가져오기**: 기본·앞뒤·빈칸(클로즈)·영단어 노트 유형을 지원하고, 엑셀·메모장에서 붙여 넣거나 Anki `.apkg` 파일(이미지·소리·복습 기록 포함, 구형과 최신 `anki21b` 형식 모두)을 가져올 수 있습니다.
- **사람마다 다른 색**: 프로필(사용자)마다 카드·기록과 함께 **강조색, 배경, 밝게/어둡게, 글꼴, 카드 글자 크기, 모서리 둥글기, 답 버튼 4색**을 따로 저장합니다.
- **단어장 · 통계**: 검색·필터·편집·그만 보기·처음부터 다시, 토익 단계별 진도, 26주 학습 기록, 30일 복습 예정, 카드 상태 분포.
- **로그인 · 동기화**: 아이디·비밀번호·이름으로 가입하면 휴대폰·아이폰·웹에서 같은 카드, 복습 기록, 요약 노트를 이어서 씁니다. 인터넷이 없을 때도 그대로 쓰고, 연결되면 바뀐 것만 주고받습니다. 로그인은 선택이며 안 해도 기기 안에서 다 쓸 수 있습니다.
- **백업**: 프로필 전체를 JSON 파일로 내보내고 복원합니다.

데이터는 모두 브라우저의 IndexedDB에 저장되며 서버나 회원가입이 필요 없습니다.

## 앱 (안드로이드 · 아이폰)

### 안드로이드

- **설치**: 휴대폰에서 [jjapki.apk](https://github.com/minjun000220/jjapki/releases/download/latest/jjapki.apk)를 내려받아 엽니다. 처음에는 “출처를 알 수 없는 앱 설치”를 허용해야 합니다.
- `main` 에 푸시할 때마다 GitHub Actions(`.github/workflows/app.yml`)가 APK와 IPA를 빌드해 [latest 릴리스](https://github.com/minjun000220/jjapki/releases/tag/latest)에 올립니다. 빌드 번호가 버전이 되므로 새 APK는 기존 앱 위에 업데이트로 설치됩니다.
- 서명: 저장소의 `android/app/sideload.keystore`(비밀번호 `android`)는 직접 설치용입니다. Play 스토어에 올릴 때는 새 키를 만들어 저장소 Secrets(`ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`)에 넣으세요.
- 앱은 [Capacitor](https://capacitorjs.com) 로 웹앱을 감싼 것입니다 (`android/`, `ios/`). 로컬 빌드: Node 24 + JDK 21 + Android SDK 에서 `npm run build && npx cap sync && cd android && ./gradlew assembleRelease`.

### 아이폰

같은 릴리스에 [jjapki.ipa](https://github.com/minjun000220/jjapki/releases/download/latest/jjapki.ipa)가 함께 올라갑니다. 아이폰은 애플 서명 없이는 앱을 설치할 수 없어서, 아래 셋 중 하나를 고르세요.

1. **Sideloadly / AltStore (무료)**: 컴퓨터(Windows·Mac)에 [Sideloadly](https://sideloadly.io)를 설치하고 아이폰을 케이블로 연결한 뒤 `jjapki.ipa` 를 끌어다 놓고 내 Apple ID로 로그인하면 설치됩니다. 아이폰 **설정 → 일반 → VPN 및 기기 관리**에서 내 Apple ID를 신뢰하고, iOS 16 이상은 **설정 → 개인정보 보호 및 보안 → 개발자 모드**를 켭니다. 무료 Apple ID는 **7일마다 다시 설치**해야 합니다(데이터는 그대로).
2. **TestFlight (Apple 개발자 계정, 연 99달러)**: 저장소 Settings → Secrets 에 `ASC_KEY_ID`, `ASC_ISSUER_ID`, `ASC_KEY_P8`(App Store Connect API 키, Admin 권한), `APPLE_TEAM_ID` 를 넣고 App Store Connect에 번들 ID `com.minjun.jjapki` 앱을 만들어 두면, 푸시할 때마다 자동으로 서명해 TestFlight에 올립니다. 이후 App Store 출시도 여기서 이어집니다.
3. **홈 화면에 추가 (설치 없음)**: Safari에서 사이트를 열고 공유 → “홈 화면에 추가”. 앱처럼 열리고 오프라인에서도 동작합니다.

Mac이 있다면 `npm run build && npx cap sync ios` 후 Xcode로 `ios/App/App.xcodeproj` 를 열어 직접 기기에 설치할 수도 있습니다.

## 개발

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # dist/
```

- `/` — 소개 웹사이트
- `/app` — 웹앱 (홈, 추가, 단어장, 노트, 통계, 설정)
- `/app/login` — 로그인 · 회원가입
- `/api/auth`, `/api/sync`, `/api/summarize` — 계정, 동기화, 개념서 요약 서버 함수 (Vercel)

## 배포 (Vercel)

1. Vercel에서 이 저장소를 Import 합니다. 프레임워크는 Vite로 자동 인식됩니다.
2. Deploy. `vercel.json` 에 SPA 경로 설정이 들어 있어 추가 설정은 없습니다.

3. 개념서 요약을 서버 키로 쓰려면 Settings › Environment Variables 에 `ANTHROPIC_API_KEY` 를 추가합니다 (아래 “AI 요약 설정”).

다른 정적 호스팅(Netlify, Cloudflare Pages 등)에도 올릴 수 있지만 `/api/summarize` 함수는 Vercel 전용이라, 그때는 각자 API 키를 넣는 방식만 됩니다.

## 서버 설정 (로그인 · 동기화 · AI 요약)

로그인과 동기화는 `api/auth.js`, `api/sync.js` (Vercel 함수)와 Redis(Upstash)를 씁니다. Vercel 프로젝트에서:

1. **Storage › Upstash for Redis** (Marketplace) 를 만들어 이 프로젝트에 연결합니다. 무료 요금제로 충분하고, `KV_REST_API_URL` · `KV_REST_API_TOKEN` 환경 변수가 자동으로 들어갑니다.
2. **Settings › Environment Variables** 에 `AUTH_SECRET` 을 추가합니다. 아무도 모르는 긴 임의 문자열이면 됩니다 (예: 터미널에서 `openssl rand -hex 32`). 바꾸면 모든 사용자가 다시 로그인해야 합니다.
3. (AI 요약, 선택) 같은 곳에 `AI_PROXY_URL`+`AI_PROXY_KEY` (레벨테스트 사이트 AI), `GEMINI_API_KEY` (무료) 또는 `ANTHROPIC_API_KEY` 를 추가합니다. 아래 “AI 요약 설정” 참고.
4. Redeploy.

로그인 기능이 켜져 있으면 서버의 AI 요약은 **로그인한 사람만** 쓸 수 있습니다. 비밀번호는 scrypt 로 해시해서 저장하고, 로그인은 180일짜리 서명 토큰으로 유지됩니다. 같은 아이디로 비밀번호를 10번 틀리면 15분 동안 막힙니다.

**앱(안드로이드·아이폰)이 서버를 찾는 법**: 저장소 Settings › Secrets and variables › Actions › **Variables** 에 `JJAPKI_SERVER_URL` (예: `https://jjapki.vercel.app`)을 넣으면 다음 앱 빌드부터 그 주소가 들어갑니다. 넣지 않으면 앱의 로그인 화면이나 설정에서 서버 주소를 직접 적으면 됩니다.

동기화 방식: 기기마다 바뀐 행(카드·노트·덱·복습 기록·미디어·요약)을 기록해 두었다가 서버로 보내고, 다른 기기가 바꾼 것을 받아옵니다. 같은 카드를 두 기기에서 동시에 바꾸면 나중에 서버에 닿은 쪽이 남고, 복습 기록은 겹치지 않으므로 모두 남습니다. 처음 로그인한 기기에 이미 공부한 카드가 있으면 “계정 것으로 바꾸기 / 둘 다 합치기”를 묻습니다. 백업을 복원하면 계정의 모든 기기가 그 내용으로 바뀝니다.

## AI 요약 설정

개념서 요약은 서버(`api/summarize.js`)가 AI를 불러서 합니다. Vercel 환경 변수에 아래 중 하나를 넣고 다시 배포하세요.

- **`AI_PROXY_URL` + `AI_PROXY_KEY` (아벤어학원 레벨테스트 사이트 AI, 추천)**: OpenAI 키 없이 레벨테스트 사이트의 AI(gpt-4.1-mini, 사진 읽기 가능)를 빌려 씁니다. `AI_PROXY_URL` 은 레벨테스트 사이트 주소(예: `https://xxx.vercel.app`), `AI_PROXY_KEY` 는 그 사이트의 `PARTNER_API_KEYS` 에 등록한 이 사이트용 키입니다. 설정돼 있으면 가장 먼저 씁니다 (`AI_PROVIDER=gemini` / `anthropic` 으로 바꿀 수 있음).
- **`GEMINI_API_KEY` (무료로 시작 가능, 추천)**: [Google AI Studio](https://aistudio.google.com) 에 구글 계정으로 로그인 › **Get API key** 에서 받습니다. 서버가 쓸 수 있는 최신 안정판 Flash 모델을 자동으로 고릅니다 (`GEMINI_MODEL` 로 직접 지정 가능). 무료 등급은 분·일 단위 사용 한도가 있고, 보낸 내용이 구글 서비스 개선에 쓰일 수 있습니다.
- **`ANTHROPIC_API_KEY`**: Claude(`claude-opus-5-5`)를 씁니다. 사용한 만큼 요금이 나갑니다. 둘 다 있으면 Gemini 를 쓰고, `AI_PROVIDER=anthropic` 이면 Claude 를 씁니다.

로그인 기능이 켜져 있으면 서버 AI 요약은 로그인한 사람만 쓸 수 있습니다. 서버 키 대신 각자 Claude 키를 설정 › AI 요약에 넣어 쓸 수도 있습니다 (그 기기에서 Anthropic 으로 바로 전송).

## 구조

```
src/lib/scheduler.js   Anki v3 (SM-2) 스케줄러 이식
src/lib/template.js    {{필드}}, 조건문, {{FrontSide}}, 클로즈 렌더링
src/lib/apkg.js        .apkg 가져오기 (sql.js + zstd + protobuf)
src/lib/ocr.js         사진 → 단어 목록 (tesseract.js)
src/lib/study.js       공부 대기열, 하루 한도
src/lib/theme.js       프로필별 색·글꼴 테마
src/lib/toeic.js       토익 1500 덱 설치
src/data/toeic-*.js    토익 단어 (하·중·상 500개씩)
```

## 라이선스

jjapki는 Anki의 코드를 바탕으로 하므로 Anki와 같은 **GNU AGPL v3 이상**으로 배포합니다 (`LICENSE`). Anki의 원본 라이선스 안내는 `LICENSE.anki` 에 있습니다.
jjapki는 Anki, AnkiWeb, Ankitects와 관계가 없는 독립 프로젝트입니다.
