// 내보내기 시간 제한을 정하는 규칙을 시험함: node --test plugin/test/export-timeout.test.js
const { test } = require('node:test')
const assert = require('node:assert')
const fs = require('fs')
const os = require('os')
const path = require('path')
const { spawnSync } = require('child_process')

const HOOK = path.join(__dirname, '..', 'server', 'export-timeout.js')
const { hasTimeout } = require(HOOK)

/** 시간 제한만 찍는 가짜 Slidev. own: Slidev 의 코드에 적힌 기본값 */
function fakeSlidev(t, { own, separate }) {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'export timeout ')))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const put = (name, text) => { const f = path.join(root, 'node_modules', '@slidev', name); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text) }
  const code = `export const limit = timeout => ({\n    ${own},\n  }).timeout\n`
  put(separate ? 'export/dist/index.mjs' : 'cli/dist/export-abc.mjs', code)
  put('cli/bin/slidev.mjs', `import { limit } from '${separate ? '../../export/dist/index.mjs' : '../dist/export-abc.mjs'}'
const at = process.argv.indexOf('--timeout')
console.log(limit(at < 0 ? process.env.DECK_TIMEOUT && Number(process.env.DECK_TIMEOUT) || undefined : Number(process.argv[at + 1])))`)
  return ({ deck = '# a\n', args = [], env = {} } = {}) => {
    fs.writeFileSync(path.join(root, 'a.md'), deck)
    const run = spawnSync(process.execPath, ['-r', HOOK, path.join(root, 'node_modules/@slidev/cli/bin/slidev.mjs'), 'export', 'a.md', ...args], { cwd: root, encoding: 'utf8', env: { ...process.env, ...env } })
    assert.strictEqual(run.status, 0, run.stderr)
    return Number(run.stdout)
  }
}

for (const separate of [true, false]) test(`Slidev 의 기본값만 120초로 바꿈 (${separate ? '@slidev/export' : '@slidev/cli/dist/export-*'})`, t => {
  const limit = fakeSlidev(t, { own: 'timeout: timeout ?? 3e4', separate })
  assert.strictEqual(limit(), 120000)
  assert.strictEqual(limit({ args: ['--timeout', '5000'] }), 5000)
  assert.strictEqual(limit({ env: { DECK_TIMEOUT: '300000' } }), 300000)   // config: 아래 등 어떤 꼴로 적었든 Slidev 가 읽은 덱의 값
})

test('기본값을 찾지 못하면 --timeout 을 넘기고, 덱이나 명령에 값이 있으면 넘기지 않음', t => {
  const limit = fakeSlidev(t, { own: 'timeout: timeout || DEFAULTS', separate: true })
  assert.strictEqual(limit(), 120000)
  assert.strictEqual(limit({ args: ['--timeout', '5000'] }), 5000)
  assert.strictEqual(limit({ deck: '---\nexport:\n  timeout: 300000\n---\n', env: { DECK_TIMEOUT: '300000' } }), 300000)
})

test('슬라이드를 찍기 전에 내용이 다 그려지기를 기다림', t => {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'export-wait-')))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const file = path.join(root, 'node_modules', '@slidev', 'export', 'dist', 'index.mjs')
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, `const slide = { waitFor: async () => {} }
export async function go(no, pages, page) {
  await slide.waitFor();
}`)
  const main = path.join(root, 'main.mjs')
  fs.writeFileSync(main, `import { go } from './node_modules/@slidev/export/dist/index.mjs'
const seen = []
const el = child => ({ querySelector: () => child })
const look = check => (slides, images) => { globalThis.document = { querySelectorAll: () => slides, images }; return check() }
await go(1, [1], { waitForFunction: () => seen.push('쪽 하나') })
await go('print', [], { waitForFunction: () => seen.push('쪽 없음') })
await go('print', [1, 2], { waitForFunction: check => { const at = look(check); seen.push(at([], []), at([el({}), el(null)], []), at([el({})], [{ complete: false, loading: 'auto' }]), at([el({}), el({})], [{ complete: true }, { complete: false, loading: 'lazy' }])) } })
console.log(JSON.stringify(seen))`)
  const run = spawnSync(process.execPath, ['-r', HOOK, main, 'export'], { cwd: root, encoding: 'utf8' })
  assert.strictEqual(run.stdout.trim(), '[false,false,false,true]', run.stderr)
})

test('export: 바로 아래에 숫자로 적은 timeout 만 덱의 제한으로 봄', () => {
  const has = front => [front, front.replace(/\n/g, '\r\n')].map(f => hasTimeout(`---\n${f}\n---\n`))
  for (const front of ['export:\n  format: pdf\n  timeout: 60000', 'export: # 설명\n\n# 설명\n    timeout: 6e4 # 1분', 'export: { timeout: 60000 }', 'export: {\n  a: { b: 1 },\n  timeout: 60000, # 1분\n}', 'export: {"timeout":60000}', '"export":\n  "timeout": 0']) assert.deepStrictEqual(has(front), [true, true], front)
  for (const front of ['title: x', 'export.timeout: 5000', 'timeout: 5000', 'monaco:\n  timeout: 5000', 'export:\n  format: pdf\nmonaco: { timeout: 5000 }', 'export:\n  a:\n    timeout: 5000', 'export: { a: { timeout: 5000 } }', 'export:\n  # timeout: 5000\n  format: pdf', 'export: { load-timeout: 5000 }', 'export:\n  timeout:', 'export:\n  timeout: \'5000\'', 'info: |\n  export:\n    timeout: 5000']) assert.deepStrictEqual(has(front), [false, false], front)
})
