// Hossam Open with Slidev — "#" and quote fix, preloaded into the Slidev process like glob-fix.js; build-html.js calls useAlias() itself.
// Vite reads everything after "#" or "?" in a path as the part of a URL that is not a file name, so nothing under a folder such as
// "C# course" is found, and the slides stay blank. A quote in the name of the deck breaks the code Vite writes the same way.
// - Name of the deck: only a label in the module id of each slide, so those characters are replaced there. The folder is kept,
//   because relative images are looked up from it.
// - Folder: Slidev is given the same folder under a path without those characters. That path is made of links in
//   ~/.open-with-slidev/paths; the folders above are made of links too, so "../themes/x" in the deck still works.
// If Slidev's code no longer has those lines, or the links cannot be made, nothing is changed.
const crypto = require('crypto')
const fs = require('fs')
const os = require('os')
const path = require('path')
const { register, syncBuiltinESMExports } = require('module')
const { pathToFileURL } = require('url')
const { isMainThread } = require('worker_threads')

const BAD = /[#?]/
const PROJECT = /^(package\.json|pnpm-workspace\.yaml)$/   // Slidev allows files from the folder that has one of these, or else from the folder above the deck
const same = name => name.normalize('NFC').toLowerCase()
const clean = name => name.replace(/#/g, '＃').replace(/\?/g, '？')

/** Module id of a slide without the characters Vite cannot read. Called from Slidev's code. */
globalThis.owsSlideId = file => file.replace(/[^/\\]*$/, name => clean(name).replace(/['"]/g, '_'))

/** Links dir under a path without "#" and "?". Returns [real folder, same folder under the new path] from dir up to the folder Slidev allows files from, deepest first;
 *  none when dir has no such name. */
function linkFolders(dir, home = os.homedir()) {
  const { root } = path.parse(dir)
  const names = dir.slice(root.length).split(path.sep)
  const last = names.findLastIndex(name => BAD.test(name))
  if (last < 0) return []
  const link = (target, at) => { try { fs.symlinkSync(target, at, 'junction') } catch (e) { if (e.code !== 'EEXIST') throw e } }
  let decks   // text of the decks in dir
  const linkFile = (target, at) => {
    try { fs.symlinkSync(target, at, 'file') } catch (e) {
      if (e.code === 'EEXIST' && fs.lstatSync(at).isSymbolicLink()) return
      // Windows links files only for administrators: copy the ones Slidev needs, again each time because a copy does not follow edits
      decks ??= fs.readdirSync(dir).filter(name => /\.md$/i.test(name)).map(name => fs.readFileSync(path.join(dir, name), 'utf8')).join('\n')
      if (PROJECT.test(path.basename(target)) || decks.includes(path.basename(target))) fs.copyFileSync(target, at)
    }
  }
  const pairs = []
  let real = root, alias = path.join(home, '.open-with-slidev', 'paths', crypto.createHash('sha1').update(names.slice(0, last + 1).join('\0')).digest('hex').slice(0, 10))
  fs.mkdirSync(alias, { recursive: true })
  alias = fs.realpathSync.native(alias)
  names.slice(0, last + 1).forEach((name, i) => {
    let siblings = []
    try { siblings = fs.readdirSync(real, { withFileTypes: true }) } catch { /* a folder this user may not list */ }
    // The disk can spell the folder differently: "c:\users" typed for "C:\Users", or a Korean name stored letter by letter (NFD). A link to it would lead out of the new path
    const self = siblings.some(s => s.name === name) ? name : siblings.find(s => same(s.name) === same(name))?.name
    for (const s of siblings) if (s.name !== self && s.name !== clean(name)) try { (s.isFile() ? linkFile : link)(path.join(real, s.name), path.join(alias, s.name)) } catch { /* a file this user may not read */ }
    if (i && !pairs.length && (i === names.length - 1 || siblings.some(s => PROJECT.test(s.name)))) pairs.push([real, alias])
    real = path.join(real, name)
    alias = path.join(alias, clean(name))
    if (i === last) link(real, alias)
    else fs.mkdirSync(alias, { recursive: true })
    if (pairs.length || BAD.test(name)) pairs.unshift([real, alias])
  })
  return pairs
}

/** Makes this process see the folder of the deck, and of the theme when it is a full path, under a path without "#" and "?".
 *  Returns the function that changes an argument of Slidev to that path. */
function useAlias(deck, theme) {
  const pairs = [path.dirname(path.resolve(deck)), path.isAbsolute(theme || '') ? path.resolve(theme) : ''].flatMap(dir => {
    // Real paths can be spelled differently: "C:" for the "c:" VS Code gives, or a folder that is a link itself
    try { return linkFolders(dir).flatMap(([real, alias]) => [[real, alias], [fs.realpathSync.native(real), alias]]) } catch { return [] }   // no links on this disk: Vite prints its own warning about the folder name
  }).sort(([a], [b]) => b.length - a.length)
  const inside = (p, dir) => p === dir || p.startsWith(dir + path.sep)
  const swap = p => {
    if (typeof p !== 'string' || pairs.some(([, alias]) => inside(p, alias))) return p   // the links can be in the project themselves
    const [real, alias] = pairs.find(([real]) => inside(p, real)) || []
    return real ? alias + p.slice(real.length) : p
  }
  const cwd = process.cwd()
  const swapArg = arg => {
    const real = path.resolve(cwd, arg), alias = swap(real)
    return alias === real ? arg : alias.replaceAll(path.sep, '/')   // Slidev takes "C:\\theme" for the name of a theme
  }
  if (!pairs.length) return swapArg

  // Whatever asks for the real path of a file must get the new path too
  const { realpathSync, realpath } = fs, { native } = realpathSync, { realpath: promised } = fs.promises
  const withCallback = fn => (...args) => { const done = args.pop(); fn(...args, (e, p) => done(e, swap(p))) }
  fs.realpathSync = Object.assign((...args) => swap(realpathSync(...args)), { native: (...args) => swap(native(...args)) })
  fs.realpath = Object.assign(withCallback(realpath), { native: withCallback(realpath.native) })
  fs.promises.realpath = async (...args) => swap(await promised(...args))
  syncBuiltinESMExports()
  process.cwd = () => swap(cwd)
  // Vite resolves files in native code, which would follow the links; and Slidev itself can be installed in that folder
  register('data:text/javascript,' + encodeURIComponent(String.raw`
const pairs = ${JSON.stringify(pairs.map(pair => pair.map(p => pathToFileURL(p).href)))}
export async function resolve(specifier, context, nextResolve) {
  const result = await nextResolve(specifier, context)
  if (pairs.some(([, alias]) => result.url.startsWith(alias + '/'))) return result
  const [real, alias] = pairs.find(([real]) => result.url.startsWith(real + '/')) || []
  return real ? { ...result, url: alias + result.url.slice(real.length) } : result
}
export async function load(url, context, nextLoad) {
  const result = await nextLoad(url, context)
  if (result.source && url.includes('/vite/dist/node/')) result.source = String(result.source).replace(/preserveSymlinks: false/g, 'preserveSymlinks: true')
  return result
}`))
  return swapArg
}

const hooks = String.raw`export async function load(url, context, nextLoad) {
  const result = await nextLoad(url, context)
  if (result.source && url.includes('/@slidev/cli/dist/')) result.source = String(result.source).replace(/([\w$.]+\[\w+\]\.source\.filepath)(?=\}__slidev_)/g, 'globalThis.owsSlideId($1)')
  return result
}`

if (register && isMainThread) {
  register('data:text/javascript,' + encodeURIComponent(hooks))
  // Only in Slidev itself: npx and npm, which can start it, must pass the real folder on
  const { argv } = process
  const deck = /\bslidev(\.mjs)?$/.test(argv[1] || '') ? argv.findIndex((a, i) => i > 1 && /\.md$/i.test(a)) : -1
  if (deck > 0) {
    const swapArg = useAlias(argv[deck], argv[argv.indexOf('--theme') + 1])
    process.argv = argv.map((a, i) => i === deck || (i > 1 && path.isAbsolute(a)) ? swapArg(a) : a)
  }
}

module.exports = { linkFolders, useAlias }
