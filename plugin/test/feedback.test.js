// 「불편한 점 보내기」의 로그인 · 등록과 입력 페이지를 가짜 GitHub 로 시험함. GitHub 에 연결하거나 브라우저를 띄우지 않음: node --test plugin/test/feedback.test.js
const { test, afterEach, after } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('fs')
const http = require('http')
const os = require('os')
const path = require('path')

const DATA = process.env.SLIDEV_DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'slidev-feedback-test-'))
const F = require('../server/feedback.js')
const { FeedbackPage } = require('../server/feedback-page.js')

const ABOUT = '앱 1.0 · OS 1'
const DRAFT = { title: ' 제목 ', body: '내용\n', uncertain: false }
const reply = (status, d = {}, headers = {}) => ({ status, headers, text: JSON.stringify(d) })
const error = name => reply(200, { error: name })
const DEVICE = reply(200, { device_code: 'DEVICE-SECRET', user_code: 'ABCD-1234', verification_uri: 'https://github.com/login/device', expires_in: 900, interval: 5 })
const TOKENS = reply(200, { access_token: 'new-access', expires_in: 28800, refresh_token: 'new-refresh', refresh_token_expires_in: 15897600 })
const CREATED = reply(201, { number: 7, html_url: 'https://github.com/o/r/issues/7' })
const LOST = Object.assign(new Error('끊김'), { connected: true })
const NOT_SENT = Object.assign(new Error('끊김'), { connected: false })
const old = minutes => ({ access: 'old-access', accessUntil: Date.now() + minutes * 60000, refresh: 'old-refresh', refreshUntil: Date.now() + 1e9 })

/** answers 를 차례로 돌려주는 가짜 GitHub. 답이 함수면 불러서 기다림 */
function github(answers) {
  const calls = []
  const post = async (url, body, headers) => {
    calls.push({ url, body, headers })
    let a = answers.shift()
    if (typeof a === 'function') a = await a()
    if (!a || a instanceof Error) throw a || new Error('답이 모자람')
    return a
  }
  return { calls, post, issues: () => calls.filter(c => c.url.endsWith('/issues')) }
}
function setup(answers, tokens = null) {
  const hub = github(answers), saved = [], codes = [], waits = []
  const account = new F.Account(hub.post), job = new F.Job()
  account.tokens = tokens
  job.wait = async seconds => { waits.push(seconds); job.check() }
  return { ...hub, account, job, saved, codes, waits, send: (draft = DRAFT) => F.send(account, job, draft, ABOUT, { save: d => saved.push(d) }, c => codes.push(c)) }
}

test('기기 로그인: 기다리라는 답과 끊김을 지나 등록까지 이어짐', async () => {
  const s = setup([DEVICE, error('authorization_pending'), reply(200, { error: 'slow_down', interval: 12 }), LOST, reply(503), TOKENS, CREATED])
  assert.deepEqual(await s.send(), { number: 7, url: 'https://github.com/o/r/issues/7' })
  assert.deepEqual(s.waits, [5, 5, 12, 17, 22])
  assert.deepEqual(s.codes, [{ userCode: 'ABCD-1234', url: 'https://github.com/login/device' }, null])
  const [issue] = s.issues()
  assert.equal(issue.url, 'https://api.github.com/repos/leekh4232/hossam-open-with-slidev-for-ai/issues')
  assert.equal(issue.headers.Authorization, 'Bearer new-access')
  assert.deepEqual(JSON.parse(issue.body), { title: '제목', body: `내용\n\n---\n\n${ABOUT}` })
  assert.deepEqual(s.saved, [{ ...DRAFT, uncertain: true }, F.EMPTY])
})

test('로그인 실패는 까닭을 알리고 비밀값을 드러내지 않음', async () => {
  for (const [name, words] of [['expired_token', /시간이 지났습니다/], ['access_denied', /취소했습니다/], ['device_flow_disabled', /꺼져 있습니다/], ['incorrect_client_credentials', /맞지 않습니다/], ['other', /other/]]) {
    await assert.rejects(setup([DEVICE, error(name)]).send(), e => words.test(e.message) && !e.message.includes('DEVICE-SECRET'))
  }
  const evil = setup([reply(200, { ...JSON.parse(DEVICE.text), verification_uri: 'https://github.com/&calc' })])
  await assert.rejects(evil.send(), F.FeedbackError)
  assert.deepEqual(evil.codes, [])
})

test('취소한 뒤에 도착한 토큰은 버림', async () => {
  const s = setup([DEVICE, () => { s.job.cancel(); return TOKENS }])
  await assert.rejects(s.send(), F.Cancelled)
  assert.equal(s.account.signedIn, false)
  assert.equal(s.issues().length, 0)
})

