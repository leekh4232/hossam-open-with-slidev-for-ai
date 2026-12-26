// Build with Slidev — single-file HTML builder.
// The VS Code extension (extension.js, cli.js) and the plugins (export.js) run `node build-html.js <base64url JSON>` with cwd = project root.
// It loads the @slidev/cli package the caller resolved for this project (info.slidevPath: the project's node_modules/@slidev/cli, else the global install), builds the deck with hash routing, no code splitting and every asset inlined, then moves the JS and CSS into index.html
// and copies that one file to info.out. The result opens by double-click (file://), no server needed.
// Exits 0 on success, 1 on failure. Prints "SKIPPED <file>" lines for build outputs that could not be inlined (public/ files the deck does not load by a /path).
const path = require('path')
const fs = require('fs')
const os = require('os')
const { pathToFileURL } = require('url')

const info = JSON.parse(Buffer.from(process.argv[2] || '', 'base64url').toString('utf8'))
// macOS opens a Korean folder by either Unicode form, but Vite compares the entry with the name on disk: an NFC path to an
// NFD folder fails with 'RolldownError: The "fileName" ...'. Only the folder is resolved, so a symlinked .md keeps its own folder.
if (process.platform === 'darwin') info.entry = path.join(fs.realpathSync.native(path.dirname(info.entry)), path.basename(info.entry))
// Before Slidev is imported: without this, components are not found when the path has brackets ("[01] course").
require('./glob-fix.js')
// Same for a "#" in the path ("C# course")
const { useAlias } = require('./hash-fix.js')
const swapArg = useAlias(info.entry, info.theme)
for (const key of ['entry', 'theme', 'slidevPath']) if (info[key]) info[key] = swapArg(info[key])
// Themes that load grammar files from Slidev's dependencies (hossam's setup/shiki.ts) cannot resolve them from this
// script's folder (the extension and the plugins ship without node_modules), so tell them where the @slidev/cli package is.
if (info.slidevPath) process.env.SLIDEV_CLI_PATH = info.slidevPath

/** Vite plugin: one JS chunk and one CSS file, inlined into index.html. */
const singleFile = {
  name: 'open-with-slidev:single-file',
  enforce: 'post',
  // Slidev splits chunks with manualChunks; turn splitting off so dynamic imports land in the one chunk.
  outputOptions(o) {
    delete o.manualChunks
    if (this.meta.rolldownVersion) { delete o.advancedChunks; o.codeSplitting = false } else o.inlineDynamicImports = true
    return o
  },
  // Slidev adds <link rel="preload" as="image"> for slide images; Vite would then emit those images as files
  // (and reuse that for the JS import), so drop the tags before Vite processes the HTML.
  transformIndexHtml: {
    order: 'pre',
    handler: html => html.replace(/<link\b[^>]*>\s*/g, tag => /rel="preload"/.test(tag) && /as="image"/.test(tag) ? '' : tag),
  },
  // @shikijs/vitepress-twoslash patches floating-vue's VMenu, whose shape changed in floating-vue 5.4, so every Slidev 53 page
  // logs "Failed to patch FloatingVue". The patch only hides popups while dragging; drop the log so the built page stays quiet.
  transform(code, id) {
    if (!id.includes('vitepress-twoslash')) return null
    const out = code.replace(/console\.error\(\s*["'`]Failed to patch FloatingVue["'`]\s*,\s*\w+\s*\);?/g, '')
    return out === code ? null : { code: out, map: null }
  },
  // order 'post': run after Vite has filled in its preload placeholders (__VITE_PRELOAD__) in the chunk code.
  generateBundle: {
    order: 'post',
    handler(_, bundle) {
      const html = bundle['index.html']
      if (!html) return
      const used = []
      let src = html.source.toString()
      src = src.replace(/<link[^>]*rel="modulepreload"[^>]*>\s*/g, '')
      src = src.replace(/<script([^>]*?)\ssrc="(?:\.\/|\/)?([^"]+)"([^>]*)><\/script>/g, (m, a, file, b) => {
        const chunk = bundle[file]
        if (!chunk || chunk.type !== 'chunk') return m
        used.push(file)
        const attrs = (a + b).replace(/\s*crossorigin(="[^"]*")?/g, '')
        return `<script${attrs}>${chunk.code.replace(/<\/script/gi, '<\\/script')}</script>`
      })
      src = src.replace(/<link[^>]*rel="stylesheet"[^>]*href="(?:\.\/|\/)?([^"]+)"[^>]*>/g, (m, file) => {
        const asset = bundle[file]
        if (!asset || asset.type !== 'asset') return m
        used.push(file)
        return `<style>${asset.source.toString().replace(/<\/style/gi, '<\\/style')}</style>`
      })
      html.source = src
      for (const f of used) delete bundle[f]
    },
  },
}

