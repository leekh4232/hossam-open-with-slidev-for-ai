// Slidev 찾기 · 테마 준비 · 설정. 미리보기(preview.js)와 내보내기(export.js)가 함께 씀
const path = require('path')
const fs = require('fs')
const os = require('os')
const { AsyncLocalStorage } = require('async_hooks')
const { spawn, spawnSync } = require('child_process')

const CATALOG = require('./themes.json')
const claims = require('./claims.js')
const { alive } = require('./install-state.js')
// 설치 프로그램(installer/setup.js)이 이 파일 옆에 쓰는 값: { modules, prefix, server, browsers, node, npm, data }. VS Code 확장이 이 코드를 함께 쓸 때는 파일이 없음
const RUNTIME = fs.existsSync(path.join(__dirname, 'runtime.json')) ? require('./runtime.json') : null

/** 사용자에게 그대로 보여 줄 오류 (스택 없이 메시지만 전달) */
class ToolError extends Error {}

// 플러그인 설정값이 비면 "${user_config.…}" 글자가 그대로 올 수 있어 빈 값으로 봄
const env = name => { const v = (process.env[name] || '').trim(); return v.startsWith('${') ? '' : v }
const DATA = env('SLIDEV_DATA') || (RUNTIME ? RUNTIME.data : path.join(os.homedir(), '.slidev-for-ai', 'data'))
const HELPERS = (RUNTIME && RUNTIME.server) || __dirname   // 따로 실행하는 스크립트의 폴더. app 은 대화 중에 새 버전으로 바뀔 수 있어 버전마다 둔 사본을 씀
const START_PORT = Number(env('SLIDEV_PORT')) || 3130
const DEFAULT_THEME = env('SLIDEV_DEFAULT_THEME')
const THEMES_DIR = path.join(DATA, 'themes')
const TOOLS_DIR = path.join(DATA, 'tools')

// ---------- 프로젝트와 Slidev ----------
function hasSlidevDep(dir) {
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8'))
    return Boolean((pkg.dependencies || {})['@slidev/cli'] || (pkg.devDependencies || {})['@slidev/cli'])
  } catch { return false }
}
/** 덱 폴더에서 위로 올라가며 Slidev 프로젝트 루트를 찾음. 없으면 덱 폴더 */
function findRoot(file) {
  for (let dir = path.dirname(file); ; dir = path.dirname(dir)) {
    if (fs.existsSync(path.join(dir, 'node_modules', '.bin', 'slidev')) || hasSlidevDep(dir)) return dir
    if (dir === path.dirname(dir)) return path.dirname(file)
  }
}
/** startDir 에서 위로 올라가며 node_modules/<pkg> 를 찾음. 없으면 null */
function findLocalPackage(startDir, pkg) {
  for (let dir = startDir; ; dir = path.dirname(dir)) {
    const p = path.join(dir, 'node_modules', pkg)
    if (fs.existsSync(path.join(p, 'package.json'))) return p
    if (dir === path.dirname(dir)) return null
  }
}
/** 전용 폴더에 설치된 패키지 폴더. 없으면 null */
function runtimePackage(pkg) {
  const dir = RUNTIME && path.join(RUNTIME.modules, pkg)
  return dir && fs.existsSync(dir) ? dir : null
}
const slidevPkgOk = dir => Boolean(dir) && fs.existsSync(path.join(dir, 'bin', 'slidev.mjs')) && fs.existsSync(path.join(dir, 'dist', 'index.mjs'))
/** 쓸 @slidev/cli 폴더: 프로젝트에 설치된 것(버전을 고정한 저장소 존중) → 전용 폴더 */
function findSlidev(root) {
  const found = [findLocalPackage(root, '@slidev/cli'), runtimePackage('@slidev/cli')].find(slidevPkgOk)
  if (!found) throw new ToolError('전용 Slidev 를 찾지 못했습니다. 설치 명령을 다시 실행하세요: https://github.com/leekh4232/hossam-open-with-slidev-for-ai#설치')
  return found
}
/** Slidev 프로세스에 줄 환경 변수.
 *  npm_config_prefix: Slidev 는 자기가 전역 npm 폴더에 있는지 보고 의존성을 찾는 방식을 정함. 전용 폴더를 그 자리로 알려 주지 않으면 HTML 내보내기나 다른 드라이브의 덱에서 Vue 등을 찾지 못함
 *  PLAYWRIGHT_BROWSERS_PATH: 프로젝트에 Playwright 가 있으면 그 브라우저를 쓰게 건드리지 않음 */
