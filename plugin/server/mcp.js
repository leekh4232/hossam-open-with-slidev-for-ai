// Claude Code · Codex 플러그인의 MCP 서버. 세션마다 하나씩 뜨고, 미리보기 서버를 직접 띄움. 도구 정의는 mcp-core.js 에 있음
const os = require('os')
const { spawn } = require('child_process')
const { version } = require('../.claude-plugin/plugin.json')
const { start } = require('./mcp-core.js')
const { diskPath, killTree, running } = require('./slidev.js')
const preview = require('./preview.js')
const { exportDeck } = require('./export.js')
const { FeedbackPage } = require('./feedback-page.js')
const update = require('./update.js')

// Codex 는 플러그인 사본 폴더에서 서버를 띄움. 윈도우는 실행 중인 프로세스의 작업 폴더를 바꾸지 못하게 하므로, 업데이트가 그 폴더를 갈 수 있게 비켜남
try { process.chdir(os.homedir()) } catch { /* 서버는 절대 경로만 씀 */ }

const MANUAL = 'https://leekh4232.github.io/hossam-open-with-slidev-for-ai/manual.html'

/** 기본 브라우저에 띄움. 여는 명령이 실패하면 false */
function openBrowser(url) {
  const [cmd, args] = process.platform === 'darwin' ? ['open', [url]] : process.platform === 'win32' ? ['cmd', ['/c', 'start', '', url]] : ['xdg-open', [url]]
  return new Promise(resolve => {
    spawn(cmd, args, { stdio: 'ignore', detached: true, windowsHide: true }).on('error', () => resolve(false)).on('exit', code => resolve(code === 0)).unref()
    setTimeout(resolve, 5000, true).unref()   // 브라우저가 닫힐 때까지 끝나지 않는 명령도 있음
  })
}

const feedback = new FeedbackPage({ version, openBrowser })

start({
  version,
  intro: 'Use these tools FIRST for any Slidev work (슬라이드, 발표 자료 제작 · 미리보기 · 내보내기), instead of running "slidev" or "npx slidev" in a shell. To show a preview, open the returned URL with the in-app browser tools; without them, call slidev_open with browser: true. Previews stop when the session that started them ends.',
  browser: true,
  resolve: diskPath,
  list: () => preview.list().map(({ file, url, ready }) => ({ file, url, ready: Boolean(ready) })),
  stop: preview.stop,
  async open(file, { restart, browser }) {
    const opened = await preview.open(file, restart)
    if (browser) openBrowser(opened.url)
    return opened
  },
  async build(file, format, options) {
    const made = []
    for (const f of format === 'all' ? ['html', 'pdf'] : [format]) made.push(await exportDeck(file, f, { ...options, password: f === 'pdf' ? options.password : undefined }))
    const notIncluded = made.flatMap(m => m.notIncluded || [])
    return { created: made.map(m => m.created), ...(notIncluded.length && { notIncluded }) }
  },
  feedback: () => feedback.open(),
  help: async () => `${await openBrowser(MANUAL) ? '기본 브라우저에 사용법 페이지를 열었습니다' : '기본 브라우저를 열지 못했습니다. 이 주소를 직접 여세요'}: ${MANUAL}`,
  notice: update.notice,
  about: update.about,
  close() {
    update.end()
    feedback.shut()
    for (const pid of running) killTree(pid)
    preview.stopOwn()
  },
})
update.begin()
