// 테마를 다 받기 전에 쓰지 않는지 시험함. 가짜 npm 을 쓰며 인터넷에 연결하지 않음: node --test plugin/test/npm-install.test.js
const { test, after } = require('node:test')
const assert = require('node:assert')
const fs = require('fs')
const os = require('os')
const path = require('path')

const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'slidev-for-ai-npm-')))
after(() => fs.rmSync(tmp, { recursive: true, force: true }))

const server = path.join(tmp, 'server'), data = path.join(tmp, 'data'), npm = path.join(tmp, 'npm.js'), calls = path.join(tmp, 'calls')
fs.cpSync(path.join(__dirname, '../server'), server, { recursive: true })
fs.writeFileSync(path.join(server, 'runtime.json'), JSON.stringify({ modules: path.join(tmp, 'none'), data, npm }))
// 진짜 npm 처럼 패키지의 package.json 이 먼저 생기고, 나머지를 푼 뒤에 폴더의 package.json 에 적음
fs.writeFileSync(npm, `const fs = require('fs')
fs.appendFileSync(${JSON.stringify(calls)}, 'x')
const dir = 'node_modules/@slidev/theme-seriph'
if (fs.existsSync(dir)) process.exit(1)
fs.mkdirSync(dir, { recursive: true })
fs.writeFileSync(dir + '/package.json', '{}')
setTimeout(() => {
  fs.writeFileSync(dir + '/style.css', '')
  fs.writeFileSync('package.json', JSON.stringify({ dependencies: { '@slidev/theme-seriph': '1' } }))
}, 1500)`)
process.env.SLIDEV_DATA = ''
const { prepareTheme } = require(path.join(server, 'slidev.js'))
const file = path.join(tmp, 'deck.md')
fs.writeFileSync(file, '---\ntheme: seriph\n---\n')
const target = path.join(data, 'themes/node_modules/@slidev/theme-seriph')
const use = async () => { const dir = await prepareTheme(file, tmp); assert.ok(fs.existsSync(path.join(dir, 'style.css')), '다 받기 전에 씀') }

test('받다가 끊긴 폴더는 지우고 다시 받으며, 받는 동안 온 요청은 끝나기를 기다림', async () => {
  fs.mkdirSync(target, { recursive: true })
  fs.writeFileSync(path.join(target, 'package.json'), '{}')
  const first = use()
  while (!fs.existsSync(calls) || !fs.existsSync(path.join(target, 'package.json'))) await new Promise(r => setTimeout(r, 20))
  await Promise.all([first, use()])
  await use()
  assert.equal(fs.readFileSync(calls, 'utf8'), 'x')
})