/** Vite plugin: Slidev loads each root's styles, setup files and global layers through import.meta.glob proxy files, written
 *  with the path relative to the deck. A theme outside the deck folder under a bracket folder ("../[01] themes/x") puts the
 *  brackets into those globs, the build reads them as a character class, and the theme's styles and layers are left out.
 *  Escape the brackets in the proxy's glob strings. (The dev server and `slidev export` match them literally already.) */
const escapeGlobs = {
  name: 'open-with-slidev:escape-globs',
  enforce: 'pre',
  transform(code, id) {
    if (!id.includes('/.slidev/virtual/import-glob.')) return null
    const out = code.replace(/"(?:[^"\\]|\\.)*"/g, s => s.replace(/[[\]]/g, '\\\\$&'))
    return out === code ? null : { code: out, map: null }
  },
}

const MIME = {
  avif: 'image/avif', gif: 'image/gif', ico: 'image/x-icon', jpeg: 'image/jpeg', jpg: 'image/jpeg', png: 'image/png', svg: 'image/svg+xml', webp: 'image/webp',
  mp3: 'audio/mpeg', mp4: 'video/mp4', webm: 'video/webm', otf: 'font/otf', ttf: 'font/ttf', woff: 'font/woff', woff2: 'font/woff2',
}
const isFile = f => Boolean(fs.statSync(f, { throwIfNoEntry: false })?.isFile())

/** Vite plugin: inline the public/ files the deck loads by a /path ("/art/a.svg"). Vite leaves such a path as a URL, so the file stays
 *  outside the HTML, and a theme with its own image loader reads it as a path from the disk root ("ENOENT … open '/art/a.svg'"). */
