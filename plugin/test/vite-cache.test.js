// 서버마다 자기 Vite 캐시를 쓰고, Slidev 폴더에 쓸 수 없으면 사용자 폴더를 쓰는지 시험함: node --test plugin/test/vite-cache.test.js
const { test } = require('node:test')
const assert = require('node:assert')
const fs = require('fs')
const os = require('os')
const path = require('path')
const { spawnSync } = require('child_process')

test('쓸 수 있으면 Slidev 폴더, 없으면 사용자 폴더의 캐시', t => {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'vite cache ')))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const cli = path.join(root, 'node_modules', '@slidev', 'cli'), entry = path.join(cli, 'dist', 'a.mjs')
  fs.mkdirSync(path.dirname(entry), { recursive: true })
  // Slidev 53 의 dist 에 적힌 두 줄
  fs.writeFileSync(entry, `const isInstalledGlobally = { value: true }, join = (...a) => a.join('/'), uniq = a => [...new Set(a)]
const options = { cliRoot: ${JSON.stringify(cli)}, userWorkspaceRoot: '/work' }
console.log(JSON.stringify({
  cacheDir: isInstalledGlobally.value ? join(options.cliRoot, "node_modules/.vite") : void 0,
  allow: uniq([options.userWorkspaceRoot]),
}))`)
  const run = () => JSON.parse(spawnSync(process.execPath, ['-r', path.join(__dirname, '../server/vite-cache.js'), entry], { encoding: 'utf8', env: { ...process.env, HOME: root, USERPROFILE: root, OWS_PORT: '3030' } }).stdout)
  const own = path.join(cli, 'node_modules', '.vite', 'port-3030'), home = path.join(root, '.open-with-slidev', 'vite', 'port-3030')
  assert.deepStrictEqual(run(), { cacheDir: own, allow: [own, '/work'] })
  fs.rmSync(path.join(cli, 'node_modules'), { recursive: true })
  fs.writeFileSync(path.join(cli, 'node_modules'), '')   // 폴더를 만들 수 없는 자리
  assert.deepStrictEqual(run(), { cacheDir: home, allow: [home, '/work'] })
})
