// 자동 업데이트를 가짜 GitHub 와 가짜 설치 스크립트로 시험함. 사용자 폴더는 임시 폴더이고 인터넷에 연결하지 않음 (macOS): node --test plugin/test/update.test.js
const { test, after } = require('node:test')
const assert = require('node:assert')
const fs = require('fs')
const os = require('os')
const path = require('path')
const { spawnSync } = require('child_process')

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
/** latest 가 최신 릴리스일 때의 업데이트. script 는 그 릴리스의 install.sh */
function update(latest, script) {
  const fake = path.join(HOME, 'fake.js')
  fs.writeFileSync(fake, `globalThis.fetch = async url => url.includes('/releases/latest')
    ? new Response(null, { status: 302, headers: { location: 'https://github.com/x/releases/tag/v${latest}' } }) : new Response(${JSON.stringify(script)})`)
  const { status, stderr } = run(['-r', fake, path.join(ROOT, 'app', 'installer', 'update.js')])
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