test('갱신: 동시에 불러도 한 번, 연결 실패는 토큰을 두고 거절은 버림', async () => {
  const s = setup([TOKENS], old(1))
  assert.deepEqual(await Promise.all([s.account.token(), s.account.token()]), ['new-access', 'new-access'])
  assert.equal(s.calls.length, 1)
  const t = setup([reply(503), error('bad_refresh_token')], old(1))
  await assert.rejects(t.account.token(), F.Unreachable)
  assert.ok(t.account.signedIn)
  assert.equal(await t.account.token(), null)
  assert.equal(t.account.signedIn, false)
})

test('401 이면 다시 로그인해 한 번만 더 보냄', async () => {
  const s = setup([reply(401), DEVICE, TOKENS, reply(401)], old(60))
  await assert.rejects(s.send(), F.Unauthorized)
  assert.deepEqual(s.issues().map(c => c.headers.Authorization), ['Bearer old-access', 'Bearer new-access'])
})

test('등록 결과: 모르는 것과 확실한 실패를 가림', async () => {
  for (const answer of [LOST, reply(502), reply(201)]) {
    const s = setup([answer], old(60))
    await assert.rejects(s.send(), F.MaybeRegistered)
    assert.equal(s.calls.length, 1)
    assert.equal(s.saved.at(-1).uncertain, true)
  }
  for (const [answer, words] of [[NOT_SENT, /연결하지 못해/], [reply(403, { message: 'Forbidden' }), /권한[^]*Forbidden/], [reply(403, {}, { 'x-ratelimit-remaining': '0' }), /조금 뒤에/], [reply(410), /받지 않습니다/], [reply(422, { message: 'Bad' }), /Bad/]]) {
    for (const uncertain of [false, true]) {
      const s = setup([answer], old(60))
      await assert.rejects(s.send({ ...DRAFT, uncertain }), e => words.test(e.message) && !(e instanceof F.MaybeRegistered))
      assert.equal(s.saved.at(-1).uncertain, uncertain)   // 앞선 「결과를 모름」은 뒤의 실패로 지우지 않음
    }
  }
})

// ---------- 입력 페이지 ----------
const pages = []
afterEach(() => { for (const p of pages.splice(0)) p.shut(); fs.rmSync(path.join(DATA, 'feedback-draft.json'), { force: true }) })
after(() => fs.rmSync(DATA, { recursive: true, force: true }))

function newPage(answers = []) {
  const hub = github(answers), opened = []
  const page = new FeedbackPage({ version: '9.9.9', openBrowser: async url => { opened.push(url); return true }, post: hub.post })
  pages.push(page)
  return { page, opened, ...hub }
}
/** 브라우저 흉내. fetch 는 Host 와 Origin 을 바꿀 수 없어 http 로 보냄 */
const request = (page, url, { method = 'POST', data = {}, key, headers = {} } = {}) => new Promise((resolve, reject) => {
  const req = http.request(page.origin + url, { method, agent: false, headers: { Origin: page.origin, 'X-Feedback-Key': key || '', ...headers } }, resolve)
  req.on('error', reject).end(method === 'POST' ? JSON.stringify(data) : undefined)
})
const textOf = async res => { let t = ''; for await (const c of res) t += c; return t }
async function visit({ page, opened }) {
  const once = new URL(opened.at(-1)).hash.slice(1)
  const { key } = JSON.parse(await textOf(await request(page, '/enter', { data: { once } })))
  const seen = [], stream = await request(page, '/events', { key })
  stream.on('error', () => {})
  require('readline').createInterface({ input: stream }).on('error', () => {}).on('line', l => seen.push(JSON.parse(l)))
  return { once, key, seen, stream, act: async (url, data) => (await request(page, url, { key, data })).resume().statusCode }
}
async function until(check) {
  for (let i = 0; i < 200; i++) { const v = check(); if (v) return v; await new Promise(r => setTimeout(r, 10)) }
  assert.fail(`기다린 일이 일어나지 않음: ${check}`)
}
const lastStatus = v => (v.seen.findLast(m => m.state)?.state.status || []).map(x => x.text || x).join('')

test('페이지: 직접 쓴 글을 보내고, 도구의 답에는 주소가 없음', async () => {
  const s = newPage([CREATED])
  s.page.account.tokens = old(60)
  const answer = await s.page.open()
  assert.doesNotMatch(answer, /127\.0\.0\.1|localhost/)
  assert.ok(!answer.includes(new URL(s.opened[0]).hash.slice(1)))
  const html = await textOf(await request(s.page, '/', { method: 'GET' }))
  assert.match(html, /Hossam Open with Slidev for AI 9\.9\.9 · /)
  const v = await visit(s)
  assert.ok(!html.includes(v.key))
  await v.act('/send', { title: '제목', body: '내용' })
  await until(() => lastStatus(v) === '보냈습니다. 이슈 #7 보기')
  assert.deepEqual(JSON.parse(s.issues()[0].body), { title: '제목', body: `내용\n\n---\n\n${s.page.about}` })
  assert.deepEqual(v.seen.findLast(m => m.fill).fill, { title: '', body: '' })
})

