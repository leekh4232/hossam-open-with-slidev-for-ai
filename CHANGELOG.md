# 변경 기록

## [0.2.0] - 2026-12-23

### 추가

- 「불편한 점 보내기」. `slidev_feedback` 도구나 `/slidev-panel`의 단추를 누르면 기본 브라우저에 입력 페이지가 열리고, 사용자가 쓴 글을 GitHub 로그인 뒤 이 저장소의 공개 이슈로 등록함

## [0.1.0] - 2026-12-23

### 추가

- [hossam-open-with-slidev-for-vscode](https://github.com/leekh4232/hossam-open-with-slidev-for-vscode)의 Claude Code · Codex 플러그인 0.3.1을 옮겨 독립 패키지로 만듦. 설치용 이름은 두 앱 모두 `slidev-for-ai@hossam-slidev-for-ai`
- 한 줄 설치 프로그램(macOS · Windows). Node.js, Slidev 53.5.2, 기본 테마, 내보내기용 브라우저를 `~/.slidev-for-ai`에 설치하고 Claude와 ChatGPT 앱에 등록함
- 같은 명령으로 업데이트, `uninstall`로 제거
- VS Code 확장의 연결이나 이전 플러그인이 있으면 끊을지 물음

### 변경

- 전역에 설치한 Slidev와 Playwright 대신 전용 폴더의 것을 씀. 프로젝트에 설치된 Slidev가 있으면 그것을 먼저 쓰는 것은 그대로임
- 내장 테마 · 포트 기록 · 로그를 `~/.slidev-for-ai/data`에 두고 Claude와 ChatGPT가 함께 씀
