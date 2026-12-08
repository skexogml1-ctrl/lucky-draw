# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## 프로젝트

럭키드로우 경품 원판 웹페이지. 전체 명세는 [Requirement.md](Requirement.md)이며, 이 문서가 기준이다. 동작이나 화면을 바꾸기 전에 먼저 읽는다.

## 실행과 테스트

- 설치: `npm install` (개발 의존성은 `typescript` 하나)
- 빌드: `npm run build` (`tsc`, `src/*.ts` → `dist/*.js`). 고치는 동안에는 `npm run watch`
- 실행: 빌드한 뒤 `index.html`을 브라우저로 연다. 서버는 필요 없다.
- 테스트: `npm test` (빌드한 뒤 `test/core.test.mjs` 실행). 테스트 하나만 돌릴 때: `npx tsc && node --test --test-name-pattern="되돌리기" test/core.test.mjs`
- `dist/`는 저장소에 함께 올린다. 행사장에서 빌드 없이 `index.html`만 열면 되게 하기 위해서다. `src`를 고치면 빌드한 결과도 같이 커밋한다.

## 구조

- `src/*.ts`는 **`import`/`export`가 없는 일반 스크립트**다. 모든 파일이 전역 범위를 함께 쓰고, `index.html`이 `<script>` 태그로 `state → setup → draw → end → main` 순서로 불러온다. ES 모듈로 바꾸면 file://로 열 때 브라우저가 막는다. 그러니 `import`/`export`를 넣지 말고, 새 파일을 만들면 `index.html`의 `<script>` 목록에 추가한다.
- 전역 범위를 함께 쓰므로 `name`, `status`, `open`, `close`처럼 `window`에 이미 있는 이름을 최상위 변수나 함수 이름으로 쓰지 않는다.
- TypeScript는 7.x다. `module: none`과 `outFile` 옵션이 없어서 파일별로 컴파일한다.

| 파일 | 역할 |
|---|---|
| `state.ts` | 순수 로직(DOM 사용 금지): 타입, 입력 파싱, 칸 만들기, 회전 각도 계산(`slotAt`/`targetRotation`), 상태 전이(`startState` → `applyResult` → `advance`) |
| `setup.ts` / `draw.ts` / `end.ts` | 화면별 렌더링과 이벤트 연결(`renderX`, `bindX`) |
| `main.ts` | 전역 상태 `S`, DOM 도우미(`$`, `el`), 저장과 불러오기, `render()`, 시작점. 가장 마지막에 불러온다 |

- 테스트는 `dist/state.js`를 `vm`으로 실행한다. 그래서 `state.ts`에 DOM 코드를 넣으면 테스트가 깨진다. 새 함수를 테스트하려면 테스트 파일의 `__core` 목록에 추가한다.
- 상태는 JSON으로 직렬화할 수 있는 객체 하나이고, `localStorage`의 `luckydraw.v1`에 통째로 저장된다. 되돌리기는 `applyResult`가 직전 상태 전체를 `S.prev`에 넣어 두는 방식이다(1단계만 보관).
- 상태는 회전이 끝난 뒤에만 바뀌고 저장된다. 그래서 회전 중에 새로고침하면 자연히 회전 전 상태로 돌아온다.
- 원판은 SVG이고, 회전은 `#spinner` 그룹의 `transform` 속성으로 준다. SVG 요소 자체를 돌리면 회전한 사각형 때문에 가로 스크롤이 생긴다.
- CSS는 `index.html` 안에 있다.

## 꼭 지킬 조건 (Requirement.md 기준)

- 빌드 도구는 `tsc` 하나만 쓰고, 번들러와 실행 시점 외부 라이브러리는 쓰지 않는다.
- 한국어 UI. 행사장 노트북을 프로젝터에 띄워 쓰므로 데스크톱 우선으로 만들되, 모바일에서도 깨지지 않아야 한다.
- 인터넷 없이 동작해야 한다. 웹폰트를 못 불러오면 시스템 폰트로 대체한다.
- 최신 Chrome, Edge, Safari에서 동작한다. 키보드만으로 전체 진행이 가능해야 한다(스페이스: 돌리기, 엔터: 확인).

## 핵심 로직 규칙

- 원판 칸 수 = 남은 경품 수(`xN`으로 입력한 경품은 N칸) + 시스템이 넣는 꽝 **1칸**. 모든 칸은 같은 각도로 나누고, 회차가 끝날 때마다 칸 순서를 다시 섞는다.
- 결과는 **회전을 시작하는 순간** `crypto.getRandomValues`로 정하고, 애니메이션은 그 칸에 멈추도록 계산한다. 멈춘 칸과 결과는 항상 같아야 한다(인수 기준: 1,000회 반복).
- 한 사람은 경품을 최대 1개만 받는다. 이미 받은 사람에게는 다시 차례가 오지 않는다.
- 원판에 꽝만 남거나 남은 참가자가 없으면 추첨을 끝낸다.
- 회전 중에는 돌리기 버튼, 입력 수정, 초기화를 모두 막는다.
- 진행 상태는 try/catch로 감싸 `localStorage`에 저장한다. 저장이 안 되어도 앱은 동작해야 하며, 이때 상단에 "새로고침하면 기록이 사라집니다"를 보여준다.
- 되돌리기는 직전 1회차만 복구한다. 경품, 참가자, 기록이 모두 직전 상태로 돌아간다.

## 디자인 규칙 (명세 5장, "AI가 만든 티 빼기")

5.3 점검 질문에 모두 "아니오"가 나와야 한다. 이모지 없음, 그라디언트는 1곳까지, 강조색은 3개까지, 원판 칸 색은 5가지까지, 행사 진행에 필요 없는 문구 없음. 유리 효과, 네온 글로우, 컨페티, 무지개색 원판, 영어 placeholder도 쓰지 않는다. 문구는 짧고 건조하게 쓴다("돌리기", "다음", "되돌리기", "처음부터"). 결과는 "OOO — 경품명" 형식으로 보여준다. 완성된 코드에는 `console.log`나 `TODO`를 남기지 않는다.
