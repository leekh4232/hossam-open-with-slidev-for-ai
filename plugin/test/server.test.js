// 실제 Slidev 로 MCP 서버를 시험함. 몇 분 걸림. 전용 Slidev 를 쓰므로 설치된 사본에서 실행함: node --test ~/.slidev-for-ai/app/plugin/test/server.test.js
const { test, after } = require('node:test')
const assert = require('node:assert')
const fs = require('fs')
const os = require('os')
const path = require('path')
const { spawn } = require('child_process')

const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'slidev-for-ai-test-')))
const data = process.env.TEST_DATA || path.join(tmp, 'data')   // TEST_DATA: 테마를 다시 받지 않게 할 때
const deck = (name, text) => { const f = path.join(tmp, name); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); return f.normalize('NFC') }
const a = deck('a.md', '---\ntitle: 덱 a\n---\n\n# 제목 a\n\n---\n\n# 둘째 쪽\n')
const b = deck('b.md', '---\ntitle: 덱 b\n---\n\n# 제목 b\n')
const c = deck('[01] 과목/c.md', '---\ntheme: seriph\ntitle: 덱 c\n---\n\n# 제목 c\n\n<Mark />\n')
deck('[01] 과목/components/Mark.vue', '<template><b>컴포넌트 확인</b></template>')

