// Hossam Open with Slidev — one Vite cache per server, preloaded into the Slidev process by launch.js (VS Code, NODE_OPTIONS) or slidev.js (plugins, node -r).
// Slidev keeps Vite's pre-bundled dependencies in a single folder (<@slidev/cli>/node_modules/.vite), so two servers
// running at once overwrite each other's files: "ENOTEMPTY … rename deps_temp" at startup, broken imports later.
// This gives each server its own subfolder, named after its port (OWS_PORT): a port is unique among running servers,
// and the folders are reused, so their number stays small. The @slidev/cli folder is read-only for the user when Slidev was installed
// by an administrator (sudo npm install -g); the slides would stay blank, so a folder in the user's home is used then, and Vite is
// allowed to serve files from it. If Slidev's code no longer has those lines, nothing is changed.
const { register } = require('module')
const fs = require('fs')
const os = require('os')
const path = require('path')

/** The cache folder of this server. Called from Slidev's code. */
globalThis.owsViteCache = cliRoot => {
  const name = `port-${process.env.OWS_PORT}`
  const own = path.join(cliRoot, 'node_modules', '.vite', name)
  try {
    fs.mkdirSync(own, { recursive: true })
    fs.accessSync(own, fs.constants.W_OK)
    return own
  } catch {
    const home = path.join(os.homedir(), '.open-with-slidev', 'vite', name)
    fs.mkdirSync(home, { recursive: true })
    return fs.realpathSync(home)
  }
}

const hooks = String.raw`export async function load(url, context, nextLoad) {
  const result = await nextLoad(url, context)
  if (result.source && url.includes('/@slidev/cli/dist/')) result.source = String(result.source)
    .replace(/cacheDir: isInstalledGlobally\.value \?[^\n]*?: void 0/, 'cacheDir: globalThis.owsViteCache(options.cliRoot)')
    .replace(/allow: uniq\d*\(\[/, '$&globalThis.owsViteCache(options.cliRoot), ')
  return result
}`

if (register && process.env.OWS_PORT) register('data:text/javascript,' + encodeURIComponent(hooks))
