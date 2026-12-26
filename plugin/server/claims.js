// Hossam Open with Slidev — 여러 프로세스(VS Code 창, cli.js, AI 세션)가 함께 쓰는 자원을 하나씩 쓰게 하는 기록.
// <dir>/<이름>.json 을 배타적으로 만든 쪽이 그 이름의 자원(포트, Vite 캐시, npm 이 쓰는 폴더)을 가짐
const path = require('path')
const fs = require('fs')
const os = require('os')

function alive(pid) { try { process.kill(pid, 0); return true } catch (e) { return e.code === 'EPERM' } }

module.exports = dir => {
  const claimFile = name => path.join(dir, `${name}.json`)
  function readClaim(name) { try { return JSON.parse(fs.readFileSync(claimFile(name), 'utf8')) } catch { return null } }
  function release(name) { fs.rmSync(claimFile(name), { force: true }) }
  /** 주인이 없는 기록인가: 주인 프로세스가 끝났거나, 컴퓨터를 다시 켜기 전의 것이거나(같은 pid 를 다른 프로그램이 받았을 수 있음), 쓰다가 끊겨 읽을 수 없음 */
  function stale(name) {
    let written
    try { written = fs.statSync(claimFile(name)).mtimeMs } catch { return false }   // 방금 풀림
    const c = readClaim(name)
    return c ? !alive(c.pid) || written < Date.now() - os.uptime() * 1000 : Date.now() - written > 10000   // 읽을 수 없는 것은 지금 쓰는 중일 수 있어 10초를 봄
  }
  /** 이름을 차지하면 true. 주인이 없는 기록은 지우고 다시 시도함 */
  function claim(name, info = {}) {
    fs.mkdirSync(dir, { recursive: true })
    for (let i = 0; i < 2; i++) {
      try { fs.writeFileSync(claimFile(name), JSON.stringify({ ...info, pid: process.pid }), { flag: 'wx' }); return true } catch (e) { if (e.code !== 'EEXIST') throw e }
      if (!stale(name)) return false
      release(name)
    }
    return false
  }
  return { claim, claimFile, readClaim, release, stale }
}
