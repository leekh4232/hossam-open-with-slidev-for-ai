// 설치 · 업데이트 · 제거의 본체. install.sh 와 install.ps1 이 Node.js 를 준비한 뒤 부름
//   node setup.js install <find-npm.js 가 찍은 JSON 파일>
//   node setup.js uninstall   (폴더의 나머지는 부른 스크립트가 지움)
//
// ~/.slidev-for-ai
//   app/        이 저장소의 사본. 두 앱이 여기를 플러그인 목록(마켓)으로 읽음. 새 버전은 app.new 에 다 만든 뒤 이름만 바꿔 끼움
//   releases/   버전을 고정한 Slidev · 기본 테마 · Playwright. 설치할 때마다 새 폴더를 만듦
//   node/       전용 Node.js (쓸 만한 것이 없을 때만)
//   browsers/   내보내기에 쓰는 Chromium
//   data/       플러그인이 쓰는 내장 테마 · 포트 기록 · 로그
//   backups/    앱 설정을 고치기 전의 사본
//   그 밖의 잠금과 업데이트 기록은 plugin/server/install-state.js 에 있음
const path = require('path')
const fs = require('fs')
const { spawnSync } = require('child_process')
const { claude, chatgpt } = require('./apps.js')
const { APP, DAY, ROOT, liveSessions, lock, lockOwner, newer, readJson, unlock, versionOf } = require('../plugin/server/install-state.js')

const WIN = process.platform === 'win32'
const AUTO = Number(process.env.SLIDEV_FOR_AI_AUTO)   // 자동 업데이트(update.js)가 불렀으면 잠금을 가진 그 프로세스의 pid
const RELEASES = path.join(ROOT, 'releases')
const BROWSERS = path.join(ROOT, 'browsers')
const NPM_CACHE = path.join(ROOT, 'npm-cache')
const runtimeFile = app => path.join(app, 'plugin', 'server', 'runtime.json')
const remove = p => fs.rmSync(p, { recursive: true, force: true, maxRetries: 3 })

function step(command, args, options, message) {
  const { status, error } = spawnSync(command, args, { stdio: ['ignore', 'inherit', 'inherit'], windowsHide: true, ...options })
  if (status !== 0) throw new Error(`${message}${error ? ` (${error.message})` : ''}`)
}

/** Slidev 묶음을 새 폴더에 설치함. 다 되기 전에는 아무것도 이 폴더를 가리키지 않음 */
function installRelease(source, { node, npm }) {
  const release = path.join(RELEASES, String(Date.now()))
  // npm 의 전역 설치와 같은 모양(<prefix>/lib/node_modules, 윈도우는 <prefix>/node_modules). 까닭은 slidev.js 의 slidevEnv 에 있음
  const lib = path.join(release, 'lib')
  const modules = path.join(lib, 'node_modules')
  try {
    fs.mkdirSync(lib, { recursive: true })
    // 이 버전의 서버가 띄우는 보조 스크립트. app 이 새 버전으로 바뀐 뒤에도 열려 있던 대화가 제 버전의 것을 쓰게 함
    fs.cpSync(path.join(source, 'plugin', 'server'), path.join(release, 'server'), { recursive: true })
    for (const f of ['package.json', 'package-lock.json']) fs.copyFileSync(path.join(source, 'runtime', f), path.join(lib, f))
    console.log('[3/5] Slidev와 기본 테마를 설치합니다. 몇 분 걸릴 수 있습니다.')
    step(node, [npm, 'ci', '--ignore-scripts', '--no-audit', '--no-fund', '--cache', NPM_CACHE], { cwd: lib }, 'Slidev를 설치하지 못했습니다. 인터넷 연결과 디스크 공간을 확인하세요.')
    console.log('[4/5] 내보내기에 쓰는 브라우저를 설치합니다.')
    step(node, [path.join(modules, 'playwright-chromium', 'cli.js'), 'install', '--only-shell', 'chromium'], { env: { ...process.env, PLAYWRIGHT_BROWSERS_PATH: BROWSERS } }, '브라우저를 설치하지 못했습니다. 인터넷 연결과 디스크 공간을 확인하세요.')
  } catch (e) {
    remove(release)
    throw e
  } finally { remove(NPM_CACHE) }
  return { release, runtime: { node, npm, modules, prefix: WIN ? lib : release, server: path.join(release, 'server'), browsers: BROWSERS, data: path.join(ROOT, 'data') } }
}

