# Hossam Open with Slidev for AI

Claude와 ChatGPT 데스크톱 앱, Claude Code, Codex에서 "슬라이드 만들어 줘"라고 말하면, 마크다운 슬라이드를 [Slidev](https://sli.dev)로 띄우고 HTML · PDF · PPTX · PNG로 저장해 주는 플러그인입니다. VS Code나 옵시디언이 없어도 됩니다.

[소개 페이지](https://hossam.kr/apps/hossam-open-with-slidev-for-ai/)에서 설치 명령을 복사할 수 있습니다. 처음이라면 [그림으로 보는 사용법](https://hossam.kr/apps/hossam-open-with-slidev-for-ai/manual.html)을 보며 따라 하세요.

> **Windows의 Claude · ChatGPT 앱에서 보이는지와, macOS에서 데스크톱 앱 없이 Claude Code나 Codex에만 하는 등록은 아직 확인하지 못했습니다.** macOS에서는 Claude와 ChatGPT 앱에서 미리보기와 HTML · PDF 저장까지 확인했습니다. Windows에서는 설치와 제거, Claude Code와 Codex 명령줄 등록, 미리보기와 HTML · PDF · PNG · PPTX · MD 저장을 확인했습니다. 슬라이드 도구가 보이지 않으면 [이슈](https://github.com/leekh4232/hossam-open-with-slidev-for-ai/issues)로 알려 주세요.

## 설치

아래 가운데 하나가 먼저 설치되어 있어야 합니다.

- [Claude 데스크톱 앱](https://claude.com/download)
- [ChatGPT 데스크톱 앱](https://chatgpt.com/download)
- [Claude Code](https://code.claude.com/docs/en/setup): 터미널용이나 VS Code 확장
- [Codex](https://developers.openai.com/codex): 터미널용이나 VS Code 확장

GitHub Copilot은 지원하지 않습니다.

그다음 아래 명령 한 줄을 터미널에 붙여 넣고 Enter를 누릅니다. Node.js나 Git을 미리 설치할 필요가 없고, 관리자 암호도 묻지 않습니다.

### macOS

「터미널」 앱을 열고 붙여 넣습니다. macOS 13.5 이상이 필요합니다.

```sh
curl -fsSL https://raw.githubusercontent.com/leekh4232/hossam-open-with-slidev-for-ai/main/install.sh | sh
```

### Windows

시작 메뉴에서 「PowerShell」을 열고 붙여 넣습니다. 관리자 권한으로 열지 않아도 됩니다.

```powershell
irm https://raw.githubusercontent.com/leekh4232/hossam-open-with-slidev-for-ai/main/install.ps1 | iex
```

### 설치가 끝난 뒤

1. 쓰던 것을 다시 엽니다. 데스크톱 앱은 완전히 끝냈다가 다시 열고, VS Code는 창을 닫았다가 다시 열고, 터미널은 `claude`나 `codex`를 끝냈다가 다시 실행합니다.
2. 새 대화를 시작합니다. Claude 데스크톱은 「Code」 탭, ChatGPT 데스크톱은 Codex를 씁니다. 이 컴퓨터에서 실행하는 로컬 대화여야 합니다.
3. "세 쪽짜리 슬라이드를 만들어서 열어 줘"라고 말합니다.

미리보기는 데스크톱 앱에서는 앱 안의 브라우저에, 앱 안에 브라우저가 없는 터미널과 VS Code에서는 기본 브라우저에 열립니다.

## 사용법

설치부터 발표까지 그림을 보며 따라 하는 실습은 [사용법 매뉴얼](https://hossam.kr/apps/hossam-open-with-slidev-for-ai/manual.html)에 있습니다.

말로 요청하면 AI가 필요한 도구를 골라 씁니다. md 파일을 고치면 열어 둔 화면에 바로 반영됩니다.

- "lecture.md 슬라이드로 열어 줘"
- "띄워 둔 슬라이드 목록 보여 줘"
- "이 덱을 PDF로 내보내 줘. 비밀번호는 1234로"
- "미리보기 꺼 줘"

Claude에서는 `/slidev-panel`을 입력하면 폴더 안의 슬라이드가 옆 패널에 나오고, 버튼으로 열기 · 중지 · 내보내기를 할 수 있습니다.

### 도움말

`/slidev-panel` 아래쪽의 「도움말」을 누르면 [사용법 매뉴얼](https://hossam.kr/apps/hossam-open-with-slidev-for-ai/manual.html)이 기본 브라우저에 열립니다. 패널이 없는 ChatGPT와 Codex에서는 "슬라이드 도움말 열어 줘"라고 말합니다.

### 불편한 점 보내기

"불편한 점 보내기 열어 줘"라고 말하거나 `/slidev-panel`의 「불편한 점 보내기」를 누르면 기본 브라우저에 입력 페이지가 열립니다. 제목과 내용을 직접 쓰고 전송을 누르면 이 저장소에 **공개 이슈**로 등록됩니다. AI가 대신 쓰거나 보내지 않습니다.

- 처음 보낼 때 GitHub 로그인이 필요합니다. 브라우저에 열린 GitHub 페이지에 화면의 코드를 입력하면 이어서 전송됩니다.
- 로그인 정보는 저장하지 않습니다. 대화가 끝나거나 앱을 끄면 로그아웃되므로 새 대화에서는 다시 로그인합니다.
- 쓰던 글은 이 컴퓨터에 남아 있어, 페이지를 닫아도 다음에 이어 쓸 수 있습니다.

### 도구

| 도구 | 하는 일 |
|:--|:--|
| `slidev_open` | 덱을 띄우고 주소를 돌려줍니다. 덱마다 포트를 하나씩 씁니다 |
| `slidev_list` | 띄워 둔 덱을 보여 줍니다. 폴더를 주면 그 안의 덱도 찾습니다 |
| `slidev_stop` | 덱 하나의 서버를 끕니다 |
| `slidev_build` | 덱 옆에 `html` · `pdf` · `pptx` · `png` · `md`로 저장합니다. `all`은 HTML과 PDF를 함께 만듭니다 |
| `slidev_themes` | 내장 테마 32종의 이름을 보여 줍니다 |
| `slidev_help` | 사용법 매뉴얼을 기본 브라우저에 열고 주소를 돌려줍니다 |
| `slidev_feedback` | 「불편한 점 보내기」 입력 페이지를 기본 브라우저에 엽니다 |

### 설정

| Claude 플러그인 설정 | Codex 환경 변수 | 기본값 | 설명 |
|:--|:--|:--|:--|
| 시작 포트 | `SLIDEV_PORT` | `3130` | 쓰는 중이면 다음 빈 포트를 씁니다 |
| 자동 업데이트 | `SLIDEV_AUTO_UPDATE` | 켜짐 | 환경 변수는 `off`로 적으면 꺼집니다. 끄면 새 버전을 확인하지도 않습니다 |
| 기본 테마 | `SLIDEV_DEFAULT_THEME` | 비어 있음 | 프런트매터에 `theme`이 없는 덱에 씁니다. 내장 테마 이름이나 테마 폴더의 절대 경로를 적습니다 |

## 업데이트와 제거

### 자동 업데이트

> **0.2.0 이하를 쓰고 있다면 설치 명령을 한 번 다시 실행해야 합니다.** 자동 업데이트는 0.3.0부터 들어 있습니다.

앱이나 대화를 열 때 하루에 한 번 새 정식 버전이 있는지 확인하고, 있으면 뒤에서 설치합니다. 띄워 둔 미리보기와 내보내기는 끊기지 않으며, 다음에 새로 여는 대화부터 새 버전을 씁니다.

- 업데이트했거나 실패하면 AI의 답변으로 한 번 알려 줍니다. Claude에서는 `/slidev-panel` 맨 아래에서 현재 버전과 상태를 볼 수 있습니다.
- 실패해도 이전 버전을 그대로 쓸 수 있습니다. 하루 뒤에 다시 시도하고, 같은 버전을 세 번 실패하면 멈춘 뒤 설치 명령을 실행하라고 알려 줍니다. 컴퓨터를 끄는 등으로 중간에 끊긴 것은 실패로 세지 않고 계속 시도합니다.
- 업데이트 한 번에 수백 MB를 받을 수 있습니다.
- 끄려면 Claude 플러그인 설정에서 「자동 업데이트」를 끄거나, Codex 환경 변수 `SLIDEV_AUTO_UPDATE`를 `off`로 둡니다. Claude와 Codex가 설치 폴더 하나를 함께 쓰므로, **둘 다 쓴다면 양쪽에서 꺼야 합니다.**

설치 명령을 다시 실행해도 업데이트됩니다. 새 버전을 다 받은 뒤에 바꾸므로, 중간에 실패해도 이전 버전을 계속 쓸 수 있습니다.

### 제거

제거할 때는 Claude와 ChatGPT 앱, VS Code, 터미널의 `claude`와 `codex`를 끝내고 아래 명령을 실행합니다. 전용 폴더와 이 프로그램이 앱에 넣은 등록만 지우며, 직접 만든 md 파일과 내보낸 결과물은 그대로 둡니다. 앱에 등록된 것이 다른 폴더에 설치한 것이면 그 등록은 남기고 화면에 알려 줍니다.

macOS:

```sh
curl -fsSL https://raw.githubusercontent.com/leekh4232/hossam-open-with-slidev-for-ai/main/install.sh | sh -s -- uninstall
```

Windows:

```powershell
& ([scriptblock]::Create((irm https://raw.githubusercontent.com/leekh4232/hossam-open-with-slidev-for-ai/main/install.ps1))) uninstall
```

## 컴퓨터에서 바뀌는 것

설치한 것은 모두 사용자 폴더의 `.slidev-for-ai` 한 곳에 들어가고 1GB쯤 차지합니다. 업데이트하면 바로 전 버전과 열려 있는 대화가 쓰는 버전을 남겨 두어 1.5GB 이상이 될 수 있습니다. 이미 있는 Node.js, 전역 npm 패키지, PATH는 바꾸지 않습니다.

| 항목 | 내용 |
|:--|:--|
| Node.js | 알맞은 버전(22.22 이상의 22, 24.11 이상의 24, 26 이상의 짝수 버전)이 있으면 그것을 쓰고, 없으면 공식 배포본 24.24.0을 받아 SHA-256을 확인합니다 |
| Slidev | 53.5.2와 기본 테마. 슬라이드가 든 프로젝트에 Slidev가 설치돼 있으면 그쪽을 씁니다 |
| 브라우저 | PDF · PPTX · PNG 내보내기에 쓰는 Chromium |
| Claude 설정 | `~/.claude/settings.json`에 플러그인 항목 두 개를 넣습니다 |
| ChatGPT · Codex 설정 | `~/.codex/config.toml`에 플러그인 항목을 넣습니다 |

Slidev는 슬라이드가 든 폴더에 작은 작업 폴더 `node_modules/.slidev`를 만듭니다. 지워도 되며, 다음에 열 때 다시 생깁니다.

앱 설정을 고치기 전의 사본은 `.slidev-for-ai/backups`에 둡니다. 설정에 든 개인 정보도 함께 복사되므로 이 폴더를 다른 사람에게 보내지 마세요.

## VS Code 확장이나 옵시디언 플러그인과 함께 쓰기

세 제품은 저장 폴더가 서로 다르고, 이미 쓰는 포트는 건너뛰므로 함께 설치해도 됩니다. 이 프로그램은 3130번부터, 다른 둘은 3030번부터 씁니다.

VS Code 안의 Claude Code나 Codex에서 말로 슬라이드를 만들려면 이 프로그램을 씁니다. VS Code 확장은 0.18부터 AI와 연결되지 않습니다.

예전에 VS Code 확장을 Claude나 Codex에 연결해 두었거나 예전 플러그인(Hossam Open with Slidev for Claude · Codex)을 설치했다면 같은 도구가 두 벌 보입니다. 설치 프로그램이 이를 찾으면 끊을지 묻고, 동의할 때만 끊습니다.

## 문제 해결

- **슬라이드 도구가 보이지 않을 때**: 「설치가 끝난 뒤」의 1번처럼 다시 엽니다. 그래도 없으면 설치 명령을 다시 실행하고 마지막에 나오는 안내를 확인합니다.
- **Claude나 Codex를 나중에 설치했을 때**: 설치 명령을 다시 실행하면 새로 설치한 것에도 등록됩니다.
- **등록하지 못했다고 나올 때**: Claude Code나 Codex를 최신 버전으로 업데이트한 뒤 설치 명령을 다시 실행합니다.
- **쓰던 Node.js를 지우거나 버전을 바꿨을 때**: 설치 명령을 다시 실행합니다.
- **미리보기가 저절로 꺼질 때**: 미리보기는 띄운 대화가 끝나면 함께 꺼집니다. 다시 열어 달라고 하면 됩니다.
- **클라우드 대화에서 안 될 때**: 이 컴퓨터에서 실행하는 대화에서만 동작합니다.

## 개인 정보

이 프로그램은 개인 정보를 모으거나 슬라이드 내용을 외부로 보내지 않습니다. 설치할 때 GitHub, nodejs.org, npm, Playwright 배포 서버에서 파일을 받고, 내장 테마와 PDF 비밀번호 도구는 처음 쓸 때 npm에서 받습니다. 대화 내용은 Claude와 ChatGPT의 정책을 따릅니다.

자동 업데이트가 켜져 있으면 하루에 한 번 GitHub에 최신 버전을 묻고, 새 버전이 있으면 설치할 때와 같은 곳에서 파일을 받습니다. 로그인 정보나 슬라이드의 이름, 경로, 내용은 보내지 않습니다. 다른 웹사이트에 접속할 때처럼 인터넷 주소(IP)는 그 서버에 전달됩니다.

「불편한 점 보내기」에서 전송을 누를 때만 직접 쓴 제목과 내용, 앱 이름과 버전, 운영체제 이름과 버전을 GitHub로 보냅니다. 보내는 정보는 전송하기 전에 화면에 모두 나오고, 덱의 내용이나 경로, 파일 이름은 붙이지 않습니다. 등록된 글과 보낸 GitHub 계정은 누구나 볼 수 있습니다. GitHub에서 앱에 준 허용은 [GitHub 설정](https://github.com/settings/apps/authorizations)에서 거둘 수 있습니다.

개인이 만든 MIT 라이선스 프로그램이며 Anthropic, OpenAI, Slidev의 공식 제품이 아닙니다.
