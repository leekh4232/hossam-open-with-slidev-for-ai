// 「불편한 점 보내기」 입력 페이지. 127.0.0.1 에만 열고 사용자의 기본 브라우저에 띄움
// AI 가 대신 보내는 길을 만들지 않음: 도구는 인자를 받지 않고, 페이지 주소도 돌려주지 않음
// 다른 웹 페이지가 보내지 못하게 막는 것: 한 번 쓰는 값(once)으로만 들어오고, 그 뒤의 요청은 열쇠(key) · Host · Origin 이 모두 맞아야 함
const crypto = require('crypto')
const fs = require('fs')
const http = require('http')
const os = require('os')
const path = require('path')
const { execFile } = require('child_process')
const F = require('./feedback.js')
const s = require('./slidev.js')

const TITLE = '불편한 점 보내기'
const CLAIM = 'feedback'
const FIRST_VISIT = 120000   // 브라우저가 뜨기를 기다리는 시간
const GRACE = 5000           // 새로 고침으로 잠깐 끊긴 것인지 보는 시간
const BODY_MAX = 60000       // GitHub 는 65536자까지 받음. 함께 보내는 정보가 붙을 자리를 남김
// 안내 글은 문자열과 링크({ url, text })의 배열임
const MAYBE = ['이미 등록됐을 수 있습니다. 다시 보내면 같은 이슈가 두 개 생길 수 있으니 먼저 ', { url: F.ISSUES_PAGE, text: '이슈 목록' }, '을 확인하세요.']
const random = () => crypto.randomBytes(24).toString('base64url')

async function osName() {
  if (process.platform === 'win32') return `${os.version()} (${os.release()})`
  if (process.platform === 'darwin') {
    const version = await new Promise(done => execFile('/usr/bin/sw_vers', ['-productVersion'], (e, out) => done(e ? '' : out.trim())))
    return `macOS ${version || `(Darwin ${os.release()})`}`
  }
  try { return /^PRETTY_NAME="?([^"\n]+)/m.exec(fs.readFileSync('/etc/os-release', 'utf8'))[1] } catch { return `${os.type()} ${os.release()}` }
}

async function readJson(req) {
  let text = ''
  for await (const chunk of req.setEncoding('utf8')) {
    text += chunk
    if (text.length > 1e6) throw new Error('too large')
  }
  const data = JSON.parse(text)
  return data && typeof data === 'object' ? data : {}
}

class FeedbackPage {
  /** openBrowser(주소): 열었으면 true. post 는 시험에서 가짜 서버로 바꿈 */
  constructor({ version, openBrowser, post }) {
    this.version = version
    this.openBrowser = openBrowser
    this.account = new F.Account(post)
    this.drafts = new F.DraftFile(path.join(s.DATA, 'feedback-draft.json'))
    this.draft = F.EMPTY
    this.status = []
    this.server = null
    this.here = false      // 페이지가 열려 있거나 곧 이어질 것으로 봄
    this.stream = null     // 페이지에 상태를 알리는 연결. 끊기면 페이지가 닫힌 것임
    this.once = null
    this.key = null
    this.job = null        // 진행 중인 보내기
    this.login = null      // { userCode, url }
  }