test('페이지: 다른 웹 페이지와 이미 쓴 값은 막음', async () => {
  const s = newPage([CREATED])
  s.page.account.tokens = old(60)
  await s.page.open()
  const status = async (url, options) => (await request(s.page, url, options)).resume().statusCode
  assert.equal(await status('/send', { data: { title: '제목' } }), 403)   // 들어오기 전에는 빈 열쇠도 통하지 않음
  const v = await visit(s), data = { title: '제목', body: '' }
  assert.equal(await status('/enter', { data: { once: v.once } }), 403)
  for (const headers of [{ Origin: 'https://example.com' }, { Origin: 'null' }, { Host: 'example.com' }, { 'X-Feedback-Key': 'x' }]) {
    assert.equal(await status('/send', { data, key: v.key, headers }), 403)
  }
  assert.equal(await status('/', { method: 'GET', headers: { Host: 'example.com' } }), 403)
  assert.equal(s.calls.length, 0)
  await s.page.open()   // 다시 열면 먼저 열린 탭의 열쇠는 통하지 않음
  await visit(s)
  assert.equal(await status('/send', { data, key: v.key }), 403)
})

test('페이지: 결과를 모르는 글은 물어본 뒤에만 다시 보냄', async () => {
  const s = newPage([LOST, CREATED])
  s.page.account.tokens = old(60)
  await s.page.open()
  const v = await visit(s), data = { title: '제목', body: '' }
  await v.act('/send', data)
  await until(() => /이미 등록됐을 수/.test(lastStatus(v)))
  await v.act('/send', data)
  await until(() => v.seen.some(m => m.ask))
  assert.equal(s.calls.length, 1)
  await v.act('/send', { ...data, again: true })
  await until(() => /보냈습니다/.test(lastStatus(v)))
})

test('페이지: 로그인 중에 취소하면 글이 남고 보내지 않음', async () => {
  const s = newPage([DEVICE])
  await s.page.open()
  const v = await visit(s)
  await v.act('/send', { title: '제목', body: '내용' })
  await until(() => v.seen.some(m => m.state?.code === 'ABCD-1234'))
  assert.equal(s.opened.at(-1), 'https://github.com/login/device')
  assert.ok(!JSON.stringify(v.seen).includes('DEVICE-SECRET'))
  await v.act('/cancel')
  await until(() => /취소했습니다/.test(lastStatus(v)))
  assert.deepEqual(new F.DraftFile(path.join(DATA, 'feedback-draft.json')).load(), { title: '제목', body: '내용', uncertain: false })
  assert.equal(s.issues().length, 0)
})

test('페이지: 보내는 중에 닫은 뒤 401 이 오면 브라우저를 열지 않고 멈춤', async () => {
  let answer
  const s = newPage([() => new Promise(r => { answer = r }), DEVICE])
  s.page.account.tokens = old(60)
  await s.page.open()
  const v = await visit(s)
  await v.act('/send', { title: '제목', body: '내용' })
  await until(() => answer)
  assert.equal(await v.act('/close'), 200)   // 보내는 중에는 닫기를 받지 않음
  assert.ok(s.page.job)
  v.stream.destroy()
  await until(() => !s.page.stream)
  s.page.leave()   // 기다리는 시간이 지난 것으로 침
  assert.ok(s.page.server)   // 결과를 받을 때까지 자리를 지킴
  answer(reply(401))
  await until(() => !s.page.server)
  assert.equal(s.opened.length, 1)
  await s.page.open()
  const again = await visit(s)
  await until(() => /다시 로그인|로그인을 다시/.test(lastStatus(again)))
  assert.deepEqual(again.seen.find(m => m.fill).fill, { title: '제목', body: '내용' })
})

test('페이지: 한 대화에서만 열고, 닫으면 다른 대화가 이어 씀', async () => {
  const one = newPage(), two = newPage()
  await one.page.open()
  const v = await visit(one)
  await assert.rejects(two.page.open(), /다른 대화에서/)
  assert.equal(two.opened.length, 0)
  await v.act('/close', { title: '쓰던 제목', body: '' })
  await until(() => !one.page.server)
  await two.page.open()
  assert.equal(two.page.draft.title, '쓰던 제목')
  two.page.shut()
  // 주인이 비정상으로 끝나고 pid 만 살아 있는 기록은 치움
  fs.writeFileSync(path.join(DATA, 'claims', 'feedback.json'), JSON.stringify({ pid: process.pid, id: 'x', origin: 'http://127.0.0.1:1' }))
  await one.page.open()
  assert.equal(one.opened.length, 2)
})