function slidevEnv(root) {
  if (!RUNTIME) return {}
  return { npm_config_prefix: RUNTIME.prefix, ...(!findLocalPackage(root, 'playwright-chromium') && { PLAYWRIGHT_BROWSERS_PATH: RUNTIME.browsers }) }
}
/** Slidev 를 띄우는 node 인자. vite-cache.js 는 OWS_PORT 마다 Vite 캐시를 나누고, glob-fix.js 는 "[01] 과목" 같은 대괄호 경로에서 컴포넌트를, percent-fix.js 는 "50% 할인.md" 같은 이름의 덱과 그림을, hash-fix.js 는 "C# 수업" 같은 폴더를 찾게 함 */
const slidevArgs = pkg => [...['vite-cache.js', 'glob-fix.js', 'percent-fix.js', 'hash-fix.js'].flatMap(f => ['-r', path.join(HELPERS, f)]), path.join(pkg, 'bin', 'slidev.mjs')]
/** Slidev 를 root 에서 돌릴 때 적는 덱 경로. "-" 로 시작하면 Slidev 가 옵션으로 읽어 ./ 를 붙임 */
function entryArg(root, file) { const rel = path.relative(root, file); return rel.startsWith('-') ? `./${rel}` : rel }

/** 디스크에 적힌 그대로의 경로. macOS 는 같은 한글 이름을 NFC · NFD 둘 다로 열어 주는데, Vite 는 디스크의 이름을 쓰므로 다르게 넘기면 HTML 을 만들지 못함
 *  링크한 md 는 원본으로 바꾸지 않음(결과는 링크 옆에 둠). Windows 는 앱마다 C:\ 와 c:\ 로 다르게 부르므로 하나로 맞춤 */
function diskPath(p) {
  if (process.platform === 'win32') return path.resolve(p).replace(/^[a-z]:/, drive => drive.toUpperCase())
  if (process.platform !== 'darwin') return path.resolve(p)
  if (!fs.lstatSync(p).isSymbolicLink() || fs.statSync(p).isDirectory()) return fs.realpathSync.native(p)
  const dir = fs.realpathSync.native(path.dirname(p)), plain = name => name.normalize('NFC').toLowerCase()
  return path.join(dir, fs.readdirSync(dir).find(name => plain(name) === plain(path.basename(p))))
}

