// 「불편한 점 보내기」의 GitHub 로그인과 이슈 등록. 입력 페이지는 feedback-page.js 에 있음
// 모든 Hossam 앱이 같은 규격을 씀: https://github.com/leekh4232/hossam-repo-sync/blob/main/docs/feedback-spec.md
// 토큰과 device_code 는 오류 문구에도 넣지 않음. 화면에 보이는 글은 여기서 만든 것과 GitHub 의 message 뿐임
const fs = require('fs')
const https = require('https')
const path = require('path')
const { setTimeout: sleep } = require('timers/promises')

const CLIENT_ID = 'Iv23li9tblDqvQfLGF2q'   // 모든 Hossam 앱이 함께 쓰는 GitHub App 의 Client ID (공개해도 되는 값)
const REPO = 'leekh4232/hossam-open-with-slidev-for-ai'
const ISSUES_PAGE = `https://github.com/${REPO}/issues`
const ISSUES_URL = `https://api.github.com/repos/${REPO}/issues`
const REVOKE_PAGE = 'https://github.com/settings/apps/authorizations'
const DEVICE_URL = 'https://github.com/login/device/code'
const TOKEN_URL = 'https://github.com/login/oauth/access_token'
const DEVICE_GRANT = 'urn:ietf:params:oauth:grant-type:device_code'

const TITLE_MAX = 256
const TIMEOUT = 30000
const REFRESH_EARLY = 300000   // 만료되기 5분 전부터 갱신함

class FeedbackError extends Error {}             // 등록되지 않은 것이 확실한 실패
class MaybeRegistered extends FeedbackError {}   // 보냈지만 등록됐는지 모름. 자동으로 다시 보내면 안 됨
class Cancelled extends FeedbackError {}
class Unreachable extends FeedbackError {}       // 로그인 서버에 닿지 못했거나 서버가 잠시 답하지 못함
class Unauthorized extends FeedbackError {}      // 토큰이 더는 통하지 않음 (HTTP 401)

// ---------- 쓰던 글 ----------
const EMPTY = { title: '', body: '', uncertain: false }   // uncertain: 보냈지만 등록됐는지 모르는 글

class DraftFile {
  constructor(file) { this.file = file }
  load() {
    try {
      const d = JSON.parse(fs.readFileSync(this.file, 'utf8'))
      return { title: String(d.title || ''), body: String(d.body || ''), uncertain: Boolean(d.uncertain) }
    } catch { return EMPTY }
  }
  /** 저장하지 못해도 글은 페이지에 남아 있으므로 막지 않음 */
  save(draft) {
    try {
      if (!draft.title.trim() && !draft.body.trim()) return fs.rmSync(this.file, { force: true })
      fs.mkdirSync(path.dirname(this.file), { recursive: true })
      fs.writeFileSync(`${this.file}.new`, JSON.stringify(draft), { mode: 0o600 })
      fs.renameSync(`${this.file}.new`, this.file)   // 쓰는 도중에 꺼져도 반쯤 쓴 파일이 남지 않게
    } catch { /* 위와 같음 */ }
  }
}

// ---------- 통신 ----------
/** { status, headers, text }. 응답을 받지 못하면 connected 가 붙은 오류를 던지며, 거짓이면 요청이 나가지 않은 것임.
 *  https 모듈은 리디렉션을 따라가지 않으므로 토큰이 다른 주소로 가지 않음 */
function httpPost(url, body, headers) {
  return new Promise((resolve, reject) => {
    let connected = false, done = null
    const req = https.request(url, {
      method: 'POST', agent: false, signal: AbortSignal.timeout(TIMEOUT),
      headers: { 'User-Agent': 'hossam-open-with-slidev-for-ai', 'Content-Length': Buffer.byteLength(body), ...headers },
    }, res => {
      const chunks = []
      // 본문을 읽다 끊겨도 상태 코드만으로 까닭을 알 수 있음
      done = () => resolve({ status: res.statusCode, headers: res.headers, text: Buffer.concat(chunks).toString('utf8') })
      res.on('data', c => chunks.push(c)).on('end', done).on('error', done)
    })
    req.on('socket', socket => socket.once('secureConnect', () => { connected = true }))
    req.on('error', () => (done ? done() : reject(Object.assign(new Error('응답을 받지 못했습니다'), { connected }))))
    req.end(body)
  })
}
function parseJson(text) {
  try {
    const d = JSON.parse(text)
    return d && typeof d === 'object' ? d : {}
  } catch { return {} }
}

// ---------- 보내기 한 번 ----------
/** 취소와 전송 시작은 둘 다 await 없이 판단하므로 겹쳐도 둘 중 하나만 일어남 */
class Job {
  constructor() {
    this.abort = new AbortController()
    this.posting = false   // 이슈 등록 요청을 보내기 시작함. 이때부터는 취소할 수 없음
  }
  /** 취소했으면 true. 이미 보내기 시작했으면 false */
  cancel() {
    if (this.posting) return false
    this.abort.abort()
    return true
  }
  startPost() { this.check(); this.posting = true }
  check() { if (this.abort.signal.aborted) throw new Cancelled('취소했습니다.') }
  async wait(seconds) {
    await sleep(seconds * 1000, undefined, { signal: this.abort.signal }).catch(() => {})
    this.check()
  }
}

