# 변경 기록

## [0.3.0] - 2026-12-24

### 추가

- 자동 업데이트. 앱이나 대화를 열 때 하루에 한 번 GitHub의 최신 정식 릴리스를 확인하고, 새 버전이 있으면 그 릴리스 태그의 코드를 뒤에서 설치함. 열려 있는 미리보기와 내보내기는 그대로 두고 새로 여는 대화부터 새 버전을 씀
- 업데이트 결과 알림. 설치했거나 실패하면 도구 결과에 한 번 붙이고, `/slidev-panel` 맨 아래에 현재 버전과 상태를 보임
- 자동 업데이트 끄기. Claude 플러그인 설정의 「자동 업데이트」, Codex 환경 변수 `SLIDEV_AUTO_UPDATE=off`. 끄면 새 버전을 확인하지도 않음

### 변경

- 설치 · 업데이트 · 제거가 한 번에 하나만 돎. 다른 것이 진행 중이면 설치 명령은 끝날 때까지 기다림
- 열려 있는 대화가 쓰는 Slidev와 Node.js는 업데이트할 때 지우지 않음
- 미리보기와 내보내기의 보조 스크립트를 버전마다 따로 두어, 열려 있던 대화가 업데이트 뒤에도 제 버전의 것을 씀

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
