// Hossam Open with Slidev — one Vite cache per server, preloaded into the Slidev process by launch.js (VS Code, NODE_OPTIONS) or slidev.js (plugins, node -r).
// Slidev keeps Vite's pre-bundled dependencies in a single folder (<@slidev/cli>/node_modules/.vite), so two servers
// running at once overwrite each other's files: "ENOTEMPTY … rename deps_temp" at startup, broken imports later.
// This gives each server its own subfolder, named after its port (OWS_PORT): a port is unique among running servers,
// and the folders are reused, so their number stays small. It must stay under the @slidev/cli folder, which Vite is
// allowed to serve files from. If Slidev's code no longer has that line, nothing is changed.
const { register } = require('module')

const hooks = String.raw`export async function load(url, context, nextLoad) {
  const result = await nextLoad(url, context)
  if (result.source && url.includes('/@slidev/cli/dist/')) result.source = String(result.source).replace(/cacheDir: isInstalledGlobally\.value \?[^\n]*/, 'cacheDir: join(options.cliRoot, "node_modules/.vite/port-" + process.env.OWS_PORT)')
  return result
}`

if (register && process.env.OWS_PORT) register('data:text/javascript,' + encodeURIComponent(hooks))
