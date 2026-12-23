// 자동 업데이트의 서버 쪽. 하루에 한 번 installer/update.js 를 따로 띄우고, 그 결과를 사용자에게 알림
// 묻고 받고 설치하는 일은 모두 그 프로세스가 하므로 서버의 시작과 도구 응답은 기다리지 않음
const path = require('path')
const fs = require('fs')
const { spawn } = require('child_process')
const { version } = require('../.claude-plugin/plugin.json')
const { RUNTIME, env } = require('./slidev.js')
const state = require('./install-state.js')

const ON = !/^(false|off|no|0)$/i.test(env('SLIDEV_AUTO_UPDATE'))
const NOTICED = path.join(state.ROOT, 'update-noticed')   // 마지막으로 알린 결과의 시각

function begin() {
  if (!RUNTIME) return   // 설치 프로그램으로 설치한 것이 아님
  try { state.addSession(RUNTIME) } catch { /* 기록하지 못해도 서버는 씀 */ }
  const script = path.join(state.APP, 'installer', 'update.js')
  if (!ON || !state.due(state.readState()) || !fs.existsSync(script)) return
  // detached: 이 대화가 먼저 끝나도 업데이트를 마치게
  spawn(process.execPath, [script], { stdio: 'ignore', detached: true, windowsHide: true }).on('error', () => {}).unref()
}
function end() { try { state.removeSession() } catch { /* 다음 설치 때 지워짐 */ } }

/** 이 서버의 버전에서 알릴 만한 마지막 결과. 이미 더 높은 버전을 쓰고 있으면 null */
function lastResult() {
  const result = RUNTIME ? state.readState() : {}
  if (!result.status || state.newer(version, result.version)) return null
  return result.status === 'failed' && result.version === version ? null : result
}
/** 도구 결과에 붙일 알림. 결과 하나를 모든 대화를 통틀어 한 번만 알림 */
function notice() {
  const result = lastResult()
  if (!result) return ''
  try {
    if (fs.existsSync(NOTICED) && fs.readFileSync(NOTICED, 'utf8') === String(result.at)) return ''
    fs.writeFileSync(NOTICED, String(result.at))
  } catch { return '' }   // 적지 못하면 도구를 부를 때마다 되풀이되므로 알리지 않음
  return `[업데이트 알림: 사용자에게 한 번 전하세요] ${result.message}`
}
/** 패널에 보일 버전과 상태 */
function about() {
  const result = lastResult()
  if (result && result.version !== version) return { version, update: result.message }
  if (!RUNTIME) return { version, update: '' }
  const updated = result ? ` (${new Date(result.at).toLocaleDateString('sv-SE')}에 업데이트함)` : ''
  return { version, update: `자동 업데이트 ${ON ? '켜짐' : '꺼짐'}${updated}` }
}

module.exports = { about, begin, end, notice }
