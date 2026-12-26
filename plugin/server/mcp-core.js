// Hossam Open with Slidev 의 MCP 서버 공통부 (stdio, 의존성 없음). 통신과 도구 정의는 여기 한 곳에만 둠
// 쓰는 곳: server/mcp.js (Claude Code · Codex 플러그인, 미리보기 서버를 직접 띄움), VS Code 확장 저장소의 mcp.js (열린 창에 미리보기를 맡김)
// host = { version, intro, browser, resolve(경로), list(), open(파일, 옵션), stop(파일), build(파일, 형식, 옵션), feedback(), help(), notice(), about(), close() }. feedback 이나 help 가 없으면 slidev_feedback · slidev_help 도구를 내놓지 않음. notice(도구 결과에 덧붙일 알림)와 about(slidev_list 에 넣을 버전 정보)은 없어도 됨. 결과에 error 가 있으면 실패로 알림
const path = require('path')
const fs = require('fs')
const CATALOG = require('./themes.json')
const { findDecks } = require('./decks.js')
const { ToolError, cancelSignal, checkCancelled } = require('./slidev.js')

const FORMATS = ['html', 'pdf', 'pptx', 'png', 'md', 'all']
const STEPS = `1. Write the deck as a .md file (frontmatter with theme/title, slides separated by "---"). Built-in theme names: slidev_themes.
2. Call slidev_open once per deck and show the returned URL. Later edits to the .md hot-reload, so do not call it again after each edit. Every deck has its own port, so several decks can be open at the same time.
3. Check the result: slidev_build with format "png", then look at the images for overflow or broken layout, and fix the .md.
4. Export with slidev_build (html, pdf, pptx ...) only when the user wants a file.`

const file = { type: 'string', description: 'Absolute path of the deck (.md)' }
const tool = (name, description, properties = {}, required = [], readOnlyHint = false) => ({ name, description, inputSchema: { type: 'object', properties, required }, annotations: { readOnlyHint } })
const toolsOf = host => [
  tool('slidev_open', 'Open a Markdown deck as a live Slidev preview (슬라이드 미리보기) and return its URL. Starts a dev server on a port of its own, or returns the running one. Use instead of "npx slidev".', {
    file,
    ...(host.browser && { browser: { type: 'boolean', description: "Also open the URL in the user's default browser. Use when this session has no in-app browser tools." } }),
    restart: { type: 'boolean', description: 'Restart the server on the same port. Needed after changing "theme" in the frontmatter; other edits hot-reload.' },
  }, ['file']),
  tool('slidev_list', 'List the running Slidev previews: deck file, URL. With folder, also list the .md files under it (deck: true = looks like a Slidev deck).', {
    folder: { type: 'string', description: 'Absolute path of a folder to search for decks' },
  }, [], true),
  tool('slidev_stop', 'Stop the Slidev preview server of one deck.', { file }, ['file']),
  tool('slidev_build', 'Export a Slidev deck (슬라이드 내보내기) next to the .md and return the created paths. Can take a minute or more. Use instead of "slidev build" / "slidev export".', {
    file,
    format: { type: 'string', enum: FORMATS, description: 'html = one self-contained file that opens without a server, png = folder with one image per slide (use it to check the layout), md = Markdown with slide images, all = html + pdf' },
    password: { type: 'string', description: 'Encrypt the PDF with this password (pdf and all only)' },
    overwrite: { type: 'boolean', description: 'Replace existing output that Slidev did not create. Only after the user agreed.' },
  }, ['file', 'format']),
  tool('slidev_themes', 'List the built-in Slidev themes usable by name in the frontmatter ("theme: seriph"). They are downloaded on first use. A theme folder also works by path ("theme: ./my-theme").', {}, [], true),
  ...(host.feedback ? [tool('slidev_feedback', "Open the feedback page (불편한 점 보내기) in the user's default browser. The user writes the title and text there and presses send, which files a public GitHub issue about this plugin. Call only when the user asks to send feedback or report a problem with this plugin. Never write or send it for the user.")] : []),
  ...(host.help ? [tool('slidev_help', "Open the illustrated user manual (도움말, 사용법) of this plugin in the user's default browser and return its URL. Call only when the user asks for help or the manual of this plugin.", {}, [], true)] : []),
]

