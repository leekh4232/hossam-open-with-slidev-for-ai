---
name: slidev
description: 마크다운(.md) 슬라이드를 Slidev로 미리 보거나 HTML · PDF · PPTX · PNG로 내보낸다. "이 md 슬라이드로 열어줘", "슬라이드 미리보기", "PDF로 내보내줘", "띄운 슬라이드 목록", "미리보기 꺼줘", "불편한 점 보내기" 같은 요청에 사용.
argument-hint: "[열기|목록|중지|내보내기|테마|불편한 점] [md 파일]"
---

# Slidev 미리보기와 내보내기

요청: $ARGUMENTS

## 도구

- 이 플러그인의 `slidev_open` · `slidev_list` · `slidev_stop` · `slidev_build` · `slidev_themes` · `slidev_feedback`만 사용함
- 이름 앞에 `mcp__plugin_slidev-for-ai_slidev__`가 붙음. 목록에 이름만 보이면 ToolSearch로 먼저 불러옴
- `mcp__hossam-open-with-slidev__*`(0.15 이하에서 연결했다면 `mcp__open-with-slidev__*`)는 VS Code 확장의 도구이므로, 사용자가 VS Code에서 열라고 할 때만 사용함
- 셸에서 `slidev`나 `npx slidev`를 직접 실행하지 않음

## 대상 파일

- 요청에 md 파일이 있으면 절대 경로로 바꿔 사용함
- 파일이 없으면 대화에서 다루던 덱을 사용함. 그것도 없으면 작업 폴더의 md 파일을 찾아 사용자에게 고르게 함
- 동작을 적지 않았으면 열기로 봄

## 열기

- `slidev_open`을 덱마다 한 번 부름. md를 고치면 화면에 바로 반영되므로 다시 부르지 않음
- 앱 안의 브라우저 도구(`mcp__Claude_Browser__*`)가 있으면 받은 주소를 그 브라우저에 띄움
- 없으면(터미널 CLI) `browser: true`로 불러 기본 브라우저에 띄움
- 어느 쪽이든 답변에 주소를 적음
- 프런트매터의 `theme`을 바꿨을 때만 `restart: true`로 다시 부름

## 패널

- 사용자가 패널이나 버튼을 찾으면 `/slidev-panel`을 입력하라고 안내함

## 내보내기

- 형식을 정하지 않았으면 사용자에게 물음
- 배치를 점검할 때는 `png`로 내보내 이미지를 직접 확인함
- `overwrite: true`는 사용자가 덮어써도 된다고 답한 뒤에만 사용함
- 만든 파일의 경로를 답변에 적음

## 불편한 점 보내기

- 사용자가 이 플러그인의 불편한 점이나 오류를 알리고 싶다고 할 때만 `slidev_feedback`을 부름. 사용자의 기본 브라우저에 입력 페이지가 열림
- 제목과 내용은 사용자가 그 페이지에 직접 쓰고 전송함. 브라우저 도구나 셸로 대신 쓰거나 보내지 않음
- 공개 이슈로 등록되므로 덱의 내용이나 개인 정보를 적으라고 권하지 않음

## 설치 안내

- Slidev나 브라우저가 없다는 오류가 나오면 README의 설치 명령을 다시 실행하도록 안내함. 임의로 실행하지 않음
