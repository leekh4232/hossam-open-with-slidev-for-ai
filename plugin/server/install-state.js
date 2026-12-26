// 전용 폴더(~/.slidev-for-ai)의 잠금과 기록. MCP 서버(update.js)와 설치 프로그램(installer/)이 함께 씀
//   install.lock    설치 · 업데이트 · 제거를 하나만 돌게 하는 잠금. 내용은 주인의 pid
//   update.json     { checkedAt, trying, tries, cuts, status, version, at, message }. 잠금을 가진 update.js(installer)만 씀
//   sessions/       떠 있는 MCP 서버마다 <pid>.json. 그 서버가 쓰는 Slidev 와 Node.js 를 설치 프로그램이 지우지 않게 함
// 업데이트할 때는 이전 버전의 update.js 가 새 버전의 setup.js 를 부르므로, 파일 이름과 모양을 바꾸면 이전 버전과 맞지 않게 됨
const path = require('path')
const fs = require('fs')
const os = require('os')

const ROOT = path.join(os.homedir(), '.slidev-for-ai')
const APP = path.join(ROOT, 'app')
const LOCK = path.join(ROOT, 'install.lock')
const STATE = path.join(ROOT, 'update.json')
const SESSIONS = path.join(ROOT, 'sessions')
const DAY = 24 * 60 * 60 * 1000
const LOCK_MAX = 2 * 60 * 60 * 1000   // 주인이 죽은 뒤 다른 프로그램이 같은 pid 를 받아도 풀리게

function alive(pid) { try { process.kill(pid, 0); return true } catch (e) { return e.code === 'EPERM' } }
function readJson(file) { try { return JSON.parse(fs.readFileSync(file, 'utf8')) } catch { return null } }
/** 버전 a 가 b 보다 높은가. 둘 다 x.y.z */
function newer(a, b) {
  const [x, y] = [a, b].map(v => v.split('.').map(Number))
  const i = x.findIndex((n, k) => n !== y[k])
  return i >= 0 && x[i] > y[i]
}
const versionOf = app => readJson(path.join(app, 'plugin', '.claude-plugin', 'plugin.json'))?.version ?? null

// ---------- 잠금 ----------
const lockOwner = () => { try { return Number(fs.readFileSync(LOCK, 'utf8')) } catch { return 0 } }
function lockIsStale() {
  try {
    const age = Date.now() - fs.statSync(LOCK).mtimeMs, pid = lockOwner()
    return age > LOCK_MAX || (pid > 0 && !alive(pid))
  } catch { return false }   // 방금 풀림. 다음에 다시 시도함
}
/** 잠그면 true. 기다리지 않음 */
function lock() {
  const take = () => { try { fs.writeFileSync(LOCK, String(process.pid), { flag: 'wx' }); return true } catch (e) { if (e.code !== 'EEXIST') throw e; return false } }
  if (take()) return true
  if (!lockIsStale()) return false
  fs.rmSync(LOCK, { force: true })
  if (!take()) return false
  // 죽은 잠금을 둘이 함께 치우면 나중 것이 먼저 것을 지울 수 있어, 잠시 뒤에도 내 것인지 봄
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 500)
  return lockOwner() === process.pid
}
function unlock() { if (lockOwner() === process.pid) fs.rmSync(LOCK, { force: true }) }

// ---------- 업데이트 기록 ----------
const readState = () => readJson(STATE) || {}
function writeState(state) {
  fs.writeFileSync(`${STATE}.new`, JSON.stringify(state, null, 2))
  fs.renameSync(`${STATE}.new`, STATE)
}
/** 마지막으로 물은 지 하루가 지났는가. 시계를 되돌려 기록이 앞날이면 지난 것으로 봄 */
function due({ checkedAt = 0 }) {
  const passed = Date.now() - checkedAt
  return passed < 0 || passed >= DAY
}

// ---------- 떠 있는 서버 ----------
const sessionFile = pid => path.join(SESSIONS, `${pid}.json`)
function addSession({ modules, node }) {
  fs.mkdirSync(SESSIONS, { recursive: true })
  fs.writeFileSync(sessionFile(process.pid), JSON.stringify({ modules, node }))
}
function removeSession() { fs.rmSync(sessionFile(process.pid), { force: true }) }
/** 떠 있는 서버들이 쓰는 { modules, node }. 죽은 기록은 지움 */
function liveSessions() {
  if (!fs.existsSync(SESSIONS)) return []
  return fs.readdirSync(SESSIONS).flatMap(name => {
    const session = readJson(path.join(SESSIONS, name))
    if (session && alive(parseInt(name))) return [session]
    fs.rmSync(path.join(SESSIONS, name), { force: true })
    return []
  })
}

module.exports = { APP, DAY, ROOT, addSession, alive, due, liveSessions, lock, lockOwner, newer, readJson, readState, removeSession, unlock, versionOf, writeState }
