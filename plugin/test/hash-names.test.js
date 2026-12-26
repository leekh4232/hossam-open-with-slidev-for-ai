// 이름에 # · ? · 따옴표가 든 덱과 폴더를 Vite 가 읽을 수 있는 경로로 바꾸는지 시험한다: node --test plugin/test/hash-names.test.js
const { test } = require('node:test')
const assert = require('node:assert')
const fs = require('fs')
const os = require('os')
const path = require('path')
const { linkFolders } = require('../server/hash-fix.js')

test('# 이 든 폴더를 # 없는 경로로 열고, 바깥 폴더도 ../ 로 찾음', t => {
  const tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'hash-names-')))
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }))
  const deep = path.join(tmp, 'C# 수업', '자료', '1주 #2')
  for (const dir of [deep, path.join(tmp, '테마'), path.join(tmp, 'C# 수업', '그림')]) { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, 'a.txt'), path.basename(dir)) }

  assert.deepStrictEqual(linkFolders(path.join(tmp, '테마'), tmp), [])
  for (let i = 0; i < 2; i++) {   // 두 번째에는 이미 만든 링크를 씀
    const pairs = linkFolders(deep, tmp)
    assert.deepStrictEqual(pairs.map(([real]) => real), [deep, path.dirname(deep), path.join(tmp, 'C# 수업')])
    const [[, alias]] = pairs
    assert.doesNotMatch(alias, /[#?]/)
    const read = (...to) => fs.readFileSync(path.join(alias, ...to, 'a.txt'), 'utf8')
    assert.deepStrictEqual([read(), read('..', '..', '그림'), read('..', '..', '..', '테마')], ['1주 #2', '그림', '테마'])
    fs.writeFileSync(path.join(alias, 'b.txt'), '원본에 씀')
    assert.strictEqual(fs.readFileSync(path.join(deep, 'b.txt'), 'utf8'), '원본에 씀')
  }
})

test('슬라이드 id 는 파일 이름만 바꾸고 폴더는 그대로 둠', () => {
  for (const [file, id] of [["/f'x/a #1's.md", "/f'x/a ＃1_s.md"], ['C:\\수업\\왜?.md', 'C:\\수업\\왜？.md'], ['/수업/50% a & b.md', '/수업/50% a & b.md']]) assert.strictEqual(globalThis.owsSlideId(file), id)
})
