# Hossam Open with Slidev for AI 작업 지침

Claude 데스크톱(Code 탭), ChatGPT 데스크톱(Codex), Claude Code, Codex에서 Slidev를 쓰는 플러그인과 한 줄 설치 프로그램의 저장소. 빌드 도구와 npm 의존성 없이 순수 Node로 동작함

응답과 문서는 한글로 씀. 커밋 메시지는 영어 Conventional Commits 형식을 씀

## 구조

| 경로 | 내용 |
|:--|:--|
| `install.sh` · `install.ps1` | 한 줄 명령이 받는 스크립트. 저장소 사본과 Node.js만 준비함. 두 파일은 순서가 같음 |
| `installer/find-npm.js` | 쓸 수 있는 Node.js인지 판정. 오래된 Node.js로도 실행되는 문법만 씀 |
| `installer/setup.js` | 설치 · 업데이트 · 제거의 본체. 전용 폴더의 구조가 맨 위에 있음 |
| `installer/update.js` | 자동 업데이트의 본체. 서버가 따로 띄우며, 새 릴리스 태그의 설치 스크립트를 실행함 |
| `installer/apps.js` | Claude와 Codex를 찾아 등록 · 해제하고 충돌을 찾음 |
| `runtime/` | 전용 폴더에 설치할 Slidev · 기본 테마 · Playwright의 고정 버전과 잠금 파일 |
| `plugin/server/` | MCP 서버. VS Code 확장도 `build-html.js` · `encrypt.js` · `glob-fix.js` · `percent-fix.js` · `hash-fix.js` · `export-timeout.js` · `vite-cache.js` · `claims.js` · `themes.json`을 함께 씀 |
| `plugin/server/update.js` · `install-state.js` | 자동 업데이트를 띄우고 결과를 알림 · 전용 폴더의 잠금과 기록(`installer/`도 함께 씀) |
| `plugin/server/feedback.js` · `feedback-page.js` | 「불편한 점 보내기」. 로그인과 이슈 등록 · 127.0.0.1 입력 페이지 |
| `plugin/.claude-plugin/` · `hooks/` · `skills/` · `types/` | Claude 쪽 매니페스트, `/slidev-panel` 패널, 명령 |
| `plugin/.codex-plugin/` · `codex/` | Codex 쪽 매니페스트, MCP 설정, 스킬 |
| `.claude-plugin/marketplace.json` · `.agents/plugins/marketplace.json` | 플러그인 목록(마켓) |
| `apps/hossam-open-with-slidev-for-ai/` | 소개 페이지. 이 줄과 다음 줄의 파일은 [hossam-main](https://github.com/leekh4232/hossam-main) 저장소에 있고, 그 저장소의 `main`에 push하면 공개됨. 명령과 필요한 앱은 README와 함께 고침. 용량 · 확인 범위 · 개인 정보는 README에만 둠 |
| `apps/hossam-open-with-slidev-for-ai/manual.html` · `manual.css` · `img/manual/` · `samples/` | 그림이 든 사용법 매뉴얼과 실습 파일. 명령, 메뉴 이름, 화면이 바뀌면 함께 고침. 그림은 macOS의 Claude Code에서 찍음 |

## 이름

- 보이는 이름: Hossam Open with Slidev for AI
- 설치용 이름: 플러그인 `slidev-for-ai`, 마켓 `hossam-slidev-for-ai`. 두 앱에서 같음
- 기존 `open-with-slidev-for-claude` · `open-with-slidev-for-codex` · `open-with-slidev`와 겹치지 않아 함께 설치돼도 따로 끄고 지울 수 있음
- 짧게 정한 까닭: 도구 이름이 `mcp__plugin_<플러그인>_slidev__slidev_themes`로 길어지는데 AI가 받는 도구 이름은 64자까지임

## 설치 프로그램의 원칙

- 시스템 Node.js, 전역 npm, PATH를 바꾸지 않고 관리자 권한을 쓰지 않음
- 새 버전은 `releases/`와 `app.new`에 다 만든 뒤 `app` 이름만 바꿔 끼움. 그 전에 실패하면 이전 설치가 그대로 남음
- 앱 설정은 사본을 만든 뒤 고치고, 이 프로그램의 항목만 넣고 뺌. 읽을 수 없는 설정 파일은 고치지 않음
- 제거는 등록된 경로가 지금 제거하는 `app`일 때만 등록과 플러그인 사본을 지움. `HOME`이 달라도 `CLAUDE_CONFIG_DIR` · `CODEX_HOME`이 같으면 다른 설치본의 등록이 보이기 때문임
- 다른 제품의 등록은 사용자가 동의할 때만 끊음. 물을 수 없는 실행에서는 알리기만 함
- 윈도우의 전용 폴더도 사용자 폴더 바로 아래에 둠. AppData는 스토어(MSIX) 앱에서 다른 곳으로 이어질 수 있음

## 자동 업데이트

- 서버가 뜰 때 마지막 확인에서 하루가 지났으면 `installer/update.js`를 따로 띄움. 묻고 받고 설치하는 일은 모두 그 프로세스가 하고, 서버는 `update.json`만 읽음
- 최신 정식 릴리스의 태그에 있는 `install.sh` · `install.ps1`을 `SLIDEV_FOR_AI_REF`(태그)와 `SLIDEV_FOR_AI_AUTO`(잠금을 가진 pid)를 주어 실행함. `SLIDEV_FOR_AI_AUTO`가 있으면 `setup.js`는 질문하거나 새로 등록하지 않음
- 이전 버전의 `update.js`가 새 버전의 설치 스크립트를 부름. 두 환경 변수, `install-state.js`의 파일 이름과 모양, `setup.js`가 찍는 `[5/5]` · `- ` · `끝내지 못했습니다: `를 바꾸면 이전 버전에서 올라오지 못하거나 알림이 빠짐
- 끄면 확인도 하지 않음. 끈 사람은 GitHub에 접속하지 않기를 바랄 수 있고, 설정의 뜻이 하나여야 설명하기 쉬움
- Claude는 로컬 마켓의 상대 경로 플러그인을 `plugins/cache`의 사본이 아니라 `app`에서 바로 읽어 다시 등록하지 않음([Plugin loading](https://code.claude.com/docs/en/plugins/loading)). 2026-12-24에 macOS에서 실행 중인 서버의 경로로도 확인함
- Codex는 사본의 스킬과 매니페스트를 쓰므로 `plugin add`로 바꿈. 이 명령은 꺼 둔 플러그인을 다시 켜서([manager.rs](https://github.com/openai/codex/blob/main/codex-rs/core-plugins/src/manager.rs)) 켜져 있을 때만 부름
- Orca는 대화와의 연결이 끊기면 부모 관계와 환경 변수 `ORCA_PROVIDER_TREE`로 하위 프로세스를 찾아 끝냄. 서버는 곧바로 끝나는 프로세스를 거치고 그 변수를 빼서 `update.js`를 띄움. 2026-12-26에 Orca의 `orca-provider-exec`로 둘 중 하나만 하면 함께 끝나는 것을 확인함
- `update.json`의 `tries`는 설치 실패, `cuts`는 이어서 끊긴 횟수임. 끊긴 것은 새 버전의 결함이 아니므로 그만두는 근거로 쓰지 않음
- Windows의 Codex는 서버를 Job Object에 넣어 대화가 끝나면 업데이트도 함께 끝날 수 있음. 이때 이전 버전이 남고 하루 뒤에 다시 시도함
- 받은 파일은 HTTPS와 GitHub 계정만 믿음. 릴리스에 서명이나 해시가 없어 태그를 옮기면 옮긴 코드가 설치됨. 이미 공개한 태그를 옮기지 않음

## 앱만 설치한 컴퓨터에서 등록되는 근거

2026-12-23에 macOS의 Claude 19.39161.4, ChatGPT 26.1215.22330의 앱 파일과 공식 문서를 읽어 확인함. 같은 날 macOS에서 임시 설정으로 설치해 두 앱의 실행 파일로 등록되는 것까지 봄. 실제 설정으로도 1번 설치해 두 앱에서 미리보기와 HTML · PDF 내보내기까지 봄. Windows는 두 앱이 없는 컴퓨터에서 설치와 제거만 봄. Claude에 실행 파일이 없는 경우와 Windows의 앱 등록은 돌려 보지 않음

- Claude: 앱이 Code 탭용 실행 파일을 `Application Support/Claude/claude-code/<버전>/<해시>/`에 내려받음(윈도우는 앱의 사용자 데이터 폴더). 설정은 CLI와 같은 `~/.claude`를 씀([Shared configuration](https://code.claude.com/docs/en/desktop#shared-configuration))
- Claude에 실행 파일이 없을 때: `settings.json`에 로컬 마켓과 플러그인을 적음. 로컬 마켓에 상대 경로로 든 플러그인은 설치 명령 없이 세션이 시작될 때 읽힘([Plugin loading](https://code.claude.com/docs/en/plugins/loading))
- ChatGPT: macOS는 앱 안의 `Resources/codex-cli`에, 윈도우는 앱이 켜질 때 복사하는 `%LOCALAPPDATA%\OpenAI\Codex\bin\<해시>\codex.exe`에 실행 파일이 있음. 설정은 `~/.codex`를 씀([Windows app](https://learn.chatgpt.com/docs/windows/windows-app))

## 데스크톱 앱 없이 등록되는 근거

2026-12-24에 문서와 배포본을 읽어 확인함. 실제 설치와 등록은 돌려 보지 않음

확인한 사실

- Claude: 터미널, 데스크톱 앱의 로컬 세션, VS Code 확장이 같은 설정 파일을 읽어 사용자 범위로 설치한 플러그인을 함께 씀([Discover plugins](https://code.claude.com/docs/en/discover-plugins)). VS Code 확장은 자기 실행 파일을 따로 가짐([VS Code](https://code.claude.com/docs/en/vs-code))
- Claude 실행 파일: VS Code 확장 2.1.357은 `resources/native-binary/claude`(윈도우는 `claude.exe`). npm 패키지는 `bin/claude.exe`. 공식 설치는 `~/.local/bin`([Setup](https://code.claude.com/docs/en/setup))
- Codex: CLI와 IDE 확장이 `~/.codex/config.toml`을 함께 씀([Config basics](https://developers.openai.com/codex/config-basic)). 플러그인은 앱, CLI, IDE 확장에서 쓸 수 있음([Changelog](https://developers.openai.com/codex/changelog)). 두 문서는 원문이 아니라 검색 요약으로 봄
- Codex 실행 파일: VS Code 확장 26.51218.51550은 `bin/macos-aarch64/codex`, `bin/windows-x86_64/codex.exe`. npm 패키지는 `bin/codex.js`. 공식 설치는 `~/.local/bin`, 윈도우는 `%LOCALAPPDATA%\Programs\OpenAI\Codex\bin`([install.sh](https://chatgpt.com/codex/install.sh), [install.ps1](https://chatgpt.com/codex/install.ps1))

추정

- Intel Mac과 ARM 윈도우의 Codex 확장도 `bin/<플랫폼>/` 아래에 실행 파일이 있음
- VS Code는 창을 다시 열면 두 확장이 새 플러그인을 읽음
- 윈도우의 npm 전역 명령은 `node_modules`와 같은 폴더에 있음

## 불편한 점 보내기

- 모든 Hossam 앱의 [공통 규격](https://github.com/leekh4232/hossam-repo-sync/blob/main/docs/feedback-spec.md)을 따름. 문구와 오류 처리를 바꾸려면 규격부터 확인함
- 토큰은 디스크에 적지 않고 MCP 서버 프로세스의 메모리에만 둠. 규격은 운영체제의 자격 증명 저장소를 함수로만 부르게 하는데, 의존성 없는 Node.js에는 그 함수가 없음
- AI가 대신 보내는 길을 만들지 않음. `slidev_feedback`은 인자를 받지 않고, 페이지 주소를 돌려주지도 기록하지도 않음
- 페이지는 한 번 쓰는 값으로만 들어오고, 그 뒤의 요청은 열쇠 · `Host` · `Origin`이 모두 맞아야 함. 쿠키는 포트를 가리지 않아 쓰지 않음
- 쓰던 글은 `data/feedback-draft.json`에 둠. 모든 대화가 함께 쓰므로 페이지는 `claims/feedback.json`을 차지한 대화 하나에서만 엶

## 도움말

- 패널의 「도움말」 단추와 `slidev_help` 도구가 `plugin/server/mcp.js`의 `MANUAL` 주소 하나를 엶
- `apps/hossam-open-with-slidev-for-ai/manual.html`의 이름을 바꾸지 않음. 이미 설치된 버전의 도움말이 끊김

## 버전을 올릴 때

- Slidev · 테마 · Playwright: `runtime/package.json`을 고치고 그 폴더에서 `npm install --package-lock-only --ignore-scripts`로 잠금 파일을 다시 만듦. 잠금 파일에 든 패키지의 `engines`를 모아 `find-npm.js`의 조건과 README의 버전 안내를 맞춤
- 전용 Node.js: 두 설치 스크립트의 버전과 SHA-256을 `https://nodejs.org/dist/<버전>/SHASUMS256.txt`의 값으로 함께 바꿈
- Slidev를 올리면 `slidevEnv`(전역 설치 판정), `vite-cache.js`(캐시 위치), `build-html.js`(빌드 청크 이름), `export-timeout.js`(내보내기 코드의 위치와 `page.goto` 줄)가 기대는 Slidev 내부 코드가 그대로인지 확인함
- 플러그인: 두 `plugin.json`의 `version`을 같은 값으로 올리고 `CHANGELOG.md`의 `## [미배포]`를 버전과 날짜로 바꿈
- 배포: 태그는 `v<버전>`이고 그 안의 `plugin.json` 버전과 같아야 함. 정식 릴리스로 공개하는 순간 자동 업데이트가 사용자에게 설치함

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

모든 시험은 주인의 승인을 받은 뒤 가장 작은 범위로 1번 함. 사용자 설정을 건드리지 않게 `HOME`(윈도우는 `USERPROFILE`), `CLAUDE_CONFIG_DIR`, `CODEX_HOME`을 임시 폴더로 바꾸고, 물려받은 변수가 새지 않게 `env -i`로 실행함

- 병합 전 가지의 설치: 환경 변수 `SLIDEV_FOR_AI_REF`에 가지 이름을 넣고 그 가지의 `install.sh`를 실행함
- 서버: 설치된 사본에서 `node --test ~/.slidev-for-ai/app/plugin/test/server.test.js`
- 테마 경로: `node --test plugin/test/theme-path.test.js`. Windows의 경로 처리를 흉내 내며 Slidev를 띄우지 않음
- 테마 받기: `node --test plugin/test/npm-install.test.js`. 가짜 npm을 쓰며 인터넷에 연결하지 않음
- 내보내기 시간 제한과 Vite 캐시의 자리: `node --test plugin/test/export-timeout.test.js plugin/test/vite-cache.test.js`. 가짜 Slidev를 씀
- 내보내기의 결과 자리, 취소, 끊긴 기록: `node --test plugin/test/export-rules.test.js`. 가짜 Slidev를 씀
- 이름의 `%`: `node --test plugin/test/percent-names.test.js`. 요청 주소를 바로잡는 함수만 봄
- 이름의 `#` · `'` · `?`: `node --test plugin/test/hash-names.test.js`. 폴더를 대신할 링크와 슬라이드 id만 봄
- 자동 업데이트: `node --test plugin/test/update.test.js`(macOS). 가짜 릴리스와 임시 사용자 폴더를 쓰며 인터넷에 연결하지 않음
- 제거: `node --test plugin/test/uninstall.test.js`(macOS). 이 컴퓨터의 Claude와 Codex 실행 파일을 쓰지만 설정은 임시 폴더의 것임
- 불편한 점 보내기: `node --test plugin/test/feedback.test.js`. 가짜 서버를 쓰며 GitHub에 연결하지 않음
- 매니페스트와 패널: `claude plugin validate plugin`, `claude plugin test plugin`

## 문서 규칙

- `README.md`는 처음 쓰는 사람을 기준으로 높임말로, 나머지 문서는 개조식으로 씀
- 공식 제품이 아니라는 안내를 README에서 빼지 않음