  // ---------- 열기와 닫기 ----------
  open() {
    this.opening ??= this.start().finally(() => { this.opening = null })
    return this.opening
  }
  async start() {
    this.about ??= `Hossam Open with Slidev for AI ${this.version} · ${await osName()}`
    if (!this.server) {
      await this.listen()
      if (!(await this.takeTurn())) {
        this.shut()
        throw new s.ToolError(`다른 대화에서 「${TITLE}」 페이지가 열려 있습니다. 그 페이지에서 이어 쓰거나, 그 페이지를 닫고 몇 초 뒤에 다시 요청하세요.`)
      }
      this.draft = this.drafts.load()
      if (this.draft.uncertain) this.status = ['지난번에 보낸 글의 결과를 받지 못했습니다. ', ...MAYBE]
    }
    this.once = random()
    if (!this.stream) this.expect(FIRST_VISIT)
    if (!(await this.openBrowser(`${this.origin}/#${this.once}`))) {
      if (!this.stream) this.leave()
      throw new s.ToolError(`기본 브라우저를 열지 못해 「${TITLE}」 페이지를 띄우지 못했습니다.`)
    }
    return `사용자의 기본 브라우저에 「${TITLE}」 페이지를 열었습니다. 제목과 내용은 사용자가 그 페이지에 직접 쓰고 전송하며, 결과도 그 페이지에 나옵니다. 대신 쓰거나 보내지 마세요.`
  }
  async listen() {
    const server = http.createServer((req, res) => this.handle(req, res).catch(() => { if (!res.headersSent) res.writeHead(400); res.end() }))
    await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve))
    this.server = server
    this.id = random()
    this.host = `127.0.0.1:${server.address().port}`
    this.origin = `http://${this.host}`
  }
  /** 쓰던 글은 모든 대화가 함께 쓰므로 페이지는 한 대화에서만 엶 */
  async takeTurn() {
    for (let i = 0; i < 2; i++) {
      if (s.claim(CLAIM, { origin: this.origin, id: this.id })) return true
      const other = s.readClaim(CLAIM)
      if (!other || await this.answers(other)) return false
      // 주인이 비정상으로 끝난 뒤 그 pid 를 다른 프로그램이 이어받은 경우
      const now = s.readClaim(CLAIM)
      if (now && now.id === other.id) s.release(CLAIM)
    }
    return false
  }
  async answers({ origin, id }) {
    try { return await (await fetch(`${origin}/alive`, { signal: AbortSignal.timeout(2000) })).text() === id } catch (e) { return e.name === 'TimeoutError' }
  }
  /** 이 시간 안에 페이지가 이어지지 않으면 닫힌 것으로 봄 */
  expect(ms) {
    this.here = true
    clearTimeout(this.timer)
    this.timer = setTimeout(() => this.leave(), ms)
    this.timer.unref()
  }
  /** 페이지가 닫힘. 이미 보내기 시작했으면 결과를 받은 뒤 finish 에서 정리하고, 그 결과는 다음에 열 때 보여 줌 */
  leave() {
    this.here = false
    if (!this.stop()) return
    this.status = []
    this.shut()
  }
  shut() {
    clearTimeout(this.timer)
    this.here = false
    this.stream = this.once = this.key = null
    if (!this.server) return
    this.server.close()
    this.server.closeAllConnections()
    this.server = null
    const mine = s.readClaim(CLAIM)
    if (mine && mine.id === this.id) s.release(CLAIM)
  }

  // ---------- 요청 ----------
  async handle(req, res) {
    const reply = (status, data = {}) => res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }).end(JSON.stringify(data))
    if (req.headers.host !== this.host) return reply(403)
    if (req.method === 'GET' && req.url === '/') return this.servePage(res)
    if (req.method === 'GET' && req.url === '/alive') return res.end(this.id)
    if (req.method !== 'POST' || req.headers.origin !== this.origin) return reply(403)
    const data = await readJson(req)
    if (req.url === '/enter') {
      if (!this.once || data.once !== this.once) return reply(403)
      this.once = null
      this.key = random()   // 먼저 열려 있던 탭은 더 쓸 수 없음
      const old = this.stream
      this.stream = null
      if (old) old.end()
      this.expect(GRACE)
      return reply(200, { key: this.key })
    }
    if (!this.key || req.headers['x-feedback-key'] !== this.key) return reply(403)
    switch (req.url) {
      case '/events': return this.listenPage(res)
      case '/draft': if (!this.job) this.edit(data); break
      case '/send': this.send(data); break
      case '/clear': if (!this.job) { this.clear(); this.show() } break
      case '/cancel': if (this.job && this.stop()) this.show('취소했습니다. 쓴 글은 그대로 있습니다.'); break
      case '/sign-out': if (!this.job) await this.signOut(); break
      case '/open-login': if (this.login) this.openBrowser(this.login.url); break
      case '/close': if (!this.job) { this.edit(data); return res.end('{}', () => this.leave()) } break
      default: return reply(404)
    }
    reply(200)
  }
  servePage(res) {
    const nonce = random()
    res.writeHead(200, {
      'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', 'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': `default-src 'none'; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`,
    }).end(pageHtml(nonce, this.about))
  }

  // ---------- 화면 상태 ----------
  listenPage(res) {
    clearTimeout(this.timer)
    this.here = true
    this.stream = res.writeHead(200, { 'Content-Type': 'application/x-ndjson', 'Cache-Control': 'no-store' })
    res.on('close', () => {
      if (this.stream !== res) return
      this.stream = null
      this.expect(GRACE)
    })
    this.fill()
    this.render()
  }
  /** 페이지에 한 줄을 보냄: { fill } 입력 칸 채우기, { state } 상태, { ask } 다시 보낼지 묻기 */
  push(message) { if (this.stream) this.stream.write(JSON.stringify(message) + '\n') }
  fill() { this.push({ fill: { title: this.draft.title, body: this.draft.body } }) }
  render() {
    const signedIn = this.account.signedIn
    this.push({ state: {
      busy: Boolean(this.job), posting: Boolean(this.job && this.job.posting), code: this.login ? this.login.userCode : '', status: this.status,
      signedIn, who: signedIn ? 'GitHub 로그인됨 (앱을 끄면 로그아웃)' : 'GitHub 로그인 안 됨 (전송할 때 로그인)',
    } })
  }
  show(...status) { this.status = status; this.render() }

  // ---------- 쓰던 글 ----------
  edit({ title, body }) {
    this.draft = { ...this.draft, title: String(title || '').slice(0, F.TITLE_MAX), body: String(body || '').slice(0, BODY_MAX) }
    this.drafts.save(this.draft)
  }
  clear() {
    this.draft = F.EMPTY
    this.drafts.save(this.draft)
    this.fill()
  }

  // ---------- 보내기 ----------
  async send({ title, body, again }) {
    if (this.job) return
    this.edit({ title, body })
    if (!this.draft.title.trim()) return
    if (this.draft.uncertain && again !== true) return this.push({ ask: true })
    const job = this.job = new F.Job()
    this.show('GitHub 로그인을 확인하는 중…')
    let issue, error
    try { issue = await F.send(this.account, job, this.draft, this.about, this.drafts, code => { if (this.job === job) this.progress(code) }) } catch (e) {
      // 예상하지 못한 오류에는 토큰이 섞일 수 있어 내용을 보여 주지 않음
      error = e instanceof F.FeedbackError ? e
        : job.posting ? new F.MaybeRegistered('보내는 중에 예상하지 못한 오류가 났습니다.') : new F.FeedbackError('예상하지 못한 오류로 보내지 못했습니다.')
    }
    if (this.job === job) this.finish(issue, error)   // 취소한 보내기의 늦은 결과는 버림
  }
  progress(code) {
    // 보내는 중에 페이지를 닫았는데 GitHub 가 로그인을 받지 않은 경우. 코드를 보여 줄 곳이 없으므로 브라우저를 열지 않고 멈춤
    if (code && !this.here) throw new F.FeedbackError('GitHub 로그인을 다시 해야 해서 보내지 못했습니다. 다시 보내세요.')
    this.login = code
    if (!code) return this.show('GitHub에 보내는 중…')
    this.show('브라우저에서 로그인을 마치기를 기다리는 중…')
    this.openBrowser(code.url)
  }
  finish(issue, error) {
    this.job = this.login = null
    if (issue) {
      this.clear()
      this.show('보냈습니다. ', { url: issue.url, text: `이슈 #${issue.number} 보기` })
    } else if (error instanceof F.MaybeRegistered) {
      this.draft = { ...this.draft, uncertain: true }
      this.show(`${error.message} `, ...MAYBE)
    } else this.show(`${error.message}\n쓴 글은 그대로 있습니다.`)
    if (!this.here) this.shut()
  }
  /** 진행 중인 보내기를 취소함. 이미 보내기 시작했으면 아무것도 바꾸지 않고 false */
  stop() {
    if (this.job && !this.job.cancel()) return false
    this.job = this.login = null
    return true
  }
  async signOut() {
    await this.account.signOut()
    this.show('이 컴퓨터의 로그인 정보를 지웠습니다. 앱에 준 허용까지 거두려면 ', { url: F.REVOKE_PAGE, text: 'GitHub 설정' }, '에서 해제하세요.')
  }
}

