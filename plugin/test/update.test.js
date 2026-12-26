// 자동 업데이트를 가짜 GitHub 와 가짜 설치 스크립트로 시험함. 사용자 폴더는 임시 폴더이고 인터넷에 연결하지 않음 (macOS): node --test plugin/test/update.test.js
const { test, after } = require('node:test')
const assert = require('node:assert')
const fs = require('fs')
const os = require('os')
const path = require('path')
const { spawn, spawnSync } = require('child_process')

const HOME = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'slidev-for-ai-update-')))
const ROOT = path.join(HOME, '.slidev-for-ai'), PLUGIN = path.join(ROOT, 'app', 'plugin'), REPO = path.join(__dirname, '../..')
const manifest = path.join(PLUGIN, '.claude-plugin', 'plugin.json')
after(() => fs.rmSync(HOME, { recursive: true, force: true }))

const read = name => { try { return JSON.parse(fs.readFileSync(path.join(ROOT, name), 'utf8')) } catch { return {} } }
/** version 이 설치된 것처럼 꾸밈 */
function install(version) {
  fs.rmSync(ROOT, { recursive: true, force: true })
  for (const dir of ['installer', 'plugin/server']) fs.cpSync(path.join(REPO, dir), path.join(ROOT, 'app', dir), { recursive: true })
  fs.mkdirSync(path.dirname(manifest))
  fs.writeFileSync(manifest, JSON.stringify({ version }))
  fs.writeFileSync(path.join(PLUGIN, 'server', 'runtime.json'), JSON.stringify({ node: process.execPath, modules: '/x', data: path.join(ROOT, 'data') }))
}
const run = (args, env = {}) => spawnSync(process.execPath, args, { encoding: 'utf8', env: { ...process.env, HOME, ...env } })
const fake = path.join(HOME, 'fake.js'), updater = path.join(ROOT, 'app', 'installer', 'update.js')
/** latest 가 최신 릴리스이고 script 가 그 릴리스의 install.sh 인 가짜 GitHub */
function release(latest, script) {
  fs.writeFileSync(fake, `globalThis.fetch = async url => url.includes('/releases/latest')
    ? new Response(null, { status: 302, headers: { location: 'https://github.com/x/releases/tag/v${latest}' } }) : new Response(${JSON.stringify(script)})`)
}
function update(latest, script) {
  release(latest, script)
  const { status, stderr } = run(['-r', fake, updater])
  assert.equal(status, 0, stderr)
}
/** 새 대화의 서버가 붙일 알림 */
const notice = () => run(['-p', `require(${JSON.stringify(path.join(PLUGIN, 'server', 'update.js'))}).notice()`]).stdout.trim()
const nextDay = () => fs.writeFileSync(path.join(ROOT, 'update.json'), JSON.stringify({ ...read('update.json'), checkedAt: 1 }))
const GOOD = `echo "$SLIDEV_FOR_AI_REF" > "$HOME/ref"; echo '{"version":"0.4.0"}' > '${manifest}'`
const BAD = "echo '끝내지 못했습니다: 디스크가 가득 찼습니다.'"

test('새 릴리스의 태그로 설치하고 한 번만 알림', () => {
  install('0.3.0')
  update('0.4.0', GOOD)
  assert.equal(fs.readFileSync(path.join(HOME, 'ref'), 'utf8').trim(), 'refs/tags/v0.4.0')
  assert.equal(read('update.json').status, 'updated')
  assert.match(notice(), /0\.4\.0 버전으로 업데이트했습니다/)
  assert.equal(notice(), '')
  assert.ok(!fs.existsSync(path.join(ROOT, 'install.lock')))
})

test('같거나 낮은 릴리스는 설치하지 않음', () => {
  install('0.4.0')
  update('0.3.9', GOOD)
  assert.equal(read('update.json').status, undefined)
})

