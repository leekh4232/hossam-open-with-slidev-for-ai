// Claude(데스크톱 앱의 Code 탭 · Claude Code)와 ChatGPT(데스크톱 앱의 Codex · Codex)에 플러그인을 등록하고 지움
// 실행 파일은 데스크톱 앱, 터미널 명령, VS Code 확장의 순서로 찾음. 셋이 같은 설정을 쓰므로 하나로 등록하면 됨. 확인한 버전과 근거는 CLAUDE.md 에 있음
const path = require('path')
const fs = require('fs')
const os = require('os')
const { spawnSync } = require('child_process')

const MARKET = 'hossam-slidev-for-ai'
const ID = `slidev-for-ai@${MARKET}`
const WIN = process.platform === 'win32'
const HOME = os.homedir()
const LOCAL = process.env.LOCALAPPDATA || path.join(HOME, 'AppData', 'Local')
const ROAMING = process.env.APPDATA || path.join(HOME, 'AppData', 'Roaming')

const read = f => { try { return fs.readFileSync(f, 'utf8') } catch { return '' } }
const ls = dir => { try { return fs.readdirSync(dir).map(n => path.join(dir, n)) } catch { return [] } }
const packages = prefix => ls(path.join(LOCAL, 'Packages')).filter(p => path.basename(p).startsWith(prefix))   // 스토어(MSIX) 앱의 폴더
const newestFirst = files => files.filter(f => fs.existsSync(f)).sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs)

/** bin 이 .js 면(npm 으로 설치한 Codex) 지금 Node.js 로 실행함 */
function run(bin, args) {
  const [command, first] = bin.endsWith('.js') ? [process.execPath, [bin]] : [bin, []]
  const r = spawnSync(command, [...first, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 120000, windowsHide: true })
  return { ok: r.status === 0, out: r.stdout || '', why: (r.stderr || r.stdout || (r.error && r.error.message) || '').trim().split('\n').pop() }
}
/** 실제로 실행되는 첫 후보. 없으면 null */
const firstWorking = bins => bins.find(b => run(b, ['--version']).ok) || null
// 뒤의 폴더는 공식 설치 위치. 데스크톱 앱이 띄운 자동 업데이트의 PATH 에는 없을 수 있음
const COMMAND_DIRS = [...(process.env.PATH || '').split(path.delimiter).filter(Boolean), path.join(HOME, '.local', 'bin'), ...(WIN ? [path.join(LOCAL, 'Programs', 'OpenAI', 'Codex', 'bin')] : ['/opt/homebrew/bin', '/usr/local/bin'])]
/** 터미널 명령의 후보. npmFile 은 npm 이 설치한 패키지 안의 실행 파일로, 윈도우의 npm 명령(.cmd)은 바로 실행할 수 없어 대신 씀 */
function commands(name, npmFile) {
  const files = COMMAND_DIRS.flatMap(d => (WIN ? [path.join(d, `${name}.exe`), path.join(d, 'node_modules', npmFile)] : [path.join(d, name)])).filter(f => fs.existsSync(f))
  // node 명령이 PATH 에 없어도 실행되게, .js 로 이어지는 링크는 .js 로 바꿈
  return [name, ...files.map(f => { const real = fs.realpathSync(f); return real.endsWith('.js') ? real : f })]
}
/** VS Code 에 설치된 확장의 폴더 */
const vscodeExtensions = id => ['.vscode', '.vscode-insiders'].flatMap(d => ls(path.join(HOME, d, 'extensions'))).filter(p => path.basename(p).startsWith(`${id}-`))
/** 앱이 플러그인을 복사해 둔 폴더. 등록을 지워도 남음 */
const removeCache = dir => fs.rmSync(path.join(dir, 'plugins', 'cache', MARKET), { recursive: true, force: true })
/** 두 경로가 같은 폴더인가. Codex 는 링크를 푼 경로로, Claude 는 받은 그대로 적음 */
function samePath(a, b) {
  const [x, y] = [a, b].map(p => { try { return fs.realpathSync.native(p) } catch { return path.resolve(p) } })
  return WIN ? x.toLowerCase() === y.toLowerCase() : x === y
}
const must = r => { if (!r.ok) throw new Error(r.why) }

