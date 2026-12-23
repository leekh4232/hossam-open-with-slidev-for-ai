// 이 Node.js 를 써도 되는지 봄. 오래된 Node.js 로도 실행되므로 옛 문법만 씀
// 되면 { node, npm } 을 JSON 으로 찍고 0 으로, 안 되면 1 로 끝냄. 인자는 PATH 에서 찾은 node 의 경로
var fs = require('fs')
var path = require('path')

// @slidev/cli 53.5.2 의 engines 는 >=22.22.0. 함께 설치되는 패키지가 24.11 미만과 홀수 버전을 받지 않아 더 좁게 봄
var v = process.version.slice(1).split('.').map(Number)
var ok = process.version.indexOf('-') < 0 && ((v[0] === 22 && v[1] >= 22) || (v[0] === 24 && v[1] >= 11) || (v[0] >= 26 && v[0] % 2 === 0))

// 받은 경로를 먼저 봄. process.execPath 는 링크를 푼 경로라 Homebrew 에서는 업데이트할 때 사라짐. volta 처럼 대신 실행하는 파일이면 execPath 에서 찾음
var found = null
if (ok) {
  [process.argv[2], process.execPath].forEach(function (node) {
    ['../lib/node_modules', 'node_modules'].forEach(function (dir) {
      var npm = path.resolve(path.dirname(node), dir, 'npm/bin/npm-cli.js')
      if (!found && fs.existsSync(npm)) found = { node: node, npm: npm }
    })
  })
}
if (!found) process.exit(1)
console.log(JSON.stringify(found))
