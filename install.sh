#!/bin/sh
# Hossam Open with Slidev for AI 설치 프로그램 (macOS)
#   설치 · 업데이트: curl -fsSL https://raw.githubusercontent.com/leekh4232/hossam-open-with-slidev-for-ai/main/install.sh | sh
#   제거:            curl -fsSL https://raw.githubusercontent.com/leekh4232/hossam-open-with-slidev-for-ai/main/install.sh | sh -s -- uninstall
# 여기서는 Node.js 만 준비하고 나머지는 installer/setup.js 가 함. install.ps1 과 같은 순서이므로 한쪽을 고치면 다른 쪽도 고칠 것
set -eu

REPO=leekh4232/hossam-open-with-slidev-for-ai
REF=${SLIDEV_FOR_AI_REF:-main}   # 병합하기 전의 가지를 시험할 때와, 자동 업데이트가 릴리스 태그(refs/tags/…)를 받을 때 씀
case $REF in refs/*) ;; *) REF=refs/heads/$REF ;; esac
NODE_VERSION=v24.24.0
SHA_ARM64=a729e07b7a04780eaf657544ab0a6d6c25a64a06f835cbc4caf50d9fe4126e14
SHA_X64=584e8ea7a28ae61bd74d550c23883026b6febf7c0def35588a0ff62128875272
ROOT=$HOME/.slidev-for-ai

fail() { printf '\n설치 프로그램을 끝내지 못했습니다: %s\n' "$1" >&2; exit 1; }

# 파이프로 실행하면 표준 입력이 이 스크립트이므로, 질문에 답할 수 있게 터미널을 이어 줌
run_setup() {
  if [ -t 1 ] && (: </dev/tty) 2>/dev/null; then "$NODE" "$@" </dev/tty; else "$NODE" "$@" </dev/null; fi
}

uninstall() {
  [ -d "$ROOT" ] || { echo '설치된 것이 없습니다.'; return; }
  if [ -f "$ROOT/node-path" ] && [ -f "$ROOT/app/installer/setup.js" ]; then
    NODE=$(cat "$ROOT/node-path")
    [ -x "$NODE" ] || fail "Node.js 가 없어졌습니다($NODE). 설치 명령을 다시 실행한 뒤 제거하세요."
    run_setup "$ROOT/app/installer/setup.js" uninstall || exit 1
  fi
  rm -rf "$ROOT"
  echo '제거했습니다. 직접 만든 md 파일과 내보낸 결과물은 그대로 있습니다. Claude와 ChatGPT 앱, VS Code, 터미널의 claude와 codex는 끝냈다가 다시 여세요.'
}

install() {
  mkdir -p "$ROOT"
  chmod 700 "$ROOT"
  TMP=$(mktemp -d "$ROOT/tmp.XXXXXX")
  trap 'rm -rf "$TMP"' EXIT
  trap 'exit 1' INT TERM HUP

  echo '[1/5] 설치 파일을 받습니다.'
  curl -fsSL --retry 3 "https://codeload.github.com/$REPO/tar.gz/$REF" -o "$TMP/source.tgz" || fail '설치 파일을 받지 못했습니다. 인터넷 연결을 확인하세요.'
  mkdir "$TMP/source"
  tar -xzf "$TMP/source.tgz" -C "$TMP/source" --strip-components 1 || fail '받은 설치 파일을 풀지 못했습니다.'

  echo '[2/5] Node.js 를 확인합니다.'
  # node 명령이 있어도 버전 관리 도구가 오류를 낼 수 있어 실패를 그대로 "없음"으로 봄
  NODE=$(command -v node || true)
  if [ -n "$NODE" ] && "$NODE" "$TMP/source/installer/find-npm.js" "$NODE" >"$TMP/node.json" 2>/dev/null; then
    echo "      설치된 Node.js 를 씁니다: $NODE"
  else
    NODE_DIR=$ROOT/node/$NODE_VERSION
    NODE=$NODE_DIR/bin/node
    if ! "$NODE" -v >/dev/null 2>&1; then
      # Rosetta 로 열린 터미널은 uname 이 x86_64 를 답함
      if [ "$(uname -m)" = arm64 ] || [ "$(sysctl -n hw.optional.arm64 2>/dev/null || true)" = 1 ]; then ARCH=arm64 SHA=$SHA_ARM64; else ARCH=x64 SHA=$SHA_X64; fi
      echo "      전용 Node.js $NODE_VERSION 을 받습니다. 이미 설치된 Node.js 는 바꾸지 않습니다."
      curl -fsSL --retry 3 "https://nodejs.org/dist/$NODE_VERSION/node-$NODE_VERSION-darwin-$ARCH.tar.gz" -o "$TMP/node.tgz" || fail 'Node.js 를 받지 못했습니다. 인터넷 연결을 확인하세요.'
      echo "$SHA  $TMP/node.tgz" | shasum -a 256 -c - >/dev/null 2>&1 || fail '받은 Node.js 의 SHA-256 이 공식 값과 다릅니다. 설치하지 않았습니다.'
      mkdir "$TMP/node"
      tar -xzf "$TMP/node.tgz" -C "$TMP/node" --strip-components 1 || fail 'Node.js 를 풀지 못했습니다.'
      "$TMP/node/bin/node" -v >/dev/null 2>&1 || fail '이 macOS 에서는 Node.js 24 가 실행되지 않습니다. macOS 13.5 이상이 필요합니다.'
      mkdir -p "$ROOT/node"
      rm -rf "$NODE_DIR"
      mv "$TMP/node" "$NODE_DIR"
    fi
    "$NODE" "$TMP/source/installer/find-npm.js" "$NODE" >"$TMP/node.json" || fail '전용 Node.js 에서 npm 을 찾지 못했습니다.'
  fi
  run_setup "$TMP/source/installer/setup.js" install "$TMP/node.json" || exit 1
}

# 받다가 끊긴 스크립트가 반만 실행되지 않게 맨 끝에서 부름
main() {
  [ "$(uname -s)" = Darwin ] || fail '이 명령은 macOS 용입니다. Windows 에서는 README 의 PowerShell 명령을 쓰세요.'
  [ "$(id -u)" != 0 ] || fail 'sudo 없이 실행하세요. 관리자 권한이 필요하지 않습니다.'
  case ${1:-install} in
    install) install ;;
    uninstall) uninstall ;;
    *) fail "모르는 명령입니다: $1" ;;
  esac
}
main "$@"