// VS Code 확장이 등록하는 이름과, 0.15 이하에서 쓰던 옛 이름
const MCP_NAMES = ['hossam-open-with-slidev', 'open-with-slidev']
const mcpConflict = (name, cut) => ({ label: `VS Code 확장의 연결(${name})`, effect: 'AI와의 연결만 끊고, VS Code 확장의 미리보기와 내보내기는 그대로 둡니다.', cut })

// ---------- Claude ----------
const claudeDir = process.env.CLAUDE_CONFIG_DIR || path.join(HOME, '.claude')
const claudeSettings = path.join(claudeDir, 'settings.json')
const claudeJson = path.join(process.env.CLAUDE_CONFIG_DIR || HOME, '.claude.json')
const OLD_CLAUDE_PLUGIN = 'open-with-slidev-for-claude@open-with-slidev'

const claudeSupport = () => (WIN ? [...packages('Claude_').map(p => path.join(p, 'LocalCache', 'Roaming', 'Claude')), path.join(ROAMING, 'Claude')] : [path.join(HOME, 'Library', 'Application Support', 'Claude')])
let claudeBin
/** 앱이 Code 탭을 위해 내려받은 실행 파일: claude-code/<버전>/[<해시>/]claude.app/Contents/MacOS/claude (윈도우는 claude.exe). 없으면 터미널의 claude, VS Code 확장에 든 것 */
function findClaude() {
  if (claudeBin === undefined) {
    const versions = claudeSupport().flatMap(d => ls(path.join(d, 'claude-code')))
    const exe = WIN ? ['claude.exe'] : [path.join('claude.app', 'Contents', 'MacOS', 'claude'), 'claude']
    claudeBin = firstWorking([
      ...newestFirst(versions.flatMap(v => [v, ...ls(v)]).flatMap(d => exe.map(e => path.join(d, e)))),
      ...commands('claude', '@anthropic-ai/claude-code/bin/claude.exe'),
      ...newestFirst(vscodeExtensions('anthropic.claude-code').map(d => path.join(d, 'resources', 'native-binary', WIN ? 'claude.exe' : 'claude'))),
    ])
  }
  return claudeBin
}
/** 없는 파일은 빈 설정으로 봄 */
function parseClaude(file) {
  const text = read(file)
  try { return text.trim() ? JSON.parse(text) : {} } catch { throw new Error(`설정 파일의 형식이 잘못돼 고치지 않았습니다: ${file}`) }
}
/** settings.json 을 고침. 읽을 수 없는 파일은 건드리지 않음 */
function editClaudeSettings(change) {
  const settings = parseClaude(claudeSettings)
  change(settings)
  const file = fs.existsSync(claudeSettings) ? fs.realpathSync(claudeSettings) : claudeSettings   // 링크로 관리하는 사람의 링크를 끊지 않게
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(`${file}.slidev-for-ai`, JSON.stringify(settings, null, 2) + '\n', { mode: 0o600 })
  fs.renameSync(`${file}.slidev-for-ai`, file)
}
const claudePlugins = () => { try { return JSON.parse(read(claudeSettings)).enabledPlugins || {} } catch { return {} } }

/** 이 이름의 마켓이 등록된 폴더들. 설정에 적힌 것과 Claude 가 등록을 마치고 적은 것 */
const claudeMarkets = () => [parseClaude(claudeSettings).extraKnownMarketplaces, parseClaude(path.join(claudeDir, 'plugins', 'known_marketplaces.json'))]
  .map(markets => markets?.[MARKET]).filter(Boolean).map(m => m.source?.path || m.installLocation || '알 수 없는 위치')

