// 이름에 # · ? · 따옴표가 든 덱과 폴더를 Vite 가 읽을 수 있는 경로로 바꾸는지 시험한다: node --test plugin/test/hash-names.test.js
const { test } = require('node:test')
const assert = require('node:assert')
const fs = require('fs')
const os = require('os')
const path = require('path')
const { spawnSync } = require('child_process')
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

test('폴더 이름의 대소문자나 한글 표기가 디스크와 달라도 # 없는 경로를 바깥에 만들고, 사용자의 폴더에는 아무것도 남기지 않음', { skip: process.platform === 'linux' && '이름을 글자 그대로 구분함' }, t => {
  const tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'hash-names-')))
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }))
  const names = [['Lecture', 'lecture'], ...process.platform === 'darwin' ? [['강의'.normalize('NFD'), '강의']] : []]
  for (const [disk, given] of names) {
    const dir = path.join(tmp, disk, 'C# 수업')
    fs.mkdirSync(dir, { recursive: true })
    fs.writeFileSync(path.join(dir, 'a.txt'), 'a')
    const [[, alias]] = linkFolders(path.join(tmp, given, 'C# 수업'), tmp)
    assert.strictEqual(fs.readFileSync(path.join(alias, 'a.txt'), 'utf8'), 'a')
    assert.deepStrictEqual(fs.readdirSync(path.join(tmp, disk)), ['C# 수업'])
  }
})

test('# 이 든 폴더의 덱이 바깥 폴더의 파일을 부르면 읽고, 파일 링크를 만들 수 없으면(윈도우 일반 사용자) 부르는 파일만 복사함', t => {
  const tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'hash-names-')))
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }))
  const dir = path.join(tmp, 'C# 수업'), common = path.join(tmp, '공통.md')
  fs.mkdirSync(dir)
  fs.writeFileSync(path.join(dir, 'a.md'), '---\nsrc: ../공통.md\n---\n')
  fs.writeFileSync(common, '하나')
  fs.writeFileSync(path.join(tmp, '다른.md'), '')
  const outside = home => path.dirname(linkFolders(dir, path.join(tmp, home))[0][1])
  assert.strictEqual(fs.readFileSync(path.join(outside('링크'), '공통.md'), 'utf8'), '하나')

  // Slidev 가 파일을 허용하는 폴더까지 바꿔야 바깥 그림이 막히지 않음: package.json 이 있는 폴더, 없으면 덱의 윗폴더
  const top = dir => linkFolders(dir, path.join(tmp, '링크')).at(-1)[0]
  assert.strictEqual(top(dir), tmp)
  const deck = path.join(tmp, '과목', 'C# 자료', '1주')
  fs.mkdirSync(deck, { recursive: true })
  assert.strictEqual(top(deck), path.dirname(deck))
  fs.writeFileSync(path.join(tmp, '과목', 'package.json'), '{}')
  assert.strictEqual(top(deck), path.join(tmp, '과목'))

  const { symlinkSync } = fs
  t.mock.method(fs, 'symlinkSync', (target, at, type) => {
    if (type === 'file') throw Object.assign(new Error('EPERM'), { code: 'EPERM' })
    symlinkSync(target, at, type)
  })
  for (const text of ['하나', '둘']) {   // 원본을 고치고 다시 열면 새 내용이 됨
    fs.writeFileSync(common, text)
    const at = outside('복사')
    assert.strictEqual(fs.readFileSync(path.join(at, '공통.md'), 'utf8'), text)
    assert.ok(!fs.existsSync(path.join(at, '다른.md')))
  }
  assert.strictEqual(fs.readFileSync(common, 'utf8'), '둘')
})

test('Slidev 를 # 폴더의 바깥에서 실행해도(VS Code 의 작업 폴더) 덱을 찾고, 실제 경로도 # 없는 경로로 답함', t => {
  const tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'hash-names-')))
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }))
  fs.mkdirSync(path.join(tmp, '덱', 'C# 수업'), { recursive: true })
  fs.writeFileSync(path.join(tmp, '덱', 'C# 수업', 'a #1.md'), '# 글')
  fs.writeFileSync(path.join(tmp, 'slidev.mjs'), `import fs from 'node:fs'; import path from 'node:path'
const file = path.resolve(process.argv[2]); console.log(JSON.stringify([file, fs.realpathSync.native(file)].map(f => path.basename(path.dirname(f))).concat(fs.readFileSync(file, 'utf8'))))`)
  // 실제 경로와 글자가 다른 폴더: VS Code 는 드라이브를 소문자(c:)로 주고, macOS 의 /tmp 같은 폴더는 링크임
  let cwd = path.join(tmp, '덱')
  if (process.platform === 'win32') cwd = cwd[0].toLowerCase() + cwd.slice(1)
  else { fs.symlinkSync(cwd, path.join(tmp, '링크')); cwd = path.join(tmp, '링크') }
  for (const folder of ['', cwd]) {
    const { stdout, stderr } = spawnSync(process.execPath, ['-r', require.resolve('../server/hash-fix.js'), path.join(tmp, 'slidev.mjs'), path.join(folder, 'C# 수업', 'a #1.md'), '--port', '3030'],
      { cwd, encoding: 'utf8', env: { ...process.env, HOME: tmp, USERPROFILE: tmp } })
    assert.strictEqual(stdout.trim(), JSON.stringify(['C＃ 수업', 'C＃ 수업', '# 글']), stderr)
  }
})

test('슬라이드 id 는 파일 이름만 바꾸고 폴더는 그대로 둠', () => {
  for (const [file, id] of [["/f'x/a #1's.md", "/f'x/a ＃1_s.md"], ['C:\\수업\\왜?.md', 'C:\\수업\\왜？.md'], ['/수업/50% a & b.md', '/수업/50% a & b.md']]) assert.strictEqual(globalThis.owsSlideId(file), id)
})