// ---------- 로그인 ----------
const LOGIN_ERRORS = {
  expired_token: '로그인 코드의 시간이 지났습니다. 다시 보내면 새 코드를 받습니다.',
  access_denied: 'GitHub에서 로그인을 취소했습니다. 다시 보내면 새 코드를 받습니다.',
  device_flow_disabled: '이 앱의 GitHub 로그인이 꺼져 있습니다. 앱을 만든 사람이 설정을 고쳐야 합니다.',
  incorrect_client_credentials: '이 앱의 GitHub 로그인 설정이 맞지 않습니다. 앱을 만든 사람이 고쳐야 합니다.',
}
const loginError = error => new FeedbackError(LOGIN_ERRORS[error] || `GitHub 로그인에 실패했습니다${error ? ` (${error})` : ''}.`)

/** 토큰이 없으면(오류 응답) null. *Until 은 만료 시각이고 0 이면 만료 없음 */
function parseTokens(d) {
  if (!d.access_token) return null
  const until = seconds => (seconds ? Date.now() + Number(seconds) * 1000 : 0)
  return { access: String(d.access_token), accessUntil: until(d.expires_in), refresh: String(d.refresh_token || ''), refreshUntil: until(d.refresh_token_expires_in) }
}
const notExpired = (until, early = 0) => !until || Date.now() < until - early

/** GitHub 로그인. 규격은 운영체제의 자격 증명 저장소를 명령줄 도구가 아닌 함수로만 부르게 하는데 의존성 없는 Node.js 에는 그 함수가 없음.
 *  그래서 디스크에 적지 않고 이 프로세스(대화 하나)가 켜져 있는 동안만 기억함 */
class Account {
  constructor(post = httpPost) {   // post 는 시험에서 가짜 서버로 바꿈
    this.post = post
    this.tokens = null
    this.queue = Promise.resolve()
  }
  get signedIn() { return Boolean(this.tokens) }

  /** 갱신을 동시에 두 번 하면 한쪽의 새 토큰이 무효가 되므로 토큰을 다루는 일은 한 번에 하나만 함 */
  exclusive(fn) {
    const result = this.queue.then(fn)
    this.queue = result.catch(() => {})
    return result
  }
  /** 쓸 수 있는 토큰. 만료됐으면 갱신함. 로그인해야 하면 null */
  token() {
    return this.exclusive(async () => {
      const t = this.tokens
      if (!t || notExpired(t.accessUntil, REFRESH_EARLY)) return t && t.access
      let fresh = null
      if (t.refresh && notExpired(t.refreshUntil)) {
        const answer = await this.login(TOKEN_URL, { grant_type: 'refresh_token', refresh_token: t.refresh })
        fresh = parseTokens(answer)
        if (!fresh && !answer.error) throw loginError()   // 거절한 것이 아니므로 토큰을 버리지 않음
      }
      this.tokens = fresh
      return fresh && fresh.access
    })
  }
  /** 기기 로그인. 코드를 onCode 로 넘기고, 사용자가 브라우저에서 마칠 때까지 기다려 토큰을 돌려줌 */
  async signIn(job, onCode) {
    job.check()
    const d = await this.login(DEVICE_URL)
    job.check()
    const url = String(d.verification_uri || '')
    // 이 주소는 브라우저를 여는 명령에 들어가므로 셸이 뜻을 두는 글자도 막음
    if (!d.device_code || !d.user_code || !/^https:\/\/github\.com\/[\w/?=.-]*$/.test(url)) throw loginError(d.error)
    const deadline = performance.now() + (Number(d.expires_in) || 900) * 1000
    let interval = Number(d.interval) || 5
    onCode({ userCode: String(d.user_code), url })   // device_code 는 화면으로 넘기지 않음
    for (;;) {
      await job.wait(interval)
      if (performance.now() >= deadline) throw loginError('expired_token')
      let answer
      try { answer = await this.login(TOKEN_URL, { device_code: String(d.device_code), grant_type: DEVICE_GRANT }) } catch (e) {
        if (!(e instanceof Unreachable)) throw e
        interval += 5   // 잠깐 끊긴 것일 수 있어, 코드가 만료될 때까지 천천히 다시 물음
        continue
      }
      const tokens = parseTokens(answer)
      if (tokens) {
        await this.exclusive(() => { job.check(); this.tokens = tokens })   // 취소한 뒤에 도착한 토큰은 버림
        return tokens.access
      }
      if (answer.error === 'slow_down') interval = Math.max(interval + 5, Number(answer.interval) || 0)
      else if (answer.error !== 'authorization_pending') throw loginError(answer.error)
    }
  }
  signOut() { return this.exclusive(() => { this.tokens = null }) }

