// Slidev 에 넘기는 테마 경로를 시험함. Slidev 를 띄우지 않고 process.platform 만 바꿔 Windows 를 흉내 냄: node --test plugin/test/theme-path.test.js
const { test, after } = require('node:test')
const assert = require('node:assert')
const fs = require('fs')
const os = require('os')
const path = require('path')

const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'slidev-for-ai-theme-')))
after(() => fs.rmSync(tmp, { recursive: true, force: true }))

// macOS 에서는 역슬래시가 든 폴더 이름, Windows 에서는 하위 폴더가 됨
const modules = `${path.join(tmp, 'run')}\\modules`, data = `${path.join(tmp, 'run')}\\data`
const server = path.join(tmp, 'server')
fs.cpSync(path.join(__dirname, '../server'), server, { recursive: true })
fs.writeFileSync(path.join(server, 'runtime.json'), JSON.stringify({ modules, data }))
const bundled = path.join(modules, '@slidev/theme-default'), downloaded = path.join(data, 'themes/node_modules/@slidev/theme-seriph')
for (const dir of [bundled, downloaded]) { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, 'package.json'), '{}') }
fs.writeFileSync(path.join(data, 'themes/package.json'), '{"dependencies":{"@slidev/theme-seriph":"1"}}')

process.env.SLIDEV_DATA = ''
process.env.SLIDEV_DEFAULT_THEME = 'C:\\themes\\my'
const { prepareTheme } = require(path.join(server, 'slidev.js'))
async function themeOn(platform, theme) {
  const file = path.join(tmp, 'deck.md')
  fs.writeFileSync(file, theme ? `---\ntheme: ${theme}\n---\n` : '# 제목\n')
  const real = Object.getOwnPropertyDescriptor(process, 'platform')
  Object.defineProperty(process, 'platform', { ...real, value: platform })
  try { return await prepareTheme(file, tmp) } finally { Object.defineProperty(process, 'platform', real) }
}
const slash = p => p.replace(/\\/g, '/')

test('Windows 에서는 테마 경로를 / 로 넘김', async () => {
  assert.equal(await themeOn('win32', 'default'), slash(bundled))
  assert.equal(await themeOn('win32', 'seriph'), slash(downloaded))
  assert.equal(await themeOn('win32'), 'C:/themes/my')
  assert.equal(await themeOn('win32', 'C:\\themes\\deck'), 'C:/themes/deck')
  assert.equal(await themeOn('win32', './theme'), '')   // Slidev 가 프런트매터를 그대로 읽음
})

test('다른 운영체제에서는 경로를 바꾸지 않음', async () => {
  assert.equal(await themeOn('darwin', 'default'), bundled)
  assert.equal(await themeOn('darwin', 'seriph'), downloaded)
})

test('Slidev 가 스스로 읽는 값은 그대로 두고, 빈 값은 없는 것으로 봄', async () => {
  for (const theme of ['none', 'themes/my', '@/themes/my', '../my', '"@/a #1"']) assert.equal(await themeOn('darwin', theme), '', theme)
  for (const theme of ['\ntitle: x', '""', '~', '# 설명\ntitle: x']) assert.equal(await themeOn('darwin', theme), 'C:\\themes\\my', theme)
  assert.equal(await themeOn('darwin', 'seriph # 설명'), downloaded)
  assert.equal(await themeOn('win32', '.\\my'), './my')
  assert.equal(await themeOn('darwin', '"../C# 테마"'), path.resolve(tmp, '..', 'C# 테마'))   // hash-fix.js 가 바꿀 수 있게
})