// ---------- 페이지 ----------
const pageHtml = (nonce, about) => `<!doctype html>
<html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${TITLE} · Hossam Open with Slidev for AI</title>
<style nonce="${nonce}">
:root { color-scheme: light dark; --line: color-mix(in srgb, CanvasText 25%, Canvas); --muted: color-mix(in srgb, CanvasText 65%, Canvas); --accent: light-dark(#17614a, #7fd6b5); }
* { box-sizing: border-box; } [hidden] { display: none !important; }
body { margin: 0; padding: 32px 20px; font: 16px/1.6 system-ui, "Apple SD Gothic Neo", "Malgun Gothic", sans-serif; word-break: keep-all; }
main { display: grid; gap: 12px; max-width: 680px; margin: 0 auto; }
h1 { margin: 0; font-size: 1.5rem; } p { margin: 0; } label { font-weight: 600; }
.notice { border-left: 3px solid #d98a00; padding-left: 12px; }
.muted { color: var(--muted); font-size: 0.9rem; }
input, textarea { width: 100%; padding: 8px 10px; font: inherit; border: 1px solid var(--line); border-radius: 6px; }
textarea { min-height: 220px; resize: vertical; }
button { font: inherit; padding: 6px 16px; border: 1px solid var(--line); border-radius: 6px; cursor: pointer; }
button.primary { background: var(--accent); border-color: var(--accent); color: Canvas; font-weight: 600; }
button:disabled { opacity: 0.5; cursor: default; }
:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
a { color: var(--accent); }
.row { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; } .gap { flex: 1; }
#login, #ask { display: grid; gap: 10px; border: 1px solid var(--line); border-radius: 6px; padding: 14px; }
#code { font: 600 1.6rem ui-monospace, Menlo, Consolas, monospace; letter-spacing: 0.08em; }
#status { white-space: pre-wrap; }
</style></head><body><main id="main">
<h1>${TITLE}</h1>
<p class="notice">이 앱의 GitHub 저장소에 공개 이슈로 등록됩니다. 제목과 내용, 보낸 GitHub 계정은 누구나 볼 수 있으니 비밀번호나 개인 정보는 적지 마세요.</p>
<label for="title">제목</label>
<input id="title" maxlength="${F.TITLE_MAX}" placeholder="한 줄로 줄인 제목" autocomplete="off" required>
<label for="body">내용</label>
<textarea id="body" maxlength="${BODY_MAX}" placeholder="무엇을 하다가 어떤 점이 불편했는지 적어 주세요."></textarea>
<p class="muted">함께 보내는 정보(이것뿐입니다): ${about.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</p>
<section id="login" hidden>
<p>GitHub 로그인이 필요합니다. 브라우저에서 열린 페이지에 이 코드를 입력하고 허용하면 이어서 보냅니다.</p>
<div class="row"><span id="code"></span><span class="gap"></span><button id="copy">코드 복사</button><button id="open-login">브라우저 다시 열기</button></div>
</section>
<section id="ask" hidden>
<p>앞서 보낸 글이 이미 등록됐을 수 있습니다. 다시 보내면 같은 이슈가 두 개 생길 수 있으니 이슈 목록에서 먼저 확인하세요.</p>
<div class="row"><a href="${F.ISSUES_PAGE}" target="_blank" rel="noopener noreferrer">이슈 목록 보기</a><span class="gap"></span><button id="again">다시 보내기</button><button id="clear">등록됐으니 글 지우기</button><button id="ask-no">취소</button></div>
</section>
<p id="status" role="status"></p>
<div class="row"><span id="who" class="muted"></span><button id="sign-out" hidden>로그아웃</button><span class="gap"></span><button id="close">닫기</button><button id="send" class="primary" disabled>전송</button></div>
</main>
<script nonce="${nonce}">
const $ = id => document.getElementById(id)
const title = $('title'), body = $('body')
let key = sessionStorage.getItem('key'), state = { busy: true }, saving

async function call(path, data = {}, keepalive = false) {
  const r = await fetch(path, { method: 'POST', keepalive, headers: { 'Content-Type': 'application/json', 'X-Feedback-Key': key || '' }, body: JSON.stringify(data) })
  if (!r.ok) throw Object.assign(new Error(), { status: r.status })
  return r
}
const act = (path, data) => call(path, data).catch(() => {})   // 연결이 끊긴 것은 listen 이 알림
const text = () => ({ title: title.value, body: body.value })
const syncSend = () => { $('send').disabled = state.busy || !title.value.trim() }
function leavePage(message) {
  state = {}
  clearTimeout(saving)
  saving = null
  $('main').replaceChildren(Object.assign(document.createElement('p'), { textContent: message }))
}
function saveNow() {
  if (!saving) return
  clearTimeout(saving)
  saving = null
  call('/draft', text(), true).catch(() => {})
}
function send(again) {
  clearTimeout(saving)
  saving = null
  $('ask').hidden = true
  act('/send', { ...text(), again })
}

function receive({ fill, state: next, ask }) {
  if (fill) { title.value = fill.title; body.value = fill.body }
  if (ask) $('ask').hidden = false
  if (next) {
    state = next
    title.readOnly = body.readOnly = $('sign-out').disabled = state.busy
    $('close').textContent = state.busy ? '취소' : '닫기'
    $('close').disabled = state.posting
    $('login').hidden = !state.code
    if ($('code').textContent !== state.code) $('copy').textContent = '코드 복사'
    $('code').textContent = state.code
    $('who').textContent = state.who
    $('sign-out').hidden = !state.signedIn
    $('status').replaceChildren(...state.status.map(x => x.url ? Object.assign(document.createElement('a'), { href: x.url, textContent: x.text, target: '_blank', rel: 'noopener noreferrer' }) : x))
  }
  syncSend()
}
async function listen() {
  for (let fails = 0; fails < 4; fails++) {
    try {
      const reader = (await call('/events')).body.pipeThrough(new TextDecoderStream()).getReader()
      fails = 0
      for (let rest = '', part; !(part = await reader.read()).done;) {
        const lines = (rest + part.value).split('\\n')
        rest = lines.pop()
        for (const line of lines) receive(JSON.parse(line))
      }
    } catch (e) { if (e.status) break }
    await new Promise(r => setTimeout(r, 500))
  }
  if ($('title')) leavePage('이 페이지는 더 쓸 수 없습니다. 대화가 끝났거나 다른 탭에서 다시 열었습니다. 쓰던 글은 이 컴퓨터에 남아 있으니, 대화에서 「${TITLE}」를 다시 요청하면 이어 쓸 수 있습니다.')
}

for (const field of [title, body]) field.addEventListener('input', () => { syncSend(); clearTimeout(saving); saving = setTimeout(saveNow, 300) })
$('send').addEventListener('click', () => send(false))
$('again').addEventListener('click', () => send(true))
$('clear').addEventListener('click', () => { $('ask').hidden = true; act('/clear') })
$('ask-no').addEventListener('click', () => { $('ask').hidden = true })
$('sign-out').addEventListener('click', () => act('/sign-out'))
$('open-login').addEventListener('click', () => act('/open-login'))
$('copy').addEventListener('click', async () => {
  try { await navigator.clipboard.writeText(state.code); $('copy').textContent = '복사됨' } catch { getSelection().selectAllChildren($('code')) }   // 복사 권한이 없으면 글을 선택해 둠
})
$('close').addEventListener('click', async () => {
  if (state.busy) return act('/cancel')
  clearTimeout(saving)
  await act('/close', text())
  leavePage('닫았습니다. 이 탭을 닫아도 됩니다.')
  window.close()
})
addEventListener('pagehide', saveNow)
addEventListener('beforeunload', e => { if (state.posting) e.preventDefault() })   // 보내기 시작한 뒤에는 결과를 기다리게 함

const once = location.hash.slice(1)
history.replaceState(null, '', '/')
;(async () => {
  try {
    if (once) sessionStorage.setItem('key', key = (await (await call('/enter', { once })).json()).key)
  } catch { /* 열쇠가 없으면 listen 이 쓸 수 없다고 알림 */ }
  listen()
})()
title.focus()
</script></body></html>`

module.exports = { FeedbackPage }
