// 내보내기의 결과 자리, 취소, 끊긴 기록을 가짜 Slidev 로 시험함. 인터넷에 연결하지 않음: node --test plugin/test/export-rules.test.js
const { test, after } = require('node:test')
const assert = require('node:assert')
const fs = require('fs')
const os = require('os')
const path = require('path')
const { spawn } = require('child_process')

const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'slidev-for-ai-export-')))
after(() => fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5 }))
const put = (name, text) => { const f = path.join(tmp, name); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); return f }
const QPDF = '@neslinesli93/qpdf-wasm'
put('deck/package.json', '{"dependencies":{"@slidev/cli":"*"}}')
put('deck/node_modules/@slidev/cli/package.json', '{}')
put('deck/node_modules/@slidev/cli/dist/index.mjs', '')
put('deck/node_modules/@slidev/cli/bin/slidev.mjs', `import fs from 'node:fs'
const args = process.argv.slice(2), out = args[args.indexOf('--output') + 1]
fs.writeFileSync(${JSON.stringify(path.join(tmp, 'ran'))}, JSON.stringify({ pid: process.pid, args }))
fs.writeFileSync(out, '%PDF-plain')
if (args.some(a => a.endsWith('slow.md'))) setTimeout(() => {}, 20000)`)
put('data/tools/package.json', JSON.stringify({ dependencies: { [QPDF]: '*' } }))
put(`data/tools/node_modules/${QPDF}/package.json`, '{}')
put(`data/tools/node_modules/${QPDF}/dist/qpdf.js`, "module.exports = async () => { throw new Error('깨진 도구') }")
Object.assign(process.env, { SLIDEV_DATA: path.join(tmp, 'data'), SLIDEV_DEFAULT_THEME: '', SLIDEV_AUTO_UPDATE: 'off', HOME: path.join(tmp, 'home'), USERPROFILE: path.join(tmp, 'home') })
const s = require('../server/slidev.js')
const { exportDeck } = require('../server/export.js')
const ran = () => JSON.parse(fs.readFileSync(path.join(tmp, 'ran'), 'utf8'))
const deck = name => put(`deck/${name}`, '# a\n')

test('- 로 시작하는 이름과 대문자 확장자', async () => {
  await exportDeck(deck('-a.md'), 'pdf')
  assert.equal(ran().args[1], './-a.md')
  assert.equal((await exportDeck(deck('B.MD'), 'md')).created, path.join(tmp, 'deck', 'B-md', 'B.md'))
})

test('결과 자리에 종류가 다른 것이 있으면 알리고 멈춤', async () => {
  const file = deck('c.md')
  for (const name of ['c.pdf', 'c.html']) fs.mkdirSync(path.join(tmp, 'deck', name))
  for (const name of ['c-png', 'c-md']) put(`deck/${name}`, '')
  for (const format of ['pdf', 'html', 'png', 'md']) await assert.rejects(exportDeck(file, format, { overwrite: true }), /자리에 이름이 같은 (파일이|폴더가) 있어/, format)
})

test('비밀번호를 걸지 못하면 이전 PDF 가 그대로임', async () => {
  const file = deck('d.md'), pdf = put('deck/d.pdf', '이전 PDF')
  await assert.rejects(exportDeck(file, 'pdf', { password: '1234' }), /비밀번호를 걸지 못했습니다/)
  assert.equal(fs.readFileSync(pdf, 'utf8'), '이전 PDF')
  assert.ok(!fs.existsSync(ran().args[ran().args.indexOf('--output') + 1]))
})

test('취소한 내보내기는 멈추고 답하지 않으며, 다음 요청은 그대로 함', async () => {
  const child = spawn(process.execPath, [path.join(__dirname, '../server/mcp.js')], { stdio: ['pipe', 'pipe', 'inherit'] })
  const answers = []
  require('readline').createInterface({ input: child.stdout }).on('line', l => answers.push(JSON.parse(l)))
  const send = msg => child.stdin.write(JSON.stringify({ jsonrpc: '2.0', ...msg }) + '\n')
  const build = (id, file) => send({ id, method: 'tools/call', params: { name: 'slidev_build', arguments: { file, format: 'pdf' } } })
  const wait = async check => { for (let i = 0; i < 100; i++) { if (check()) return; await new Promise(r => setTimeout(r, 50)) } assert.fail(`기다리다 끝남: ${check}`) }
  fs.rmSync(path.join(tmp, 'ran'))
  build(1, deck('slow.md')); build(2, deck('e.md')); build(3, deck('f.md'))
  await wait(() => fs.existsSync(path.join(tmp, 'ran')) && fs.readFileSync(path.join(tmp, 'ran'), 'utf8'))
  const { pid } = ran()
  send({ method: 'notifications/cancelled', params: { requestId: 2 } })   // 차례를 기다리는 것
  send({ method: 'notifications/cancelled', params: { requestId: 1 } })
  await wait(() => answers.some(a => a.id === 3))
  assert.ok(!s.alive(pid))
  assert.deepEqual(answers.map(a => [a.id, Boolean(a.result.isError)]), [[3, false]])
  assert.ok(!fs.existsSync(path.join(tmp, 'deck', 'e.pdf')))
  child.stdin.end()
  await new Promise(r => child.on('close', r))
  assert.deepEqual(fs.readdirSync(s.CLAIMS), [])
})

test('주인이 없는 기록은 치우고 차지함', () => {
  const old = (text, seconds) => { fs.writeFileSync(s.claimFile('npm'), text); const at = Date.now() / 1000 - seconds; fs.utimesSync(s.claimFile('npm'), at, at) }
  assert.ok(s.claim('npm')); assert.ok(!s.claim('npm'))
  old('', 1); assert.ok(!s.claim('npm'), '지금 쓰는 중일 수 있음')
  old('', 60); assert.ok(s.claim('npm'), '쓰다가 끊긴 빈 기록')
  old(JSON.stringify({ pid: process.pid }), os.uptime() + 60); assert.ok(s.claim('npm'), '컴퓨터를 다시 켜기 전의 기록')
  s.release('npm')
})

test('같은 덱은 하나의 경로로 부름', { skip: process.platform === 'linux' }, () => {
  const file = deck('g.md')
  if (process.platform === 'win32') { assert.equal(s.diskPath(file[0].toLowerCase() + file.slice(1)), file[0].toUpperCase() + file.slice(1)); return }
  const link = path.join(tmp, 'deck', '링크.md'.normalize('NFD'))
  fs.mkdirSync(path.join(tmp, 'other')); fs.renameSync(file, path.join(tmp, 'other', 'g.md')); fs.symlinkSync('../other/g.md', link)
  for (const form of ['NFC', 'NFD']) assert.equal(s.diskPath(path.join(tmp, 'deck', '링크.md'.normalize(form))), link)   // 결과를 링크 옆에 둠
  assert.equal(s.diskPath(path.join(tmp, 'DECK', 'C.md')), path.join(tmp, 'deck', 'c.md'))
})