function deckPath(host, value) {
  if (typeof value !== 'string' || !path.isAbsolute(value) || !/\.md$/i.test(value)) throw new ToolError(`file 은 .md 파일의 절대 경로여야 합니다: ${value}`)
  if (!fs.existsSync(value)) throw new ToolError(`파일이 없습니다: ${value}`)
  return host.resolve(value)
}

let building = Promise.resolve()   // 내보내기는 하나씩: 함께 돌리면 Vite 캐시가 겹치고 Chromium 이 메모리를 많이 씀
async function call(host, name, args) {
  if (name === 'slidev_themes') return CATALOG.map(t => `${t.id} — ${t.description}`).join('\n')
  if (name === 'slidev_feedback') return host.feedback()
  if (name === 'slidev_help') return host.help()
  if (name === 'slidev_list') {
    if (args.folder !== undefined && (typeof args.folder !== 'string' || !path.isAbsolute(args.folder))) throw new ToolError(`folder 는 절대 경로여야 합니다: ${args.folder}`)
    if (args.folder !== undefined && !fs.existsSync(args.folder)) throw new ToolError(`폴더가 없습니다: ${args.folder}`)
    const open = await host.list()
    if (args.folder === undefined) return open
    const folder = host.resolve(args.folder)
    return { folder, open, ...findDecks(folder), ...(host.about && { plugin: host.about() }) }
  }
  const deck = deckPath(host, args.file)
  if (name === 'slidev_stop') return host.stop(deck)
  if (name === 'slidev_open') return host.open(deck, { restart: args.restart === true, browser: args.browser === true })
  if (!FORMATS.includes(args.format)) throw new ToolError(`format 은 ${FORMATS.join(' · ')} 가운데 하나입니다.`)
  if (args.password && !['pdf', 'all'].includes(args.format)) throw new ToolError('password 는 format 이 pdf 나 all 일 때만 씁니다.')
  const job = building.then(() => {
    checkCancelled()   // 차례를 기다리는 동안 취소됨
    return host.build(deck, args.format, { password: args.password, overwrite: args.overwrite === true })
  })
  building = job.catch(() => {})
  return job
}

async function handle(host, tools, { method, params = {} }) {
  if (method === 'initialize') return { protocolVersion: params.protocolVersion || '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'hossam-open-with-slidev', title: 'Hossam Open with Slidev', version: host.version }, instructions: `${host.intro}\n\n${STEPS}` }
  if (method === 'ping') return {}
  if (method === 'tools/list') return { tools }
  if (method !== 'tools/call') throw Object.assign(new Error(`Unknown method: ${method}`), { code: -32601 })
  if (!tools.some(t => t.name === params.name)) throw Object.assign(new Error(`Unknown tool: ${params.name}`), { code: -32602 })
  let result
  try { result = await call(host, params.name, params.arguments || {}) } catch (e) { result = { error: e instanceof ToolError ? e.message : String(e.stack || e) } }
  if (result.error) return { content: [{ type: 'text', text: result.error }], isError: true }
  const notice = host.notice && host.notice()
  return { content: [typeof result === 'string' ? result : JSON.stringify(result, null, 2), ...(notice ? [notice] : [])].map(text => ({ type: 'text', text })) }
}

function start(host) {
  const tools = toolsOf(host)
  const send = msg => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...msg }) + '\n')
  const calls = new Map()   // 답하지 않은 요청의 id → AbortController
  const shutdown = () => { host.close(); process.exit(0) }
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, shutdown)
  require('readline').createInterface({ input: process.stdin }).on('line', async line => {
    let msg
    try { msg = JSON.parse(line) } catch { return send({ id: null, error: { code: -32700, message: 'Parse error' } }) }
    if (msg.method === 'notifications/cancelled') calls.get(msg.params?.requestId)?.abort()
    if (msg.id === undefined || !msg.method) return   // 알림에는 답하지 않음
    const call = new AbortController()
    calls.set(msg.id, call)
    let answer
    try { answer = { result: await cancelSignal.run(call.signal, () => handle(host, tools, msg)) } } catch (e) { answer = { error: { code: e.code || -32603, message: e.message } } }
    calls.delete(msg.id)
    if (!call.signal.aborted) send({ id: msg.id, ...answer })   // 취소한 요청에는 답하지 않음(MCP 규격)
  }).on('close', shutdown)
}

module.exports = { ToolError, start }
