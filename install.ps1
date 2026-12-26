# Hossam Open with Slidev for AI 설치 프로그램 (Windows, PowerShell 5.1 이상)
#   설치 · 업데이트: irm https://raw.githubusercontent.com/leekh4232/hossam-open-with-slidev-for-ai/main/install.ps1 | iex
#   제거:            & ([scriptblock]::Create((irm https://raw.githubusercontent.com/leekh4232/hossam-open-with-slidev-for-ai/main/install.ps1))) uninstall
# 여기서는 Node.js 만 준비하고 나머지는 installer/setup.js 가 함. install.sh 와 같은 순서이므로 한쪽을 고치면 다른 쪽도 고칠 것
# iex 로 실행되므로 exit 를 쓰지 않음(창이 닫힘). BOM 을 붙이지 않음(irm 으로 받으면 첫 줄이 깨짐)
param([string]$Mode = 'install')

& {
  param($Mode)
  $ErrorActionPreference = 'Stop'
  $repo = 'leekh4232/hossam-open-with-slidev-for-ai'
  $ref = if ($env:SLIDEV_FOR_AI_REF) { $env:SLIDEV_FOR_AI_REF } else { 'main' }   # 병합하기 전의 가지를 시험할 때와, 자동 업데이트가 릴리스 태그(refs/tags/…)를 받을 때 씀
  if ($ref -notlike 'refs/*') { $ref = "refs/heads/$ref" }
  $nodeVersion = 'v24.24.0'
  $sha = @{
    arm64 = 'e182bd1026a6811c5ef22d8380dcc0bbb78006f752ee911f830f9b418e0da22f'
    x64   = '97cde0e6f2bfc44422cdb37ea507ca06f257b8bd70852ee532d44684e46561fc'
  }
  # AppData 는 스토어 앱마다 따로 보일 수 있어 사용자 폴더 바로 아래를 씀
  $root = Join-Path $env:USERPROFILE '.slidev-for-ai'
  $tmp = $null

  function Get-File($url, $out, $message) {
    try { (New-Object Net.WebClient).DownloadFile($url, $out) } catch { throw "$message 인터넷 연결을 확인하세요. ($($_.Exception.Message))" }
  }
  # 압축 파일은 폴더 하나로 싸여 있음. 그 폴더의 경로를 돌려줌
  function Expand-Zip($zip, $dir) {
    [IO.Compression.ZipFile]::ExtractToDirectory($zip, $dir)
    (Get-ChildItem -LiteralPath $dir -Directory | Select-Object -First 1).FullName
  }
  # 쓸 수 있는 Node.js 면 { node, npm } 을 파일에 적고 $true
  function Test-Node($node, $source, $out) {
    $json = & $node (Join-Path $source 'installer\find-npm.js') $node
    if ($LASTEXITCODE -ne 0) { return $false }
    [IO.File]::WriteAllText($out, "$json")
    return $true
  }

  try {
    # 한글 사용자 이름이 든 경로를 node 의 출력에서 그대로 읽으려면 UTF-8 이어야 함
    $encoding = [Console]::OutputEncoding
    [Console]::OutputEncoding = New-Object Text.UTF8Encoding $false
    [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
    Add-Type -AssemblyName System.IO.Compression.FileSystem

    if ($Mode -eq 'uninstall') {
      if (-not (Test-Path -LiteralPath $root)) { Write-Host '설치된 것이 없습니다.'; return }
      $nodePath = Join-Path $root 'node-path'
      $setup = Join-Path $root 'app\installer\setup.js'
      if ((Test-Path -LiteralPath $nodePath) -and (Test-Path -LiteralPath $setup)) {
        $node = [IO.File]::ReadAllText($nodePath)
        if (-not (Test-Path -LiteralPath $node)) { throw "Node.js 가 없어졌습니다($node). 설치 명령을 다시 실행한 뒤 제거하세요." }
        & $node $setup uninstall
        if ($LASTEXITCODE -ne 0) { return }
      }
      try { Remove-Item -LiteralPath $root -Recurse -Force } catch { throw "Claude나 Codex가 파일을 쓰고 있어 $root 폴더를 다 지우지 못했습니다. Claude와 ChatGPT 앱, VS Code, 터미널의 claude와 codex를 모두 끝내고 제거 명령을 다시 실행하세요." }
      Write-Host '제거했습니다. 직접 만든 md 파일과 내보낸 결과물은 그대로 있습니다. Claude와 ChatGPT 앱, VS Code, 터미널의 claude와 codex는 끝냈다가 다시 여세요.'
      return
    }
    if ($Mode -ne 'install') { throw "모르는 명령입니다: $Mode" }

    $tmp = Join-Path $root ('tmp.' + [IO.Path]::GetRandomFileName())
    New-Item -ItemType Directory -Force -Path $tmp | Out-Null

    Write-Host '[1/5] 설치 파일을 받습니다.'
    Get-File "https://codeload.github.com/$repo/zip/$ref" "$tmp\source.zip" '설치 파일을 받지 못했습니다.'
    $source = Expand-Zip "$tmp\source.zip" "$tmp\source"

    Write-Host '[2/5] Node.js 를 확인합니다.'
    $node = (Get-Command node -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1).Source
    $usable = $false
    if ($node) { try { $usable = Test-Node $node $source "$tmp\node.json" } catch { $usable = $false } }
    if ($usable) {
      Write-Host "      설치된 Node.js 를 씁니다: $node"
    } else {
      $nodeDir = Join-Path $root "node\$nodeVersion"
      $node = Join-Path $nodeDir 'node.exe'
      if (-not (Test-Path -LiteralPath $node)) {
        $arch = if (($env:PROCESSOR_ARCHITECTURE -eq 'ARM64') -or ($env:PROCESSOR_ARCHITEW6432 -eq 'ARM64')) { 'arm64' } else { 'x64' }
        Write-Host "      전용 Node.js $nodeVersion 을 받습니다. 이미 설치된 Node.js 는 바꾸지 않습니다."
        Get-File "https://nodejs.org/dist/$nodeVersion/node-$nodeVersion-win-$arch.zip" "$tmp\node.zip" 'Node.js 를 받지 못했습니다.'
        if ((Get-FileHash -LiteralPath "$tmp\node.zip" -Algorithm SHA256).Hash -ne $sha[$arch]) { throw '받은 Node.js 의 SHA-256 이 공식 값과 다릅니다. 설치하지 않았습니다.' }
        $unpacked = Expand-Zip "$tmp\node.zip" "$tmp\node"
        New-Item -ItemType Directory -Force -Path (Join-Path $root 'node') | Out-Null
        Move-Item -LiteralPath $unpacked -Destination $nodeDir
      }
      if (-not (Test-Node $node $source "$tmp\node.json")) { throw '전용 Node.js 를 실행하지 못했습니다. Windows 10 이상이 필요합니다.' }
    }
    $ErrorActionPreference = 'Continue'   # 출력을 파일로 돌리거나 PowerShell ISE 에서 실행하면 npm 의 안내(stderr)가 오류로 바뀌어 여기서 끊김
    & $node (Join-Path $source 'installer\setup.js') install "$tmp\node.json"
  } catch {
    Write-Host "`n설치 프로그램을 끝내지 못했습니다: $($_.Exception.Message)" -ForegroundColor Red
  } finally {
    if ($tmp) { Remove-Item -LiteralPath $tmp -Recurse -Force -ErrorAction SilentlyContinue }
    if ($encoding) { [Console]::OutputEncoding = $encoding }
  }
} $Mode
