// 미리보기 서버 관리. 덱 하나가 서버 하나 · 포트 하나를 씀
// 서버 정보는 DATA/claims/port-<포트>.json 에 있어 다른 Claude 세션(데스크톱 앱 · CLI)에서도 같은 목록을 보고 중지할 수 있음
// 서버는 띄운 세션이 끝날 때 함께 끝남
const path = require('path')
const fs = require('fs')
const net = require('net')
const http = require('http')
const { execFileSync, spawn } = require('child_process')
const s = require('./slidev.js')

const own = new Set()         // 이 세션이 띄운 포트
const opening = new Map()     // 덱 → 시작 중인 Promise (같은 덱을 겹쳐 띄우지 않게)
const sleep = ms => new Promise(r => setTimeout(r, ms))
const answers = port => new Promise(resolve => {
  const req = http.get({ host: 'localhost', port, timeout: 2000 }, res => { res.resume(); resolve(true) })
  req.on('error', () => resolve(false)).on('timeout', () => req.destroy())
})

/** host 의 port 가 비었는가. 모든 주소에 묶은 서버는 listen 검사에 안 걸릴 수 있어 접속도 해 봄 */
async function portFree(port, host) {
  const used = await new Promise(resolve => {
    const c = net.connect({ port, host, timeout: 500 })
    const done = r => { c.destroy(); resolve(r) }
    c.once('connect', () => done(true)).once('error', () => done(false)).once('timeout', () => done(false))
  })
  return !used && new Promise(resolve => {
    const srv = net.createServer()
    srv.once('error', e => resolve(e.code !== 'EADDRINUSE')).listen(port, host, () => srv.close(() => resolve(true)))
  })
}
/** 빈 포트를 골라 차지함. Vite 는 localhost 를 ::1 에 묶는 일이 많아 IPv4 · IPv6 둘 다 봄 */
async function claimPort(start, info) {
  for (let port = start; port <= 65535; port++) {
    if (await portFree(port, '127.0.0.1') && await portFree(port, '::1') && s.claim(`port-${port}`, { ...info, port })) return port
  }
  throw new s.ToolError(`포트 ${start} 부터 빈 포트가 없습니다.`)
}

/** pid 가 이 포트의 Slidev 인가. 기록이 낡아 pid 를 다른 프로그램이 이어받았을 때 엉뚱한 것을 끝내지 않게 함 */
function isSlidev({ pid, port }) {
  if (!s.alive(pid)) return false
  try {
    const cmd = process.platform === 'win32'
      ? execFileSync('powershell', ['-NoProfile', '-Command', `(Get-CimInstance Win32_Process -Filter "ProcessId=${Number(pid)}").CommandLine`], { encoding: 'utf8', windowsHide: true })
      : execFileSync('ps', ['-ww', '-o', 'command=', '-p', String(pid)], { encoding: 'utf8' })
    return cmd.includes('slidev.mjs') && cmd.includes(`--port ${port}`)
  } catch { return false }
}
/** 모든 세션의 미리보기 [{ file, url, port, pid, ready }]. 죽은 기록은 지움 */
function list() {
  const names = fs.existsSync(s.CLAIMS) ? fs.readdirSync(s.CLAIMS).filter(n => /^port-\d+\.json$/.test(n)).map(n => n.slice(0, -5)) : []
  return names.flatMap(name => {
    const c = s.readClaim(name)
    if (!c) return []
    if (c.ready === undefined ? !s.stale(name) : isSlidev(c)) return [{ ...c, url: `http://localhost:${c.port}/` }]
    s.release(name)
    return []
  })
}
const find = file => list().find(p => p.file === file)

function stop(file) {
  const p = find(file)
  if (!p || p.ready === undefined) throw new s.ToolError(`띄워 둔 미리보기가 없습니다: ${file}`)
  s.killTree(p.pid)
  s.release(`port-${p.port}`)
  own.delete(p.port)
  return { stopped: file, port: p.port }
}

/** 덱을 띄우고 { file, url, port } 를 돌려줌. 이미 떠 있으면 그 서버를 씀 */
function open(file, restart) {
  if (!opening.has(file)) opening.set(file, start(file, restart).finally(() => opening.delete(file)))
  return opening.get(file)
}
async function start(file, restart) {
  let old = find(file)
  while (old && !old.ready && !(old.ready === false && await answers(old.port))) { await sleep(500); old = find(file) }   // 다른 세션이 띄우는 중. 그 세션이 끊겨 기록만 남았으면 응답을 보고 씀
  if (old && !restart && await answers(old.port)) return { file, url: old.url, port: old.port }

  const root = s.findRoot(file)
  const pkg = s.findSlidev(root)
  const theme = await s.prepareTheme(file, root)
  if (old) {
    stop(file)
    // 열려 있는 브라우저 탭이 다시 이어지도록 같은 포트가 비기를 최대 5초 기다림
    for (let i = 0; i < 25 && !(await portFree(old.port, '127.0.0.1') && await portFree(old.port, '::1')); i++) await sleep(200)
  }
  const port = await claimPort(old ? old.port : s.START_PORT, { file })
  const name = `port-${port}`
  const logFile = path.join(s.DATA, 'logs', `${name}.log`)
  fs.mkdirSync(path.dirname(logFile), { recursive: true })
  const log = fs.openSync(logFile, 'w')
  let ended = false
  const child = spawn(process.execPath, [...s.slidevArgs(pkg), s.entryArg(root, file), '--port', String(port), ...(theme ? ['--theme', theme] : [])],
    { cwd: root, stdio: ['ignore', log, log], detached: process.platform !== 'win32', windowsHide: true, env: { ...process.env, ...s.slidevEnv(root), NO_COLOR: '1', OWS_PORT: String(port) } })
  fs.closeSync(log)
  child.on('error', () => { ended = true }).on('exit', () => { ended = true; if (own.delete(port)) s.release(name) })
  own.add(port)
  const save = ready => fs.writeFileSync(s.claimFile(name), JSON.stringify({ file, port, pid: child.pid, ready }))
  if (child.pid) save(false)

  for (const t0 = Date.now(); Date.now() - t0 < 120000 && !ended; await sleep(300)) {
    if (await answers(port) && !ended) { save(true); return { file, url: `http://localhost:${port}/`, port } }
  }
  if (!ended) s.killTree(child.pid)
  own.delete(port)
  s.release(name)
  const lines = fs.readFileSync(logFile, 'utf8').replace(/\x1b\[[0-9;]*m/g, '').split(/[\r\n]+/).map(l => l.trim()).filter(Boolean)
  throw new s.ToolError(`Slidev 서버를 띄우지 못했습니다: ${s.causeOf(lines) || '2분 안에 응답이 없습니다'} (로그: ${logFile})`)
}

/** 이 세션이 띄운 서버를 모두 끝냄 */
function stopOwn() {
  for (const port of own) {
    const c = s.readClaim(`port-${port}`)
    if (c && c.ready !== undefined) s.killTree(c.pid)
    s.release(`port-${port}`)
  }
  own.clear()
}

module.exports = { list, open, stop, stopOwn }
