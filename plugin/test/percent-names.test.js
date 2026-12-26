// 이름에 % 가 든 덱의 요청 주소를 Vite 가 읽을 수 있게 바로잡는지 시험한다: node --test plugin/test/percent-names.test.js
const { test } = require('node:test')
const assert = require('node:assert')
const { fixUrl } = require('../server/percent-fix.js')

// 브라우저는 주소의 % 는 그대로 두고 공백과 한글만 바꿔 보낸다
const sent = path => new URL(path, 'http://localhost').href.slice('http://localhost'.length)

test('슬라이드 요청이 실제 이름으로 풀림', () => {
  for (const deck of ['50% 할인.md', '50%할인.md', '100%.md', 'a %PATH% & b.md', 'My%20deck %ba.md', '%ED%95%A0 할%25.md', '할인.md']) {
    const url = fixUrl(sent(`/${deck}__slidev_1.md?import`), deck)
    assert.strictEqual(decodeURI(url), `/${deck}__slidev_1.md?import`, deck)
  }
})

test('폴더와 그림의 % 도 고치고 바른 주소는 그대로 둠', () => {
  assert.strictEqual(decodeURI(fixUrl(sent('/@fs/t/50% 폴더/a 30%.svg?t=1'))), '/@fs/t/50% 폴더/a 30%.svg?t=1')
  for (const url of ['/', '*', '/a.svg?x=%zz', '/%ED%95%A0%20a.svg', '/50%25.svg', '/50%2520off.md__slidev_1.md']) assert.strictEqual(fixUrl(url, '50%20off.md'), url)
})
