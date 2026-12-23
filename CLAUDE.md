# Hossam Open with Slidev for AI 작업 지침

Claude 데스크톱(Code 탭)과 ChatGPT 데스크톱(Codex)에서 Slidev를 쓰는 플러그인과 한 줄 설치 프로그램의 저장소. 빌드 도구와 npm 의존성 없이 순수 Node로 동작함

응답과 문서는 한글로 씀. 커밋 메시지는 영어 Conventional Commits 형식을 씀

## 구조

| 경로 | 내용 |
|:--|:--|
| `install.sh` · `install.ps1` | 한 줄 명령이 받는 스크립트. 저장소 사본과 Node.js만 준비함. 두 파일은 순서가 같음 |
| `installer/find-npm.js` | 쓸 수 있는 Node.js인지 판정. 오래된 Node.js로도 실행되는 문법만 씀 |
| `installer/setup.js` | 설치 · 업데이트 · 제거의 본체. 전용 폴더의 구조가 맨 위에 있음 |
| `installer/apps.js` | 두 앱을 찾아 등록 · 해제하고 충돌을 찾음 |
| `runtime/` | 전용 폴더에 설치할 Slidev · 기본 테마 · Playwright의 고정 버전과 잠금 파일 |
| `plugin/server/` | MCP 서버. VS Code 확장도 `mcp-core.js` · `build-html.js` · `encrypt.js` · `glob-fix.js` · `vite-cache.js` · `themes.json` · `decks.js`를 함께 씀 |
| `plugin/server/feedback.js` · `feedback-page.js` | 「불편한 점 보내기」. 로그인과 이슈 등록 · 127.0.0.1 입력 페이지 |
| `plugin/.claude-plugin/` · `hooks/` · `skills/` · `types/` | Claude 쪽 매니페스트, `/slidev-panel` 패널, 명령 |
| `plugin/.codex-plugin/` · `codex/` | Codex 쪽 매니페스트, MCP 설정, 스킬 |
| `.claude-plugin/marketplace.json` · `.agents/plugins/marketplace.json` | 플러그인 목록(마켓) |
| `docs/` | 소개 페이지(GitHub Pages). 명령과 필요한 앱은 README와 함께 고침. 용량 · 확인 범위 · 개인 정보는 README에만 둠 |

## 이름

- 보이는 이름: Hossam Open with Slidev for AI
- 설치용 이름: 플러그인 `slidev-for-ai`, 마켓 `hossam-slidev-for-ai`. 두 앱에서 같음
- 기존 `open-with-slidev-for-claude` · `open-with-slidev-for-codex` · `open-with-slidev`와 겹치지 않아 함께 설치돼도 따로 끄고 지울 수 있음
- 짧게 정한 까닭: 도구 이름이 `mcp__plugin_<플러그인>_slidev__slidev_themes`로 길어지는데 AI가 받는 도구 이름은 64자까지임

## 설치 프로그램의 원칙

- 시스템 Node.js, 전역 npm, PATH를 바꾸지 않고 관리자 권한을 쓰지 않음
- 새 버전은 `releases/`와 `app.new`에 다 만든 뒤 `app` 이름만 바꿔 끼움. 그 전에 실패하면 이전 설치가 그대로 남음
- 앱 설정은 사본을 만든 뒤 고치고, 이 프로그램의 항목만 넣고 뺌. 읽을 수 없는 설정 파일은 고치지 않음
- 다른 제품의 등록은 사용자가 동의할 때만 끊음. 물을 수 없는 실행에서는 알리기만 함
- 윈도우의 전용 폴더도 사용자 폴더 바로 아래에 둠. AppData는 스토어(MSIX) 앱에서 다른 곳으로 이어질 수 있음

## 앱만 설치한 컴퓨터에서 등록되는 근거

2026-12-23에 macOS의 Claude 19.39161.4, ChatGPT 26.1215.22330의 앱 파일과 공식 문서를 읽어 확인함. 같은 날 macOS에서 임시 설정으로 설치해 두 앱의 실행 파일로 등록되는 것까지 봄. 실제 설정으로도 1번 설치해 두 앱에서 미리보기와 HTML · PDF 내보내기까지 봄. Windows는 두 앱이 없는 컴퓨터에서 설치와 제거만 봄. Claude에 실행 파일이 없는 경우와 Windows의 앱 등록은 돌려 보지 않음

