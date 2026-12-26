// Hossam Open with Slidev — export time limit, preloaded into every `slidev export` (`node -r export-timeout.js …`).
// Slidev waits 30 seconds for the slides, too short for a slow computer. This changes that default to 120 seconds; a --timeout
// argument or a timeout in the deck, however it is written, still wins, because Slidev itself reads them.
// Slidev's limit covers only opening the page. It then waits for the slides with Playwright's own limit of 30 seconds, so the
// same limit is applied to those waits.
// On a busy computer the network can be quiet before the slides are drawn. Slidev then finds no slide and reports an empty file or
// folder as exported, so the capture also waits until every slide has its content and pictures.
// The code is in @slidev/export, or in @slidev/cli/dist/export-*.mjs in older versions. If the default is not written there the way
// we know, --timeout is added to the command instead, unless the command or the deck has a limit of its own.
const { register } = require('module')
const fs = require('fs')
const path = require('path')

const LIMIT = 120000
const DEFAULT = /\btimeout: timeout \?\? (?:3e4|30000)\b/

/** Runs in the page of the exporter */
const drawn = () => {
  const slides = [...document.querySelectorAll('.print-slide-container')]
  return slides.length > 0 && slides.every(s => s.querySelector('[class*="slidev-page"] > *')) && [...document.images].every(i => i.complete || i.loading === 'lazy')
}

const hooks = String.raw`export async function load(url, context, nextLoad) {
  const result = await nextLoad(url, context)
  if (result.source && /\/@slidev\/(cli\/dist\/export-|export\/dist\/)/.test(url)) result.source = String(result.source)
    .replace(${DEFAULT}, 'timeout: timeout ?? ${LIMIT}')
    .replace(/^(\s*)(?=await page\.goto\()/gm, '$1if (typeof timeout === "number") page.setDefaultTimeout(timeout);\n$1')
    .replace('await slide.waitFor();', s => s + ${JSON.stringify(` if (no === "print" && pages.length) await page.waitForFunction(${drawn});`)})
  return result
}`

/** Whether the installed Slidev has the default this file can change. bin: path of slidev.mjs */
function hasDefault(bin) {
  const scripts = (dir, name) => { try { return fs.readdirSync(dir).filter(f => name.test(f)).map(f => path.join(dir, f)) } catch { return [] } }
  let dir
  try { dir = path.dirname(path.dirname(fs.realpathSync(bin))) } catch { return false }
  const files = scripts(path.join(dir, 'dist'), /^export-.*\.mjs$/)
  for (; dir !== path.dirname(dir); dir = path.dirname(dir)) files.push(...scripts(path.join(dir, 'node_modules', '@slidev', 'export', 'dist'), /\.mjs$/))
  return files.some(f => DEFAULT.test(fs.readFileSync(f, 'utf8')))
}

/** Whether the deck has a number under "export:" as its time limit. Only the timeout right below "export:" counts (indented or in { }) */
function hasTimeout(text) {
  const front = text.match(/^\uFEFF?---[ \t]*\r?\n([\s\S]*?)\r?\n---/)?.[1] ?? ''
  const entry = front.split(/^(?=[^\s#])/m).find(e => /^(['"]?)export\1\s*:\s/.test(e))
  if (!entry) return false
  const value = entry.slice(entry.indexOf(':') + 1).replace(/(^|\s)#.*$/gm, '')
  const flow = /^\s*\{/.test(value)
  const indent = /^\s*\n( +)/.exec(value)?.[1]
  if (!flow && !indent) return false
  const own = flow ? value.replace('{', '').replace(/\{[^{}]*\}/g, '') : value   // an inner { } belongs to another key
  return new RegExp(`${flow ? '(?:^|,)\\s*' : `^${indent}`}(?:timeout\\s*:\\s|(['"])timeout\\1\\s*:)\\s*\\+?\\d[\\d.e]*\\s*(?:[,}]|$)`, 'm').test(own)
}

/** Arguments to add to `slidev export` when the default cannot be changed */
function fallbackArgs([, bin, ...args], text) {
  return (register && hasDefault(bin)) || args.some(a => /^--timeout(=|$)/.test(a)) || hasTimeout(text) ? [] : ['--timeout', String(LIMIT)]
}

if (process.argv.includes('export')) {
  let text = ''
  try { text = fs.readFileSync(process.argv.find(a => /\.md$/i.test(a)), 'utf8') } catch { /* Slidev reports a missing deck */ }
  process.argv.push(...fallbackArgs(process.argv, text))
  if (register) register('data:text/javascript,' + encodeURIComponent(hooks))
}

module.exports = { LIMIT, fallbackArgs, hasTimeout }