/** 플러그인을 이 컴퓨터의 Node.js 경로로 고쳐 app 자리에 끼움. 실패하면 이전 app 을 되돌림 */
function installApp(source, runtime) {
  const next = `${APP}.new`, old = `${APP}.old`
  remove(next)
  for (const d of ['.claude-plugin', '.agents', 'plugin', 'installer']) fs.cpSync(path.join(source, d), path.join(next, d), { recursive: true })
  fs.writeFileSync(runtimeFile(next), JSON.stringify(runtime, null, 2))
  const edit = (file, change) => {
    const json = JSON.parse(fs.readFileSync(file, 'utf8'))
    change(json.mcpServers.slidev)
    fs.writeFileSync(file, JSON.stringify(json, null, 2))
  }
  edit(path.join(next, 'plugin', '.claude-plugin', 'plugin.json'), s => { s.command = runtime.node })
  // Codex 는 플러그인을 자기 폴더에 복사해 씀. runtime.json 이 늘 지금 것이도록 서버는 app 의 것을 실행하게 함
  edit(path.join(next, 'plugin', 'codex', 'mcp.json'), s => { s.command = runtime.node; s.args = [path.join(APP, 'plugin', 'server', 'mcp.js')] })

  if (!fs.existsSync(APP) && fs.existsSync(old)) fs.renameSync(old, APP)   // 지난번에 바꿔 끼우다 멈춘 경우
  try {
    remove(old)
    if (fs.existsSync(APP)) fs.renameSync(APP, old)
    fs.renameSync(next, APP)
  } catch (e) {
    if (!fs.existsSync(APP) && fs.existsSync(old)) fs.renameSync(old, APP)
    throw new Error(`새 버전으로 바꾸지 못했습니다. Claude와 ChatGPT 앱, VS Code, 터미널의 claude와 codex를 모두 끝내고 다시 실행하세요. (${e.message})`)
  }
  fs.writeFileSync(path.join(ROOT, 'node-path'), runtime.node)
}

/** 지금 것과 바로 전 것, 열려 있는 대화가 쓰는 것만 남김. 0.2.0 이하의 서버는 쓰는 것을 적지 않으므로 바로 전 것은 늘 남김 */
function cleanUp(runtimes, { nodes = true } = {}) {
  const used = [...runtimes, ...liveSessions()]
  const keep = dir => name => used.some(r => [r.modules, r.node].some(p => p.startsWith(path.join(dir, name) + path.sep)))
  for (const dir of [RELEASES, ...(nodes ? [path.join(ROOT, 'node')] : [])]) {
    if (!fs.existsSync(dir)) continue
    for (const name of fs.readdirSync(dir).filter(n => !keep(dir)(n))) try { remove(path.join(dir, name)) } catch { /* 윈도우에서 쓰는 중. 다음 설치 때 지움 */ }
  }
  try { remove(`${APP}.old`) } catch { /* 위와 같음 */ }
  // 중간에 꺼진 설치가 남긴 임시 폴더. 하루가 안 된 것은 다른 설치가 쓰고 있을 수 있음
  for (const dir of fs.readdirSync(ROOT).filter(n => n.startsWith('tmp.')).map(n => path.join(ROOT, n))) {
    try { if (Date.now() - fs.statSync(dir).mtimeMs > DAY) remove(dir) } catch { /* 위와 같음 */ }
  }
}

async function waitForLock() {
  for (let told = false; !lock(); told = true) {
    if (!told) console.log('자동 업데이트나 다른 설치가 진행 중입니다. 끝날 때까지 기다립니다.')
    await new Promise(r => setTimeout(r, 2000))
  }
}

/** 예 · 아니요. 답할 사람이 없으면 null */
async function ask(question) {
  if (!process.stdin.isTTY) return null
  const rl = require('readline').createInterface({ input: process.stdin, output: process.stdout })
  const answer = await new Promise(resolve => { rl.question(`${question} [y/N] `, resolve); rl.on('close', () => resolve('')) })
  rl.close()
  return /^(y|yes|예|네|ㅛ)$/i.test(answer.trim())
}

function backUp() {
  const dir = path.join(ROOT, 'backups', new Date().toISOString().replace(/[:.]/g, '-'))
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 })
  for (const f of [...claude.configFiles, ...chatgpt.configFiles]) if (fs.existsSync(f)) fs.copyFileSync(f, path.join(dir, path.basename(f)))
  return dir
}

/** 자동 업데이트의 앱 쪽 마무리. 이미 켜져 있는 등록만 새 버전에 맞추고, 새로 등록하거나 다른 제품의 등록을 끊지 않음
 *  Claude 는 로컬 마켓의 플러그인을 app 에서 바로 읽으므로 할 일이 없음 */
