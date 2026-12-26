// 자동 업데이트의 본체. MCP 서버(plugin/server/update.js)가 하루에 한 번 따로 띄움. 화면이 없으므로 출력은 update.log 에 남김
// 최신 정식 릴리스가 설치된 것보다 높으면 그 태그의 설치 스크립트를 그대로 실행함. Node.js 준비와 설치 순서를 두 벌 두지 않기 위함임
const path = require('path')
const fs = require('fs')
const { spawnSync } = require('child_process')
const { APP, ROOT, due, lock, newer, readJson, readState, unlock, versionOf, writeState } = require('../plugin/server/install-state.js')

const REPO = 'leekh4232/hossam-open-with-slidev-for-ai'
const WIN = process.platform === 'win32'
const LOG = path.join(ROOT, 'update.log')
const MAX_TRIES = 3   // 버전 하나의 설치가 실패해도 되는 횟수. 하루 간격이며 시도마다 수백 MB 를 받음
const GIVE_UP = '자동으로는 더 시도하지 않으니 설치 명령을 다시 실행하세요.'

const get = (url, options) => fetch(url, { signal: AbortSignal.timeout(30000), ...options })

/** 최신 정식 릴리스의 버전. API 는 같은 인터넷 주소에서 시간당 60번까지라 교실에서 막힐 수 있어, 릴리스 페이지가 넘겨주는 주소를 읽음 */
async function latestVersion() {
  const { headers } = await get(`https://github.com/${REPO}/releases/latest`, { method: 'HEAD', redirect: 'manual' })
  const found = /\/releases\/tag\/v(\d+\.\d+\.\d+)$/.exec(headers.get('location') || '')
  return found && found[1]
}

/** 릴리스의 설치 스크립트를 받아 실행함. 출력 전체를 돌려줌 */
async function runInstaller(version) {
  const tag = `refs/tags/v${version}`, name = WIN ? 'install.ps1' : 'install.sh'
  const response = await get(`https://raw.githubusercontent.com/${REPO}/${tag}/${name}`)
  if (!response.ok) throw new Error(`설치 스크립트를 받지 못했습니다. (HTTP ${response.status})`)
  const script = path.join(ROOT, name)
  fs.writeFileSync(script, (WIN ? '\uFEFF' : '') + await response.text())   // PowerShell 5.1 은 BOM 이 없는 파일의 한글을 깨뜨림

  // 앱이 띄운 프로세스의 PATH 에는 사용자가 설치한 Node.js 가 없을 수 있음. 지금 쓰는 것을 계속 찾게 함
  const { node } = readJson(path.join(APP, 'plugin', 'server', 'runtime.json'))
  if (!node.startsWith(path.join(ROOT, 'node') + path.sep)) process.env.PATH = path.dirname(node) + path.delimiter + process.env.PATH
  process.env.SLIDEV_FOR_AI_REF = tag
  process.env.SLIDEV_FOR_AI_AUTO = String(process.pid)
  const [command, args] = WIN ? ['powershell', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', script]] : ['/bin/sh', [script]]
  const log = fs.openSync(LOG, 'w')
  try {
    const { error } = spawnSync(command, args, { stdio: ['ignore', log, log], windowsHide: true })
    if (error) throw error
  } finally {
    fs.closeSync(log)
    fs.rmSync(script, { force: true })
  }
  return fs.readFileSync(LOG, 'utf8')
}

async function update() {
  let state = readState()
  if (!due(state)) return   // 함께 뜬 다른 서버의 것이 방금 물었음
  const save = part => { state = { ...state, ...part }; writeState(state) }
  const finish = (status, version, message) => save({ status, version, message, at: Date.now() })
  const from = versionOf(APP)
  if (!from) return
  save({ checkedAt: Date.now() })   // 먼저 적어, 실패하거나 중간에 죽어도 하루에 한 번만 함
  const version = await latestVersion()
  if (!version || !newer(version, from)) return

  const failed = `${version} 업데이트를 설치하지 못했습니다. ${from} 버전은 그대로 쓸 수 있습니다.`
  // tries: 실패한 횟수. cuts: 결과를 적지 못하고 끊긴 횟수. 끊긴 것은 새 버전의 결함이 아니므로 그만두지 않고, 이어지면 알리기만 함
  const { tries, cuts = 0 } = state.trying === version ? state : { tries: 0 }
  if (tries >= MAX_TRIES) return
  if (cuts === MAX_TRIES) finish('failed', version, `${version} 업데이트가 ${cuts}번 중간에 끊겼습니다. ${from} 버전은 그대로 쓸 수 있습니다. 하루에 한 번 계속 시도하며, 설치 명령을 실행하면 바로 업데이트됩니다.`)
  save({ trying: version, tries, cuts: cuts + 1 })
  let output = '', reason = ''
  try { output = await runInstaller(version) } catch (e) { reason = e.message }
  save({ cuts: 0 })
  // 설치 스크립트의 종료 코드는 윈도우에서 믿을 수 없어 설치된 버전으로 판단함
  if (versionOf(APP) === version) {
    const notes = (output.split('[5/5]')[1] || '').split(/\r?\n/).filter(l => l.startsWith('- ')).map(l => ` ${l.slice(2)}`)
    finish('updated', version, `${version} 버전으로 업데이트했습니다. 이미 열려 있던 대화는 새로 열면 새 버전을 씁니다.${notes.join('')}`)
  } else {
    reason ||= (/끝내지 못했습니다: (.+)/.exec(output) || [])[1] || `자세한 내용은 ${LOG} 에 있습니다.`
    save({ tries: tries + 1 })
    finish('failed', version, `${failed} ${reason.trim()} ${tries + 1 < MAX_TRIES ? '하루 뒤에 다시 시도합니다.' : GIVE_UP}`)
  }
}

if (lock()) update().catch(() => { /* 오프라인 등. 하루 뒤에 다시 물음 */ }).finally(unlock)