function publicFiles({ userRoot, data }) {
  const dir = path.join(userRoot, 'public')
  const inlined = new Set()   // paths relative to public/

  const inPublic = name => { const file = path.join(dir, name); return file.startsWith(dir + path.sep) && isFile(file) ? file : null }

  /** The file in public/ for a /path. null: not ours to handle. Throws when the file is missing or outside public/. */
  function find(url) {
    const raw = url.replace(/[?#].*$/, '')
    let name = raw
    try { name = decodeURIComponent(name) } catch { /* a bare % in the name */ }
    // "//host", "/@fs/…" and "/theme/…" (the public folder of a theme) are other kinds of address
    if (!/^\/(?![/@]|theme\/)/.test(name) || !MIME[path.extname(name).slice(1).toLowerCase()]) return null
    const file = inPublic(name)
    if (file) {
      inlined.add(path.relative(dir, file).normalize('NFC'))
      return file
    }
    // Vite also passes full disk paths and paths from the deck folder through here: leave those as they are
    if (!name.split('/').includes('..') && (isFile(raw) || isFile(path.join(userRoot, name)))) return null
    throw new Error(`파일을 찾지 못했습니다: ${url} (덱 옆 public 폴더에 있어야 합니다)`)
  }
  function dataUri(url) {
    const file = find(url)
    return file && `data:${MIME[path.extname(file).slice(1).toLowerCase()]};base64,${fs.readFileSync(file, 'base64')}${url.match(/#.*$/)?.[0] ?? ''}`
  }
  /** Replace the /paths in frontmatter values, in place: layouts read them at run time, so Vite never sees them. */
  function inlineValues(node) {
    for (const [key, value] of Object.entries(node || {})) {
      if (typeof value === 'string') node[key] = dataUri(value) || value
      else if (value && typeof value === 'object') inlineValues(value)
    }
  }
  inlineValues(data.headmatter.defaults)
  for (const slide of data.slides) inlineValues(slide.frontmatter)

  return {
    inlined,
    name: 'open-with-slidev:public-files',
    enforce: 'pre',
    // Images in Markdown and Vue templates are imports. With the real path, they are inlined the same way as "./a.svg".
    resolveId: {
      order: 'pre',
      handler(id) {
        const file = find(id)
        return file && file.split(path.sep).join('/') + id.replace(/^[^?#]*/, '')
      },
    },
    // Vite has turned url(/a.svg) into url(../a.svg), relative to assets/, and the favicon into "./a.svg".
    generateBundle: {
      order: 'post',
      handler(_, bundle) {
        const inline = (source, pattern) => source.toString().replace(pattern, (m, before, dots, url, after) => {
          if (dots && !inPublic(decodeURI(url.replace(/[?#].*$/, '')))) return m   // a file Vite made, not one from public/
          const uri = dataUri(url)
          return uri ? before + uri + after : m
        })
        for (const [name, item] of Object.entries(bundle)) {
          if (name.endsWith('.css')) item.source = inline(item.source, /(url\(\s*["']?)(\.\.)?(\/[^"')]+)(["']?\s*\))/g)
          else if (name === 'index.html') item.source = inline(item.source, /(<link\b[^>]*\shref=")(\.)?(\/[^"]+)(")/g)
        }
      },
    },
  }
}

;(async () => {
  // build() is not exported from @slidev/cli, so load its chunk file straight from the package's dist folder.
  if (!info.slidevPath) throw new Error('slidevPath missing: the caller must pass the @slidev/cli package folder')
  const dist = path.join(info.slidevPath, 'dist')
  const buildFile = fs.readdirSync(dist).find(f => /^build-.*\.mjs$/.test(f))
  if (!buildFile) throw new Error(`build chunk not found in ${dist}. Reinstall Slidev and try again`)
  const { resolveOptions } = await import(pathToFileURL(path.join(dist, 'index.mjs')).href)
  const { build } = await import(pathToFileURL(path.join(dist, buildFile)).href)

  const options = await resolveOptions({ entry: info.entry, theme: info.theme || undefined, routerMode: 'hash', base: './' }, 'build')
  options.data.config.routerMode = 'hash'   // file:// has no server to answer /2, /3 …
  options.data.config.download = false      // PDF export would need Playwright and a separate file
  const publicPlugin = publicFiles(options)

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'slidev-html-'))
  try {
    await build(options, {
      base: './',
      logLevel: 'warn',
      plugins: [publicPlugin, escapeGlobs, singleFile],
      build: { outDir: tmp, emptyOutDir: true, assetsInlineLimit: () => true, cssCodeSplit: false },
    }, {})
    fs.copyFileSync(path.join(tmp, 'index.html'), info.out)
    const walk = d => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)])
    for (const f of walk(tmp).map(f => path.relative(tmp, f))) if (!/^(index\.html|404\.html|_redirects)$/.test(f) && !publicPlugin.inlined.has(f.normalize('NFC'))) console.log(`SKIPPED ${f}`)
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true })
  }
  console.log(`DONE ${info.out} (${Math.round(fs.statSync(info.out).size / 1024)} KB)`)
})().then(() => process.exit(0),e => { console.error(e && e.stack || e); process.exit(1) })   // exit: Vite can leave handles open
