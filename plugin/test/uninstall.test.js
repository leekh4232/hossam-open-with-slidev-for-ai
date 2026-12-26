// 제거를 임시 폴더의 설치본 두 개로 시험함. 이 컴퓨터의 Claude 와 Codex 실행 파일을 쓰지만 설정은 임시 폴더의 것임 (macOS): node --test plugin/test/uninstall.test.js
const { test, after } = require('node:test')
const assert = require('node:assert')
const fs = require('fs')
const os = require('os')
const path = require('path')
const { spawnSync } = require('child_process')

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'slidev-for-ai-uninstall-')), REPO = path.join(__dirname, '../..')
const CLAUDE = path.join(TMP, 'claude'), CODEX = path.join(TMP, 'codex')
after(() => fs.rmSync(TMP, { recursive: true, force: true }))

/** home 을 사용자 폴더로 하여 실행함. 부른 쪽의 CODEX_HOME 같은 변수가 새어 들면 사용자의 등록을 지우므로 환경을 물려주지 않음 */
function run(home, args) {
  const { status, stdout, stderr } = spawnSync(process.execPath, args, { encoding: 'utf8', env: { PATH: process.env.PATH, HOME: home, CLAUDE_CONFIG_DIR: CLAUDE, CODEX_HOME: CODEX } })
  assert.equal(status, 0, stderr)
  return stdout
}
/** Slidev 없이 등록까지만 한 설치본 */
function install(name) {
  const home = path.join(TMP, name), app = path.join(home, '.slidev-for-ai', 'app')
  for (const dir of ['.claude-plugin', '.agents', 'installer', 'plugin']) fs.cpSync(path.join(REPO, dir), path.join(app, dir), { recursive: true })
  return { home, app, setup: path.join(app, 'installer', 'setup.js') }
}
const register = ({ home, app }) => run(home, ['-e', `const a = require(${JSON.stringify(path.join(app, 'installer', 'apps.js'))}); for (const x of [a.claude, a.chatgpt]) x.register(${JSON.stringify(app)})`])
const uninstall = ({ home, setup }) => run(home, [setup, 'uninstall'])
const files = [path.join(CLAUDE, 'settings.json'), path.join(CLAUDE, 'plugins', 'known_marketplaces.json'), path.join(CODEX, 'config.toml')]
const contents = () => files.map(f => (fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : ''))
const registered = () => contents().map(text => text.includes('hossam-slidev-for-ai'))
const cached = () => [CLAUDE, CODEX].map(d => fs.existsSync(path.join(d, 'plugins', 'cache', 'hossam-slidev-for-ai')))

test('다른 설치본의 등록과 사본은 남기고 알리며, 제 것은 지움', () => {
  for (const dir of [CLAUDE, CODEX]) fs.mkdirSync(dir)
  const mine = install('mine'), other = install('other')
  register(mine)
  // 가운데 파일은 PATH 에 claude 가 있을 때만 생김. 없으면 설정에 직접 적음
  const [inClaude, , inCodex] = registered()
  assert.ok(inClaude && inCodex)
  const before = contents(), copies = cached()
  assert.ok(copies[1])

  const said = uninstall(other)
  assert.match(said, /- Claude: 다른 설치본\(.*mine.*\)의 등록이라 지우지 않고/)
  assert.match(said, /- ChatGPT\(Codex\): 다른 설치본\(.*mine.*\)의 등록이라 지우지 않고/)
  assert.deepEqual(contents(), before)
  assert.deepEqual(cached(), copies)
  assert.ok(!fs.existsSync(other.app))

  assert.equal(uninstall(mine), '')
  assert.deepEqual(registered(), [false, false, false])
  assert.deepEqual(cached(), [false, false])
})