const claude = {
  name: 'Claude',
  configFiles: [claudeSettings, claudeJson],
  installed: () => (WIN ? [...packages('Claude_'), path.join(ROAMING, 'Claude')] : ['/Applications/Claude.app', path.join(HOME, 'Applications', 'Claude.app')]).some(p => fs.existsSync(p)) || Boolean(findClaude()),
  register(dir) {
    const bin = findClaude()
    if (bin) {
      run(bin, ['plugin', 'marketplace', 'add', dir])   // 이미 있으면 실패할 수 있으므로 결과는 아래에서 봄
      run(bin, ['plugin', 'install', ID, '--scope', 'user'])
    }
    if (claudePlugins()[ID]) return
    // Code 탭을 한 번도 열지 않아 실행 파일이 없는 경우. 사용자 설정에 적힌 로컬 마켓의 플러그인은 다음 세션이 시작될 때 읽힘
    editClaudeSettings(s => {
      s.extraKnownMarketplaces = { ...s.extraKnownMarketplaces, [MARKET]: { source: { source: 'directory', path: dir } } }
      s.enabledPlugins = { ...s.enabledPlugins, [ID]: true }
    })
  },
  /** dir 로 등록된 것만 지움. 다른 설치본의 등록이면 그대로 두고 그 폴더를 돌려줌 */
  unregister(dir) {
    const markets = claudeMarkets(), other = markets.find(m => !samePath(m, dir))
    if (other || !markets.length) return other
    const bin = findClaude()
    if (bin) run(bin, ['plugin', 'marketplace', 'remove', MARKET])   // 이 마켓에서 설치한 플러그인도 함께 지워짐
    removeCache(claudeDir)
    if (!read(claudeSettings).includes(MARKET)) return
    editClaudeSettings(s => {
      if (s.extraKnownMarketplaces) delete s.extraKnownMarketplaces[MARKET]
      if (s.enabledPlugins) delete s.enabledPlugins[ID]
    })
  },
  conflicts() {
    let servers = {}
    try { servers = JSON.parse(read(claudeJson)).mcpServers || {} } catch { /* 설정이 없음 */ }
    const cli = (...args) => () => {
      if (!findClaude()) throw new Error('Claude 앱의 Code 탭을 한 번 연 뒤 설치 명령을 다시 실행하세요.')
      must(run(findClaude(), args))
    }
    return [
      ...MCP_NAMES.filter(n => servers[n]).map(n => mcpConflict(n, cli('mcp', 'remove', '--scope', 'user', n))),
      ...(claudePlugins()[OLD_CLAUDE_PLUGIN] ? [{ label: '이전 플러그인(Hossam Open with Slidev for Claude)', effect: '지우지 않고 끄기만 하므로 다시 켤 수 있습니다.', cut: cli('plugin', 'disable', OLD_CLAUDE_PLUGIN, '--scope', 'user') }] : []),
    ]
  },
}

