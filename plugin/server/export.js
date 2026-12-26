// 내보내기: html 은 build-html.js(한 파일), 나머지는 slidev export(Playwright). 결과는 덱 옆에 둠
const path = require('path')
const fs = require('fs')
const os = require('os')
const s = require('./slidev.js')

const swap = (f, to) => f.replace(/\.md$/i, to)
const token = info => Buffer.from(JSON.stringify(info), 'utf8').toString('base64url')
const QPDF = '@neslinesli93/qpdf-wasm'
const QPDF_VERSION = '0.3.1'
const TIMEOUT = 120000   // Slidev 의 기본값은 30초. 느린 컴퓨터는 모든 쪽을 처음 그리는 데 그보다 오래 걸림

async function exportDeck(file, format, { password, overwrite } = {}) {
  const root = s.findRoot(file)
  const pkg = s.findSlidev(root)

  if (format === 'html') {
    const out = swap(file, '.html')
    if (!overwrite && fs.existsSync(out) && !fs.readFileSync(out, 'utf8').slice(0, 4000).includes('property="slidev:version"')) {
      throw new s.ToolError(`${out} 은 Slidev 로 만든 파일이 아닙니다. 사용자에게 덮어써도 되는지 확인한 뒤 overwrite: true 로 부르세요.`)
    }
    const theme = await s.prepareTheme(file, root)
    const lines = await s.run('HTML 을 만들지 못했습니다', process.execPath, [path.join(s.HELPERS, 'build-html.js'), token({ entry: file, root, out, theme, slidevPath: pkg })], { cwd: root, env: s.slidevEnv(root) })
    const skipped = lines.filter(l => l.startsWith('SKIPPED ')).map(l => l.slice(8))
    return { created: out, ...(skipped.length && { notIncluded: skipped }) }   // public 폴더의 파일 가운데 덱이 / 경로로 쓰지 않은 것 등
  }

  // png 는 Slidev 가 폴더를 비우고 만들고, md 는 원본을 덮지 않게 하위 폴더로 보냄
  const out = format === 'png' ? swap(file, '-png') : format === 'md' ? path.join(swap(file, '-md'), path.basename(file)) : swap(file, `.${format}`)
  if (format === 'png' && !overwrite && fs.existsSync(out) && fs.readdirSync(out).some(n => !/\.png$/i.test(n) && n !== '.DS_Store')) {
    throw new s.ToolError(`${out} 폴더에 PNG 가 아닌 파일이 있습니다. 폴더를 비우고 다시 만들어도 되는지 사용자에게 확인한 뒤 overwrite: true 로 부르세요.`)
  }
  const theme = await s.prepareTheme(file, root)
  const ownTimeout = /\btimeout\s*:/.test(s.frontmatter(fs.readFileSync(file, 'utf8')))   // 덱의 export.timeout. 명령의 값이 이를 덮음
  if (format === 'md') fs.mkdirSync(path.dirname(out), { recursive: true })

  // 내보내기도 Vite 캐시를 쓰므로, 동시에 도는 다른 내보내기 · 미리보기와 겹치지 않는 캐시 이름을 차지함
  let slot = 1
  while (!s.claim(`export-${slot}`)) slot++
  const tmp = password && fs.mkdtempSync(path.join(os.tmpdir(), 'slidev-pdf-'))   // 암호 없는 PDF 는 임시 폴더에만 둠
  try {
    const made = tmp ? path.join(tmp, 'plain.pdf') : out
    await s.run(`${format} 로 내보내지 못했습니다`, process.execPath,
      ['-r', path.join(s.HELPERS, 'export-timeout.js'), ...s.slidevArgs(pkg, file, theme), 'export', path.relative(root, file), '--format', format, '--output', made, ...(ownTimeout ? [] : ['--timeout', String(TIMEOUT)]), ...(theme ? ['--theme', theme] : [])],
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
