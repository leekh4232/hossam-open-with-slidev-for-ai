// 내보내기: html 은 build-html.js(한 파일), 나머지는 slidev export(Playwright). 결과는 덱 옆에 둠
const path = require('path')
const fs = require('fs')
const os = require('os')
const s = require('./slidev.js')

const swap = (f, to) => f.replace(/\.md$/i, to)
const token = info => Buffer.from(JSON.stringify(info), 'utf8').toString('base64url')
const QPDF = '@neslinesli93/qpdf-wasm'
const QPDF_VERSION = '0.3.1'

/** 결과를 쓸 자리에 이름은 같고 종류가 다른 것(파일 자리의 폴더, 폴더 자리의 파일)이 있으면 그 사정을 알림 */
function checkOutput(p, dir) {
  if (fs.existsSync(p) && fs.statSync(p).isDirectory() !== dir) throw new s.ToolError(`${p} 자리에 이름이 같은 ${dir ? '파일이' : '폴더가'} 있어 결과를 만들 수 없습니다. 이름을 바꾸거나 옮긴 뒤 다시 하세요.`)
}

async function exportDeck(file, format, { password, overwrite } = {}) {
  const root = s.findRoot(file)
  const pkg = s.findSlidev(root)

  if (format === 'html') {
    const out = swap(file, '.html')
    checkOutput(out, false)
    if (!overwrite && fs.existsSync(out) && !fs.readFileSync(out, 'utf8').slice(0, 4000).includes('property="slidev:version"')) {
      throw new s.ToolError(`${out} 은 Slidev 로 만든 파일이 아닙니다. 사용자에게 덮어써도 되는지 확인한 뒤 overwrite: true 로 부르세요.`)
    }
    const theme = await s.prepareTheme(file, root)
    const lines = await s.run('HTML 을 만들지 못했습니다', process.execPath, [path.join(s.HELPERS, 'build-html.js'), token({ entry: file, root, out, theme, slidevPath: pkg })], { cwd: root, env: s.slidevEnv(root) })
    const skipped = lines.filter(l => l.startsWith('SKIPPED ')).map(l => l.slice(8))
    return { created: out, ...(skipped.length && { notIncluded: skipped }) }   // public 폴더의 파일 가운데 덱이 / 경로로 쓰지 않은 것 등
  }

  // png 는 Slidev 가 폴더를 비우고 만들고, md 는 원본을 덮지 않게 하위 폴더로 보냄
  const out = format === 'png' ? swap(file, '-png') : format === 'md' ? path.join(swap(file, '-md'), swap(path.basename(file), '.md')) : swap(file, `.${format}`)
  checkOutput(format === 'md' ? path.dirname(out) : out, format === 'md' || format === 'png')
  if (format === 'png' && !overwrite && fs.existsSync(out) && fs.readdirSync(out).some(n => !/\.png$/i.test(n) && n !== '.DS_Store')) {
    throw new s.ToolError(`${out} 폴더에 PNG 가 아닌 파일이 있습니다. 폴더를 비우고 다시 만들어도 되는지 사용자에게 확인한 뒤 overwrite: true 로 부르세요.`)
  }
  const theme = await s.prepareTheme(file, root)
  if (format === 'md') fs.mkdirSync(path.dirname(out), { recursive: true })

  // 내보내기도 Vite 캐시를 쓰므로, 동시에 도는 다른 내보내기 · 미리보기와 겹치지 않는 캐시 이름을 차지함
  let slot = 1
  while (!s.claim(`export-${slot}`)) slot++
  const tmp = password && fs.mkdtempSync(path.join(os.tmpdir(), 'slidev-pdf-'))   // 암호 없는 PDF 는 임시 폴더에만 둠
  try {
    const made = tmp ? path.join(tmp, 'plain.pdf') : out
    await s.run(`${format} 로 내보내지 못했습니다`, process.execPath,
      ['-r', path.join(s.HELPERS, 'export-timeout.js'), ...s.slidevArgs(pkg), 'export', s.entryArg(root, file), '--format', format, '--output', made, ...(theme ? ['--theme', theme] : [])],
      { cwd: root, env: { ...s.slidevEnv(root), OWS_PORT: `export-${slot}` } })
    if (tmp) {
      const dir = await s.npmInstall('PDF 비밀번호 도구(qpdf)를 내려받지 못했습니다', s.TOOLS_DIR, QPDF, QPDF_VERSION)
      await s.run('PDF 비밀번호를 걸지 못했습니다', process.execPath, [path.join(s.HELPERS, 'encrypt.js'), token({ pkgDir: dir, input: made, output: out })], { cwd: root, env: { OWS_PDF_PASSWORD: password } })
    }
  } finally {
    s.release(`export-${slot}`)
    if (tmp) fs.rmSync(tmp, { recursive: true, force: true })
  }
  return { created: out }
}

module.exports = { exportDeck }