// ---------- ChatGPT (Codex) ----------
const codexConfig = path.join(process.env.CODEX_HOME || path.join(HOME, '.codex'), 'config.toml')
const OLD_CODEX_PLUGIN = 'open-with-slidev-for-codex@open-with-slidev'
// ChatGPT.app 이라는 이름은 Codex 가 없던 예전 앱도 썼으므로 안에 codex 가 있는지까지 봄
const codexApps = () => ['ChatGPT', 'Codex'].flatMap(n => ['/Applications', path.join(HOME, 'Applications')].map(d => path.join(d, `${n}.app`))).filter(p => fs.existsSync(p))
let codexBin
/** macOS 는 앱 안, 윈도우는 앱이 처음 켜질 때 복사해 두는 LocalAppData/OpenAI/Codex/bin/<해시>/codex.exe. 없으면 터미널의 codex, VS Code 확장에 든 것 */
function findCodex() {
  if (codexBin === undefined) {
    const bundled = WIN
      ? newestFirst([LOCAL, ...packages('OpenAI.Codex_').map(p => path.join(p, 'LocalCache', 'Local'))].flatMap(d => ls(path.join(d, 'OpenAI', 'Codex', 'bin'))).map(d => path.join(d, 'codex.exe')))
      : codexApps().flatMap(a => ['codex-cli/CodexCLI.app/Contents/MacOS/codex', 'codex'].map(f => path.join(a, 'Contents', 'Resources', f))).filter(f => fs.existsSync(f))
    codexBin = firstWorking([
      ...bundled,
      ...commands('codex', '@openai/codex/bin/codex.js'),
      ...newestFirst(vscodeExtensions('openai.chatgpt').flatMap(d => ls(path.join(d, 'bin'))).map(d => path.join(d, WIN ? 'codex.exe' : 'codex'))),
    ])
  }
  return codexBin
}
const codexPlugins = () => { try { return JSON.parse(run(findCodex(), ['plugin', 'list', '--json']).out).installed } catch { return [] } }
/** 이 이름의 마켓이 등록된 폴더 */
const codexMarket = () => { try { return JSON.parse(run(findCodex(), ['plugin', 'marketplace', 'list', '--json']).out).marketplaces.find(m => m.name === MARKET).root } catch { return null } }

const chatgpt = {
  name: 'ChatGPT(Codex)',
  configFiles: [codexConfig],
  installed: () => (WIN ? packages('OpenAI.Codex_') : codexApps()).length > 0 || Boolean(findCodex()),
  register(dir) {
    const bin = findCodex()
    if (!bin) throw new Error(WIN ? 'ChatGPT 앱을 한 번 연 뒤 설치 명령을 다시 실행하세요.' : 'ChatGPT 앱을 최신 버전으로 업데이트한 뒤 설치 명령을 다시 실행하세요.')
    must(run(bin, ['plugin', 'marketplace', 'add', dir]))
    must(run(bin, ['plugin', 'add', ID]))
  },
  /** Codex 가 복사해 둔 스킬과 매니페스트를 지금 app 의 것으로 바꿈. 사본이 맞거나 등록한 적이 없으면 true
   *  plugin add 는 꺼 둔 플러그인을 다시 켜므로 켜져 있을 때만 부름 */
  refresh() {
    if (!read(codexConfig).includes(MARKET)) return true
    if (!findCodex()) throw new Error('Codex 실행 파일을 찾지 못했습니다.')
    if (!codexPlugins().some(p => p.pluginId === ID && p.enabled)) return false
    must(run(findCodex(), ['plugin', 'add', ID]))
    return true
  },
  /** claude.unregister 와 같음 */
  unregister(dir) {
    if (!read(codexConfig).includes(MARKET)) return
    const bin = findCodex(), market = bin && codexMarket()
    if (market && !samePath(market, dir)) return market
    if (market) {
      run(bin, ['plugin', 'remove', ID])
      run(bin, ['plugin', 'marketplace', 'remove', MARKET])
    }
    if (read(codexConfig).includes(MARKET)) throw new Error(`등록을 지우지 못했습니다. ${codexConfig} 에서 ${MARKET} 의 경로가 ${dir} 이면 이름에 ${MARKET} 이 든 항목을 지우세요.`)
    removeCache(path.dirname(codexConfig))
  },
  conflicts() {
    const cli = (...args) => () => must(run(findCodex(), args))
    return [
      ...MCP_NAMES.filter(n => run(findCodex(), ['mcp', 'get', n]).ok).map(n => mcpConflict(n, cli('mcp', 'remove', n))),
      ...(codexPlugins().some(p => p.pluginId === OLD_CODEX_PLUGIN) ? [{ label: '이전 플러그인(Hossam Open with Slidev for Codex)', effect: '플러그인을 지웁니다. 다시 쓰려면 새로 설치해야 합니다.', cut: cli('plugin', 'remove', OLD_CODEX_PLUGIN) }] : []),
    ]
  },
}

module.exports = { claude, chatgpt }