/** Claude 세션 하나 흉내 */
function session() {
  const child = spawn(process.execPath, [path.join(__dirname, '../server/mcp.js')], { stdio: ['pipe', 'pipe', 'inherit'], env: { ...process.env, SLIDEV_DATA: data, SLIDEV_PORT: '3230', SLIDEV_DEFAULT_THEME: '${user_config.default_theme}', SLIDEV_AUTO_UPDATE: 'off' } })
  const waiting = new Map()
  let id = 0
  require('readline').createInterface({ input: child.stdout }).on('line', l => { const m = JSON.parse(l); waiting.get(m.id)(m); waiting.delete(m.id) })
  const rpc = (method, params) => new Promise(r => { waiting.set(++id, r); child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n') })
  const call = async (name, args = {}) => { const { result } = await rpc('tools/call', { name, arguments: args }); const t = result.content[0].text; return result.isError ? { error: t } : name === 'slidev_themes' ? t : JSON.parse(t) }
  return { rpc, call, close: () => child.exitCode !== null ? null : new Promise(r => { child.on('close', r); child.stdin.end() }) }
}
const up = url => fetch(url).then(r => r.ok, () => false)
const one = session(), two = session()
after(async () => { await one.close(); await two.close(); fs.rmSync(tmp, { recursive: true, force: true }) })

test('두 플러그인의 버전이 같음', () => {
  assert.equal(require('../.claude-plugin/plugin.json').version, require('../.codex-plugin/plugin.json').version)
})

test('도구 목록과 잘못된 입력', async () => {
  assert.equal((await one.rpc('tools/list')).result.tools.length, 7)
  assert.match((await one.call('slidev_open', { file: 'a.md' })).error, /절대 경로/)
  assert.match((await one.call('slidev_open', { file: path.join(tmp, 'x.md') })).error, /파일이 없습니다/)
  assert.match((await one.call('slidev_open', { file: deck('t.md', '---\ntheme: no-such-theme\n---\n# t\n') })).error, /내장 목록에도 없습니다/)
})

test('세션 둘이 덱 셋을 동시에 열고, 목록 · 재사용 · 중지를 함께 씀', async () => {
  const opened = await Promise.all([one.call('slidev_open', { file: a }), two.call('slidev_open', { file: b }), one.call('slidev_open', { file: c })])
  for (const o of opened) { assert.ok(!o.error, o.error); assert.ok(await up(o.url)) }
  assert.equal(new Set(opened.map(o => o.port)).size, 3)
  assert.equal((await two.call('slidev_list')).length, 3)
  assert.equal((await two.call('slidev_open', { file: a })).port, opened[0].port)
  assert.equal((await one.call('slidev_open', { file: a, restart: true })).port, opened[0].port)
  assert.ok(await up(opened[0].url))
  await two.call('slidev_stop', { file: a })
  await new Promise(r => setTimeout(r, 1500))
  assert.equal(await up(opened[0].url), false)
  assert.equal((await one.call('slidev_list')).length, 2)
})

test('폴더에서 슬라이드 찾기', async () => {
  deck('메모.md', '# 슬라이드가 아닌 글\n')
  deck('node_modules/x/d.md', '---\ntheme: seriph\n---\n')
  const { decks, open, partial } = await one.call('slidev_list', { folder: tmp })
  const of = f => decks.find(d => d.file === f)
  assert.deepEqual([of(a).deck, of(b).deck, of(c).deck, of(c).theme], [true, false, true, 'seriph'])
  assert.equal(decks.find(d => d.file.endsWith('메모.md'.normalize('NFC'))).deck, false)
  assert.ok(!decks.some(d => d.file.includes('node_modules')))
  assert.equal(open.length, 2)
  assert.equal(partial, false)
})

test('내보내기', async () => {
  for (const [format, out] of [['html', 'c.html'], ['pdf', 'c.pdf'], ['png', 'c-png'], ['pptx', 'c.pptx'], ['md', 'c-md/c.md']]) {
    const r = await one.call('slidev_build', { file: c, format })
    assert.ok(!r.error, r.error)
    assert.deepEqual(r.created, [path.join(path.dirname(c), out)])
    assert.ok(fs.existsSync(r.created[0]))
  }
  assert.match(fs.readFileSync(path.join(path.dirname(c), 'c.html'), 'utf8'), /컴포넌트 확인/)
  const r = await one.call('slidev_build', { file: a, format: 'pdf', password: '1234' })
  assert.ok(!r.error, r.error)
  assert.ok(fs.readFileSync(r.created[0]).includes('/Encrypt'))
  deck('b.html', '<p>직접 만든 파일</p>')
  assert.match((await one.call('slidev_build', { file: b, format: 'html' })).error, /덮어써도/)
})

test('public 폴더의 그림을 / 경로로 쓴 덱도 HTML 한 파일로 만듦', async () => {
  // 테마가 그림을 직접 읽는 경우: / 로 시작하는 경로를 디스크의 절대 경로로 읽음
  deck('pub/theme/package.json', '{"name":"slidev-theme-t","version":"1.0.0"}')
  deck('pub/theme/vite.config.mjs', `import { readFileSync } from 'node:fs'
export default { plugins: [{ name: 't', apply: 'build', enforce: 'pre', load(id) { if (id.endsWith('.svg')) return 'export default ' + JSON.stringify('data:image/svg+xml;base64,' + readFileSync(id, 'base64')) } }] }`)
  const svg = name => `<svg xmlns="http://www.w3.org/2000/svg"><title>${name}</title></svg>`
  const names = ['img', 'md', 'css', 'cover', 'icon']
  for (const name of names) deck(`pub/public/art/${name}.svg`, svg(name))
  const p = deck('pub/p.md', `---
theme: ./theme
favicon: /art/icon.svg
background: /art/cover.svg
---

<img src="/art/img.svg" />

![](/art/md.svg)

<style>
h1 { background: url(/art/css.svg) }
</style>
`)
  const r = await one.call('slidev_build', { file: p, format: 'html' })
  assert.ok(!r.error, r.error)
  assert.ok(!r.notIncluded?.some(f => f.includes('art')), String(r.notIncluded))
  const html = fs.readFileSync(r.created[0], 'utf8')
  for (const name of names) assert.ok(html.includes(Buffer.from(svg(name)).toString('base64')), name)
  deck('secret.svg', svg('secret'))
  for (const src of ['/art/none.svg', '/../../secret.svg']) {
    const { error } = await one.call('slidev_build', { file: deck('pub/q.md', `# q\n\n<img src="${src}" />\n`), format: 'html' })
    assert.ok(error?.includes(`파일을 찾지 못했습니다: ${src}`), error)
  }
})

test('이름에 % 가 든 덱도 다른 이름과 똑같이 내보냄', async () => {
  // 슬라이드를 찾지 못하면 시간 초과가 되거나 오류 화면이 찍힘
  deck('%/img/a.svg', '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300"><rect width="300" height="300" fill="red"/></svg>')
  const [plain, ...odd] = await Promise.all(['기준', '50% 할인', '50%25'].map(async name => {
    const r = await one.call('slidev_build', { file: deck(`%/${name}.md`, '---\ntitle: t\n---\n\n# 제목\n\n<img src="./img/a.svg">\n'), format: 'png' })
    assert.ok(!r.error, r.error)
    return fs.readFileSync(path.join(r.created[0], '1.png'))
  }))
  for (const png of odd) assert.ok(png.equals(plain))
})

test("# 과 ' 가 든 이름과 폴더의 덱과 테마도 똑같이 내보내고 엶", async () => {
  const text = theme => `---\ntheme: "${theme}"\n---\n\n# 제목\n\n<Hi />\n\n<img src="./img/a.svg">\n`
  const made = async (dir, theme, name) => {
    deck(`${dir}/img/a.svg`, '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300"><rect width="300" height="300" fill="red"/></svg>')
    deck(`${dir}/components/Hi.vue`, '<template><b>부품</b></template>')
    deck(`${theme}/package.json`, '{"name":"slidev-theme-t","version":"1.0.0"}')
    deck(`${theme}/layouts/cover.vue`, '<template><div style="border: 20px solid blue"><slot /></div></template>')
    const file = deck(`${dir}/${name}.md`, text(path.posix.relative(dir, theme)))
    const r = await one.call('slidev_build', { file, format: 'png' })
    assert.ok(!r.error, r.error)
    return [file, fs.readFileSync(path.join(r.created[0], '1.png'))]
  }
  const [[, plain], [file, inHash], [, hashTheme]] = await Promise.all([made('해시/기준', '해시/테마1', 'a'), made('해시/C# 수업/1주', '해시/테마2', "a #1's"), made('해시/밖', '해시/F# 테마', 'a')])
  assert.ok(inHash.equals(plain)); assert.ok(hashTheme.equals(plain))
  const opened = await one.call('slidev_open', { file })
  assert.ok(await up(opened.url))
  await one.call('slidev_stop', { file })
})

test('- 로 시작하는 이름, 링크한 md, src 에만 % 가 든 덱, theme: none 도 열고 내보냄', async () => {
  const text = (theme = '') => `---\ntitle: t\n${theme}---\n\n# 제목\n\n<img src="./img/a.svg">\n`
  deck('꼴/img/a.svg', '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300"><rect width="300" height="300" fill="red"/></svg>')
  deck('꼴/다른/원본.md', text()); deck('꼴/다른/img/a.svg', fs.readFileSync(path.join(tmp, '꼴/img/a.svg'), 'utf8')); deck('꼴/50% s.md', text())
  const files = [deck('꼴/기준.md', text()), deck('꼴/-a.md', text()), deck('꼴/src.md', '---\nsrc: "./50% s.md"\n---\n'), deck('꼴/none.md', text('theme: none\n'))]
  if (process.platform !== 'win32') { fs.symlinkSync('다른/원본.md', path.join(tmp, '꼴/link.md')); files.push(path.join(tmp, '꼴/link.md')) }
  const pngs = []
  for (const file of files) {
    const r = await one.call('slidev_build', { file, format: 'png' })
    assert.ok(!r.error, `${file}: ${r.error}`)
    assert.deepEqual(r.created, [file.replace(/\.md$/, '-png')])
    pngs.push(fs.readFileSync(path.join(r.created[0], '1.png')))
    const opened = await one.call('slidev_open', { file })
    assert.ok(!opened.error, `${file}: ${opened.error}`)
    assert.ok(await up(opened.url))
    await one.call('slidev_stop', { file })
  }
  files.forEach((file, i) => { if (!file.endsWith('none.md')) assert.ok(pngs[i].equals(pngs[0]), file) })
})

test('자모로 나뉜 한글 폴더(macOS)에서도 HTML 을 만듦', async () => {
  const f = path.join(tmp, '보고서'.normalize('NFD'), 'n.md')
  fs.mkdirSync(path.dirname(f)); fs.writeFileSync(f, '---\ntitle: n\n---\n\n# 제목 n\n')
  for (const file of process.platform === 'darwin' ? [f, f.normalize('NFC')] : [f]) {
    const r = await one.call('slidev_build', { file, format: 'html' })
    assert.ok(!r.error, r.error)
    assert.ok(fs.existsSync(r.created[0]))
  }
})

test('세션이 끝나면 그 세션이 띄운 서버만 끝남', async () => {
  const before = await two.call('slidev_list')
  await one.close()
  await new Promise(r => setTimeout(r, 1500))
  assert.deepEqual((await two.call('slidev_list')).map(p => p.file), [b])
  assert.equal(await up(before.find(p => p.file === c).url), false)
})
