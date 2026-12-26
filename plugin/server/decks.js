// 폴더 아래의 md 파일을 찾아 슬라이드로 보이는 것을 가림. 패널(hooks/register.tsx)의 목록에 씀
const path = require('path')
const fs = require('fs')
const { frontmatterTheme } = require('./slidev.js')

const LIMIT_MS = 3000   // 홈 폴더처럼 큰 곳에서 열었을 때 패널이 오래 멈추지 않게

/** 슬라이드로 보이는가: 프런트매터가 있고, 그 안에 theme 이 있거나 뒤에 쪽 구분선(---)이 있음 */
function looksLikeDeck(text) {
  const m = text.match(/^\uFEFF?---[ \t]*\r?\n[\s\S]*?\r?\n---[ \t]*(?:\r?\n|$)/)
  return Boolean(m) && (frontmatterTheme(text) !== null || /^---[ \t]*$/m.test(text.slice(m[0].length)))
}
/** { decks: [{ file, theme, deck }], partial }. 시간 안에 다 못 보면 partial 이 true */
function findDecks(folder) {
  const until = Date.now() + LIMIT_MS
  const decks = [], queue = [folder]
  while (queue.length) {
    if (Date.now() > until) return { decks, partial: true }
    const dir = queue.shift()   // 가까운 폴더부터
    let entries
    try { entries = fs.readdirSync(dir, { withFileTypes: true }) } catch { continue }   // 권한이 없는 폴더
    for (const e of entries) {
      const full = path.join(dir, e.name)
      if (e.isDirectory()) { if (!e.name.startsWith('.') && e.name !== 'node_modules') queue.push(full); continue }
      if (!e.isFile() || !/\.md$/i.test(e.name)) continue
      let text
      try { text = fs.readFileSync(full, 'utf8') } catch { continue }
      decks.push({ file: full, theme: frontmatterTheme(text) || '', deck: looksLikeDeck(text) })
    }
  }
  return { decks, partial: false }
}

module.exports = { findDecks, looksLikeDeck }