// ---------- 자식 프로세스 ----------
/** pid 와 그 아래 프로세스를 모두 끝냄. pid 는 detached 로 띄운 것이어야 함 (POSIX 는 프로세스 그룹으로 끝냄) */
function killTree(pid) {
  if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(pid), '/T', '/F'], { windowsHide: true })
  else try { process.kill(-pid, 'SIGTERM') } catch { /* 이미 끝남 */ }
}
const running = new Set()   // 돌고 있는 내보내기 · 설치의 pid
const cancelSignal = new AsyncLocalStorage()   // 지금 하는 일의 AbortSignal. 앱이 요청을 취소하면 그 일이 띄운 명령을 끝냄
function checkCancelled() { if (cancelSignal.getStore()?.aborted) throw new ToolError('취소했습니다') }
/** 끝날 때까지 기다리는 명령. 성공하면 출력 줄들, 실패하면 "<what>: <원인>" 으로 던짐 */
function run(what, command, args, opts = {}) {
  checkCancelled()
  return new Promise((resolve, reject) => {
    // stdin 은 닫음: 표준 입력은 MCP 통신에 쓰이고, Slidev 가 질문하며 멈추는 것도 막음
    const child = spawn(command, args, { ...opts, stdio: ['ignore', 'pipe', 'pipe'], detached: process.platform !== 'win32', windowsHide: true, env: { ...process.env, NO_COLOR: '1', ...opts.env } })
    let text = ''
    for (const s of [child.stdout, child.stderr]) s.setEncoding('utf8').on('data', d => { text += d })
    if (child.pid) running.add(child.pid)
    const signal = cancelSignal.getStore(), stop = () => killTree(child.pid)
    signal?.addEventListener('abort', stop)
    child.on('error', e => reject(new ToolError(`${what}: ${e.message}`)))
    child.on('close', code => {
      running.delete(child.pid)
      signal?.removeEventListener('abort', stop)
      const lines = text.replace(/\x1b\[[0-9;]*m/g, '').split(/[\r\n]+/).map(l => l.trim()).filter(Boolean)
      code === 0 ? resolve(lines) : reject(new ToolError(`${what}: ${causeOf(lines) || `종료 코드 ${code}`}`))
    })
  })
}
/** 실패한 명령의 출력에서 원인으로 보이는 줄. 스택과, 정상 실행에도 찍히는 FloatingVue 경고는 건너뜀 */
function causeOf(lines) {
  const useful = lines.filter(l => !/^at /.test(l) && !l.includes('Failed to patch FloatingVue'))
  return [...useful].reverse().find(l => /error|not found|cannot|could not|failed|invalid|enoent|eacces/i.test(l)) || useful[useful.length - 1] || ''
}

// ---------- 세션끼리 겹치지 않게 ----------
// MCP 서버는 Claude 세션마다 따로 뜸. 포트 · 설치 같은 공용 자원은 DATA/claims/<이름>.json 을 배타적으로 만든 쪽이 가짐
const CLAIMS = path.join(DATA, 'claims')
const { claim, claimFile, readClaim, release, stale } = claims(CLAIMS)

// ---------- 테마 ----------
/** 맨 위 프런트매터의 글. 없으면 '' */
const frontmatter = text => text.match(/^\uFEFF?---[ \t]*\r?\n([\s\S]*?)\r?\n---/)?.[1] ?? ''
/** 프런트매터의 theme 값. 없거나 비었으면(null, ~ 포함) null. 따옴표와 줄 끝 주석은 뗌 */
function frontmatterTheme(text) {
  const raw = frontmatter(text).match(/^(['"]?)theme\1[ \t]*:[ \t]+(.*)$/m)?.[2] ?? ''
  const quoted = raw.match(/^(['"])(.*?)\1/)
  if (quoted) return quoted[2] || null
  const value = raw.replace(/(^|\s)#.*$/, '').trim()
  return /^(null|~)?$/i.test(value) ? null : value
}
/** Slidev 가 폴더로 보는 테마 값인가 (./, ../, /, themes/내테마, @/themes/내테마, C:\). @로 시작하는 나머지는 npm 패키지 이름임 */
const isPathLike = v => /^(\.|@[\\/])/.test(v) || (v[0] !== '@' && /[\\/]/.test(v))
/** Slidev 에 넘기는 테마 경로. Slidev 는 / 가 있어야 경로로 보고, C:\테마 처럼 역슬래시만 있으면 잘못된 패키지 이름으로 봄 */
const themePath = p => (process.platform === 'win32' ? p.replace(/\\/g, '/') : p)
/** 덱에 적은 테마 경로를 --theme 로 넘길 꼴로. # 이 든 폴더는 절대 경로로 받아야 hash-fix.js 가 바꿀 수 있음 */
const pathTheme = (v, file) => themePath(/[#?]/.test(v) && v[0] !== '@' ? path.resolve(path.dirname(file), v) : v)
const themeCandidates = name => (name.startsWith('@') || name.startsWith('slidev-theme-') ? [name] : [`@slidev/theme-${name}`, `slidev-theme-${name}`])
const catalogEntry = name => CATALOG.find(t => t.id === name || themeCandidates(name).includes(t.pkg)) || null

/** npm 이 dir 에 pkg 를 다 설치했는가. npm 은 모든 파일을 푼 뒤에 dir/package.json 에 적음. 패키지 폴더는 받는 중에도 있음 */
function installed(dir, pkg) {
  try { return pkg in JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8')).dependencies && fs.existsSync(path.join(dir, 'node_modules', pkg, 'package.json')) } catch { return false }
}
/** npm 패키지를 dir 에 설치하고 그 폴더를 돌려줌. 이미 있으면 그대로 씀. extra 는 함께 설치할 '이름@버전'. 여러 세션의 npm 이 같은 폴더를 동시에 건드리지 않게 하나씩 돌림 */
async function npmInstall(what, dir, pkg, version, extra = []) {
  const target = path.join(dir, 'node_modules', pkg)
  if (installed(dir, pkg)) return target
  while (!claim('npm')) { checkCancelled(); await new Promise(r => setTimeout(r, 500)) }
  try {
    if (installed(dir, pkg)) return target   // 기다리는 동안 다른 세션이 설치함
    fs.rmSync(target, { recursive: true, force: true })   // 받다가 끊긴 폴더가 있으면 npm 이 설치된 것으로 봄
    fs.mkdirSync(dir, { recursive: true })
    if (!fs.existsSync(path.join(dir, 'package.json'))) fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ name: 'open-with-slidev-cache', private: true }, null, 2))
    // legacy-peer-deps: 테마의 peer(@slidev/cli 등)를 끌어오지 않게. fetch-*: 느린 회선에서 끊기지 않게. ignore-scripts: 받은 패키지가 설치 중에 명령을 실행하지 못하게
    await run(what, process.execPath, [RUNTIME.npm, 'install', '--save-exact', '--ignore-scripts', '--legacy-peer-deps', '--no-audit', '--no-fund', '--no-progress', '--fetch-retries=5', '--fetch-timeout=600000', `${pkg}@${version}`, ...extra], { cwd: dir })
    return target
  } finally { release('npm') }
}
/** Slidev 에 --theme 로 넘길 값. ''이면 프런트매터나 Slidev 기본값을 그대로 씀. 내장 테마는 처음 쓸 때 내려받음 */
async function prepareTheme(file, root) {
  const fm = frontmatterTheme(fs.readFileSync(file, 'utf8'))
  const name = fm || DEFAULT_THEME
  if (!name) return ''
  if (name === 'none') return fm ? '' : name
  if (isPathLike(name)) return fm === pathTheme(name, file) ? '' : pathTheme(name, file)
  if (themeCandidates(name).some(c => findLocalPackage(path.dirname(file), c) || findLocalPackage(root, c))) return fm ? '' : name
  const entry = catalogEntry(name)
  if (!entry) {
    throw new ToolError(`테마 '${name}' 가 프로젝트에 설치돼 있지 않고 내장 목록에도 없습니다. ${/^(hossam|jussam)$/.test(name)
      ? 'hossam 테마는 github.com/leekh4232/slidev-themes 를 받은 뒤 theme: ./slidev-themes/hossam 처럼 경로로 적으세요.'
      : 'slidev_themes 의 이름을 쓰거나, 테마 폴더를 경로(./my-theme)로 적으세요.'}`)
  }
  const bundled = runtimePackage(entry.pkg)   // 기본 테마는 함께 설치돼 있음
  if (bundled) return themePath(bundled)
  // vite 는 vite.config 를 가진 테마(neversink 등)가 필요로 함
  return themePath(await npmInstall(`테마 '${entry.id}' 를 내려받지 못했습니다`, THEMES_DIR, entry.pkg, entry.version, ['vite@8.4.2']))
}

module.exports = { CATALOG, CLAIMS, DATA, HELPERS, RUNTIME, START_PORT, TOOLS_DIR, ToolError, alive, cancelSignal, causeOf, checkCancelled, claim, claimFile, diskPath, entryArg, env, findRoot, findSlidev, frontmatterTheme, killTree, npmInstall, prepareTheme, readClaim, release, run, running, slidevArgs, slidevEnv, stale }