- Claude: 앱이 Code 탭용 실행 파일을 `Application Support/Claude/claude-code/<버전>/<해시>/`에 내려받음(윈도우는 앱의 사용자 데이터 폴더). 설정은 CLI와 같은 `~/.claude`를 씀([Shared configuration](https://code.claude.com/docs/en/desktop#shared-configuration))
- Claude에 실행 파일이 없을 때: `settings.json`에 로컬 마켓과 플러그인을 적음. 로컬 마켓에 상대 경로로 든 플러그인은 설치 명령 없이 세션이 시작될 때 읽힘([Plugin loading](https://code.claude.com/docs/en/plugins/loading))
- ChatGPT: macOS는 앱 안의 `Resources/codex-cli`에, 윈도우는 앱이 켜질 때 복사하는 `%LOCALAPPDATA%\OpenAI\Codex\bin\<해시>\codex.exe`에 실행 파일이 있음. 설정은 `~/.codex`를 씀([Windows app](https://learn.chatgpt.com/docs/windows/windows-app))

## 불편한 점 보내기

- 모든 Hossam 앱의 [공통 규격](https://github.com/leekh4232/hossam-repo-sync/blob/main/docs/feedback-spec.md)을 따름. 문구와 오류 처리를 바꾸려면 규격부터 확인함
- 토큰은 디스크에 적지 않고 MCP 서버 프로세스의 메모리에만 둠. 규격은 운영체제의 자격 증명 저장소를 함수로만 부르게 하는데, 의존성 없는 Node.js에는 그 함수가 없음
- AI가 대신 보내는 길을 만들지 않음. `slidev_feedback`은 인자를 받지 않고, 페이지 주소를 돌려주지도 기록하지도 않음
- 페이지는 한 번 쓰는 값으로만 들어오고, 그 뒤의 요청은 열쇠 · `Host` · `Origin`이 모두 맞아야 함. 쿠키는 포트를 가리지 않아 쓰지 않음
- 쓰던 글은 `data/feedback-draft.json`에 둠. 모든 대화가 함께 쓰므로 페이지는 `claims/feedback.json`을 차지한 대화 하나에서만 엶

## 버전을 올릴 때

- Slidev · 테마 · Playwright: `runtime/package.json`을 고치고 그 폴더에서 `npm install --package-lock-only --ignore-scripts`로 잠금 파일을 다시 만듦. 잠금 파일에 든 패키지의 `engines`를 모아 `find-npm.js`의 조건과 README의 버전 안내를 맞춤
- 전용 Node.js: 두 설치 스크립트의 버전과 SHA-256을 `https://nodejs.org/dist/<버전>/SHASUMS256.txt`의 값으로 함께 바꿈
- Slidev를 올리면 `slidevEnv`(전역 설치 판정), `vite-cache.js`(캐시 위치), `build-html.js`(빌드 청크 이름)가 기대는 Slidev 내부 코드가 그대로인지 확인함
- 플러그인: 두 `plugin.json`의 `version`을 같은 값으로 올리고 `CHANGELOG.md`의 `## [미배포]`를 버전과 날짜로 바꿈

## 주의할 점

- `plugin.json`과 `codex/mcp.json`의 `"command": "node"`는 자리 표시임. 설치할 때 `setup.js`가 이 컴퓨터의 Node.js 절대 경로로 바꿈
- `plugin/server/runtime.json`은 설치된 사본에만 있음. 저장소에 넣지 않음. 없으면 프로젝트에 설치된 Slidev만 쓸 수 있음
- macOS의 한글 경로를 NFC로 바꾸지 않음. 디스크 이름이 NFD인 폴더에서 HTML 내보내기가 실패함. `diskPath`로 디스크에 적힌 이름을 씀
- `plugin/`에 `.mcp.json`을 두지 않음. Claude Code가 자동으로 읽어 서버가 두 벌 뜸
- `.codex-plugin/plugin.json`의 `hooks`를 빼지 않음. 빼면 Codex가 Claude 패널용 `hooks/hooks.json`을 읽어 경고를 냄
- 패널 코드에서 `on`과 `$`를 다른 변수 이름으로 쓰지 않음. 검사에서 거부됨
- `register.tsx`가 기억하는 값의 모양을 바꾸면 `shape` 이름도 바꿈
- 기능이나 설정이 바뀌면 `CHANGELOG.md`, `README.md`, 두 `SKILL.md`를 함께 맞춤

## 시험

모든 시험은 주인의 승인을 받은 뒤 가장 작은 범위로 1번 함. 사용자 설정을 건드리지 않게 `HOME`(윈도우는 `USERPROFILE`), `CLAUDE_CONFIG_DIR`, `CODEX_HOME`을 임시 폴더로 바꿔 실행함

- 병합 전 가지의 설치: 환경 변수 `SLIDEV_FOR_AI_REF`에 가지 이름을 넣고 그 가지의 `install.sh`를 실행함
- 서버: 설치된 사본에서 `node --test ~/.slidev-for-ai/app/plugin/test/server.test.js`
- 불편한 점 보내기: `node --test plugin/test/feedback.test.js`. 가짜 서버를 쓰며 GitHub에 연결하지 않음
- 매니페스트와 패널: `claude plugin validate plugin`, `claude plugin test plugin`

## 문서 규칙

- `README.md`는 처음 쓰는 사람을 기준으로 높임말로, 나머지 문서는 개조식으로 씀
- 공식 제품이 아니라는 안내를 README에서 빼지 않음
