# jjapki · 짭키

> 잊기 직전에, 딱 맞춰 다시.

**jjapki**는 [Anki](https://github.com/ankitects/anki)의 간격 반복 알고리즘과 카드 템플릿 방식을 웹으로 옮긴 플래시카드 웹사이트이자 웹앱(PWA)입니다. 설치하지 않고 브라우저에서 바로 쓸 수 있고, 홈 화면에 추가하면 앱처럼 열리며 오프라인에서도 동작합니다.

## 주요 기능

- **간격 반복**: Anki의 v3 스케줄러(SM-2 기반)를 JavaScript로 옮겼습니다. 학습 단계, 졸업·쉬움 간격, 난이도 계수, 간격 흔들기(fuzz), 재학습, 하루 한도, 새벽 4시 기준 날짜 넘김까지 같은 규칙을 따릅니다.
- **토익 필수 1500 덱 기본 제공**: 처음 열면 **하 · 기초 / 중 · 중급 / 상 · 고급** 500개씩, 그리고 직접 추가하는 **내 단어** 덱이 자동으로 만들어집니다.
- **사진으로 단어 추가**: 단어장 사진을 찍으면 브라우저 안에서 글자를 인식(tesseract.js, 영어+한국어)하고 “단어 · 품사 · 뜻”으로 나눠 줍니다. 추가하기 전에 확인하고 고칠 수 있고, 사진은 서버로 보내지 않습니다.
- **직접 입력 / 붙여넣기 / Anki 덱 가져오기**: 기본·앞뒤·빈칸(클로즈)·영단어 노트 유형을 지원하고, 엑셀·메모장에서 붙여 넣거나 Anki `.apkg` 파일(이미지·소리·복습 기록 포함, 구형과 최신 `anki21b` 형식 모두)을 가져올 수 있습니다.
- **사람마다 다른 색**: 프로필(사용자)마다 카드·기록과 함께 **강조색, 배경, 밝게/어둡게, 글꼴, 카드 글자 크기, 모서리 둥글기, 답 버튼 4색**을 따로 저장합니다.
- **단어장 · 통계**: 검색·필터·편집·그만 보기·처음부터 다시, 토익 단계별 진도, 26주 학습 기록, 30일 복습 예정, 카드 상태 분포.
- **백업**: 프로필 전체를 JSON 파일로 내보내고 복원합니다.

데이터는 모두 브라우저의 IndexedDB에 저장되며 서버나 회원가입이 필요 없습니다.

## 개발

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # dist/
```

- `/` — 소개 웹사이트
- `/app` — 웹앱 (홈, 추가, 단어장, 통계, 설정)

## 배포 (Vercel)

1. Vercel에서 이 저장소를 Import 합니다. 프레임워크는 Vite로 자동 인식됩니다.
2. Deploy. `vercel.json` 에 SPA 경로 설정이 들어 있어 추가 설정은 없습니다.

정적 파일만 나오므로 Netlify, Cloudflare Pages, GitHub Pages(SPA 404 처리 필요)에도 올릴 수 있습니다.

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