test('실패하면 하루에 한 번, 세 번까지만 시도함', () => {
  install('0.3.0')
  for (const tries of [1, 2, 3]) {
    update('0.4.0', BAD)
    assert.equal(read('update.json').tries, tries)
    assert.match(notice(), /디스크가 가득/)
    update('0.4.0', GOOD)   // 같은 날에는 묻지 않음
    assert.equal(read('app/plugin/.claude-plugin/plugin.json').version, '0.3.0')
    nextDay()
  }
  update('0.4.0', GOOD)
  assert.equal(read('update.json').tries, 3)
  assert.match(read('update.json').message, /설치 명령을 다시 실행/)
})

test('다른 설치가 돌면 물러나고, 죽은 잠금은 풀음', () => {
  install('0.3.0')
  const lock = path.join(ROOT, 'install.lock')
  fs.writeFileSync(lock, String(process.pid))
  update('0.4.0', GOOD)
  assert.deepEqual(read('update.json'), {})
  fs.writeFileSync(lock, String(spawnSync(process.execPath, ['-e', '']).pid))
  update('0.4.0', GOOD)
  assert.equal(read('update.json').status, 'updated')
})

test('중간에 끊긴 것은 실패로 세지 않고, 세 번 이어지면 알리고 계속 시도함', () => {
  install('0.3.0')
  release('0.4.0', 'kill -9 "$SLIDEV_FOR_AI_AUTO"')
  for (const cuts of [1, 2, 3, 4]) {
    assert.equal(run(['-r', fake, updater]).signal, 'SIGKILL')
    assert.equal(read('update.json').tries, 0)
    assert.equal(read('update.json').cuts, cuts)
    if (cuts < 4) assert.equal(notice(), '')
    else assert.match(notice(), /3번 중간에 끊겼습니다/)
    nextDay()
  }
  update('0.4.0', GOOD)
  assert.equal(read('update.json').status, 'updated')
})

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))
async function until(what, ready) {
  for (let i = 0; i < 100; i++) { if (ready()) return; await sleep(100) }
  assert.fail(`10초 안에 되지 않음: ${what}`)
}
test('대화가 하위 프로세스까지 닫혀도 업데이트를 마침', async () => {
  install('0.3.0')
  const started = path.join(HOME, 'started')
  release('0.4.0', `touch '${started}'; sleep 2; ${GOOD}`)
  const mark = `ORCA_PROVIDER_TREE=${path.basename(HOME)}`
  const server = spawn(process.execPath, ['-e', `require(${JSON.stringify(path.join(PLUGIN, 'server', 'update.js'))}).begin(); setInterval(() => {}, 1000)`],
    { stdio: 'ignore', env: { ...process.env, HOME, NODE_OPTIONS: `-r ${fake}`, ORCA_PROVIDER_TREE: path.basename(HOME) } })
  await until('업데이트 시작', () => fs.existsSync(started))
  // Orca 처럼 부모 관계와 환경 변수 표식으로 찾은 것을 모두 끝냄
  const rows = spawnSync('ps', ['-Eww', '-axo', 'pid=,ppid=,command='], { encoding: 'utf8', maxBuffer: 1 << 26 }).stdout.split('\n')
    .map(l => /^\s*(\d+)\s+(\d+)\s(.*)/.exec(l)).filter(Boolean).map(([, pid, ppid, command]) => ({ pid: Number(pid), ppid: Number(ppid), command }))
  const found = new Set([server.pid, ...rows.filter(r => r.command.includes(mark)).map(r => r.pid)])
  assert.ok(rows.some(r => r.pid === server.pid && r.command.includes(mark)), '표식을 읽지 못함')
  for (const pid of found) for (const r of rows) if (r.ppid === pid) found.add(r.pid)
  for (const pid of found) try { process.kill(pid, 'SIGKILL') } catch { /* 이미 끝남 */ }
  await until('업데이트 완료', () => read('update.json').status === 'updated' && !fs.existsSync(path.join(ROOT, 'install.lock')))
})
