// 덱이 정한 내보내기 시간 제한의 판정을 시험함. Slidev 를 띄우지 않음: node --test plugin/test/export-timeout.test.js
const { test } = require('node:test')
const assert = require('node:assert')
const { hasTimeout } = require('../server/slidev.js')

test('export: 바로 아래에 숫자로 적은 timeout 만 덱의 제한으로 봄', () => {
  const has = (front) => [front, front.replace(/\n/g, '\r\n')].map(f => hasTimeout(`---\n${f}\n---\n`))
  for (const front of ['export:\n  format: pdf\n  timeout: 60000', 'export: # 설명\n\n# 설명\n    timeout: 6e4 # 1분', 'export: { timeout: 60000 }', 'export: {\n  a: { b: 1 },\n  timeout: 60000, # 1분\n}', 'export: {"timeout":60000}', '"export":\n  "timeout": 0']) assert.deepEqual(has(front), [true, true], front)
  for (const front of ['title: x', 'export.timeout: 5000', 'timeout: 5000', 'monaco:\n  timeout: 5000', 'export:\n  format: pdf\nmonaco: { timeout: 5000 }', 'export:\n  a:\n    timeout: 5000', 'export: { a: { timeout: 5000 } }', 'export:\n  # timeout: 5000\n  format: pdf', 'export: { load-timeout: 5000 }', 'export:\n  timeout:', 'export:\n  timeout: \'5000\'', 'info: |\n  export:\n    timeout: 5000']) assert.deepEqual(has(front), [false, false], front)
  assert.ok(!hasTimeout('# export:\n  timeout: 5000'))
})