  /** 로그인 서버에 물음. GitHub 는 실패도 { error } 로 답하므로 그대로 돌려줌 */
  async login(url, fields) {
    let r
    try {
      r = await this.post(url, new URLSearchParams({ client_id: CLIENT_ID, ...fields }).toString(), { Accept: 'application/json', 'Content-Type': 'application/x-www-form-urlencoded' })
    } catch { throw new Unreachable('GitHub에 연결하지 못했습니다. 인터넷 연결을 확인한 뒤 다시 보내세요.') }
    if (r.status === 429 || r.status >= 500) throw new Unreachable(`GitHub 로그인이 잠시 되지 않습니다 (HTTP ${r.status}). 조금 뒤에 다시 보내세요.`)
    const d = parseJson(r.text)
    if (r.status !== 200 && !d.error) throw new FeedbackError(`GitHub 로그인을 시작하지 못했습니다 (HTTP ${r.status}).`)
    return d
  }
}

// ---------- 이슈 등록 ----------
const REASONS = {
  403: '이 계정으로는 이슈를 등록할 수 없다고 GitHub가 답했습니다. 앱의 권한이나 저장소·계정의 제한 때문일 수 있습니다',
  404: '저장소를 찾지 못했거나, 이 로그인으로는 그 저장소에 이슈를 등록할 수 없습니다. 앱의 권한이나 저장소 설정 때문일 수 있습니다',
  410: '이 저장소는 지금 이슈를 받지 않습니다',
  422: 'GitHub가 제목이나 내용을 받지 않았습니다',
}
/** about(앱 버전과 운영체제) 말고는 아무것도 붙이지 않음 */
const issueBody = (body, about) => `${body.trim()}\n\n---\n\n${about}`.trimStart()

async function createIssue(post, token, title, body) {
  const unknown = () => new MaybeRegistered('GitHub의 응답을 받지 못해 등록됐는지 알 수 없습니다.')
  let r
  try {
    r = await post(ISSUES_URL, JSON.stringify({ title, body }), {
      Accept: 'application/vnd.github+json', 'Content-Type': 'application/json', 'X-GitHub-Api-Version': '2026-03-10', Authorization: `Bearer ${token}`,
    })
  } catch (e) {
    if (e.connected === false) throw new FeedbackError('GitHub에 연결하지 못해 보내지 못했습니다. 인터넷 연결을 확인한 뒤 다시 보내세요.')
    throw unknown()
  }
  const d = parseJson(r.text)
  if (r.status < 300) {
    const url = String(d.html_url || '')
    if (!Number.isInteger(d.number) || !url.startsWith('https://github.com/')) throw unknown()
    return { number: d.number, url }
  }
  if (r.status >= 500) throw unknown()   // 등록한 뒤에 응답만 실패했을 수 있음
  if (r.status === 401) throw new Unauthorized('GitHub가 로그인을 받지 않았습니다. 로그아웃한 뒤 다시 보내세요.')
  const limited = r.status === 429 || (r.status === 403 && (r.headers['retry-after'] || r.headers['x-ratelimit-remaining'] === '0'))
  const reason = limited ? '짧은 시간에 요청이 많아 GitHub가 잠시 막았습니다. 조금 뒤에 다시 보내세요' : REASONS[r.status] || 'GitHub가 요청을 받지 않았습니다'
  const message = String(d.message || '').slice(0, 300)
  throw new FeedbackError(`${reason} (HTTP ${r.status}).${message ? `\nGitHub의 답: ${message}` : ''}`)
}

/** 로그인이 필요하면 이어서 하고 이슈를 등록해 { number, url } 을 돌려줌.
 *  onProgress 로 { userCode, url }(코드를 보여 줄 때)과 null(보내기 시작할 때)을 알림 */
async function send(account, job, draft, about, drafts, onProgress) {
  let token = await account.token()
  let signedInNow = !token   // 방금 로그인한 토큰까지 거절당하면 다시 하지 않음
  for (;;) {
    if (!token) token = await account.signIn(job, onProgress)
    job.startPost()
    onProgress(null)
    drafts.save({ ...draft, uncertain: true })   // 응답을 받기 전에 꺼져도 다음에 「이미 등록됐을 수 있음」으로 알 수 있게 먼저 적음
    try {
      const issue = await createIssue(account.post, token, draft.title.trim(), issueBody(draft.body, about))
      drafts.save(EMPTY)
      return issue
    } catch (e) {
      if (e instanceof MaybeRegistered || !(e instanceof FeedbackError)) throw e
      drafts.save(draft)   // 등록되지 않은 것이 확실하므로 보내기 전 상태로 되돌림
      if (!(e instanceof Unauthorized) || signedInNow) throw e
    }
    await account.signOut()
    token = null
    signedInNow = true
    job.posting = false
  }
}

module.exports = { ISSUES_PAGE, REVOKE_PAGE, TITLE_MAX, EMPTY, FeedbackError, MaybeRegistered, Cancelled, Unreachable, Unauthorized, DraftFile, Job, Account, send }