function refreshApps(runtimes) {
  let current = false
  try { current = chatgpt.refresh() } catch (e) { console.log(`- ${chatgpt.name}에 새 버전을 알리지 못했습니다. Codex를 쓰는 앱을 끝내고 설치 명령을 다시 실행하세요. (${e.message})`) }
  cleanUp(runtimes, { nodes: current })   // 갱신하지 않은 사본에는 이전 전용 Node.js 의 경로가 적혀 있을 수 있음
}

async function install(nodeFile) {
  const source = path.dirname(__dirname)
  if (!AUTO) {
    await waitForLock()
    process.on('exit', unlock)
  } else if (!newer(versionOf(source), versionOf(APP))) throw new Error('설치된 것보다 높은 버전이 아닙니다.')
  const previous = readJson(runtimeFile(APP))   // 처음 설치면 null
  const { release, runtime } = installRelease(source, JSON.parse(fs.readFileSync(nodeFile, 'utf8')))
  try {
    if (AUTO && lockOwner() !== AUTO) throw new Error('다른 설치가 시작돼 멈췄습니다.')
    installApp(source, runtime)
  } catch (e) { remove(release); throw e }

  console.log('[5/5] 앱에 등록합니다.')
  const backup = backUp()
  const runtimes = [runtime, previous].filter(Boolean)
  if (AUTO) return refreshApps(runtimes)
  const done = [], notes = []
  const apps = [claude, chatgpt], missing = apps.filter(a => !a.installed())
  if (missing.length === apps.length) notes.push('등록할 곳을 찾지 못했습니다. Claude 데스크톱 앱, ChatGPT 데스크톱 앱, Claude Code, Codex 가운데 하나를 설치한 뒤 같은 명령을 다시 실행하세요.')
  else for (const app of missing) notes.push(`${app.name}는 찾지 못해 건너뛰었습니다. 설치한 뒤 같은 명령을 다시 실행하면 등록됩니다.`)
  for (const app of apps.filter(a => !missing.includes(a))) {
    try { app.register(APP); done.push(app) } catch (e) { notes.push(`${app.name}에 등록하지 못했습니다. ${e.message}`) }
  }
  cleanUp(runtimes)
  unlock()   // 아래 질문에 답하지 않고 두어도 다른 설치를 막지 않게
  for (const app of done) {
    for (const c of app.conflicts()) {
      console.log(`\n${app.name}에 같은 일을 하는 ${c.label}이 이미 있습니다. 함께 두면 같은 도구가 두 벌 보여 AI가 엉뚱한 쪽을 부를 수 있습니다.`)
      const yes = await ask(`${c.label}을 끊을까요? ${c.effect}`)
      if (!yes) { notes.push(`${app.name}의 ${c.label}은 그대로 두었습니다.${yes === null ? ' 끊으려면 터미널에서 설치 명령을 다시 실행해 답하세요.' : ''}`); continue }
      try { c.cut(); console.log('끊었습니다.') } catch (e) { notes.push(`${app.name}의 ${c.label}을 끊지 못했습니다. ${e.message}`) }
    }
  }

  console.log(`\n설치했습니다: ${ROOT}`)
  console.log(`앱 설정의 이전 사본: ${backup}`)
  for (const n of notes) console.log(`- ${n}`)
  if (done.length) {
    console.log(`\n${done.map(a => a.name).join('와 ')}에 등록했습니다. 쓰던 것을 다시 여세요.`)
    console.log('- 데스크톱 앱: 완전히 끝냈다가 다시 열기\n- VS Code: 창을 닫았다가 다시 열기\n- 터미널: claude나 codex를 끝냈다가 다시 실행하기')
    console.log('새 대화에서 이렇게 말해 보세요: "세 쪽짜리 슬라이드를 만들어서 열어 줘"')
  }
}

async function uninstall() {
  await waitForLock()   // 풀지 않음. 부른 스크립트가 폴더를 지울 때 함께 없어짐
  backUp()
  for (const app of [claude, chatgpt]) {
    try {
      const other = app.unregister(APP)
      if (other) console.log(`- ${app.name}: 다른 설치본(${other})의 등록이라 지우지 않고 남겼습니다.`)
    } catch (e) { console.log(`- ${app.name}: ${e.message}`) }
  }
  // 긴 경로가 많은 폴더는 여기서 지움. 실행 중인 전용 Node.js 가 든 나머지는 부른 스크립트가 지움
  for (const d of ['releases', 'browsers', 'data', 'app']) remove(path.join(ROOT, d))
}

const [mode, arg] = process.argv.slice(2)
Promise.resolve().then(() => (mode === 'uninstall' ? uninstall() : install(arg))).catch(e => {
  console.error(`\n끝내지 못했습니다: ${e.message}`)
  if (mode === 'install') console.error('이전에 설치한 것이 있으면 그대로 쓸 수 있습니다.')
  process.exitCode = 1
})
