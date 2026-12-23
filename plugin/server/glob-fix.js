// Hossam Open with Slidev — bracket-path fix, preloaded into the Slidev process (`node -r glob-fix.js …` or require).
// Slidev finds the components of the project and its theme with a glob built from the folder path, and the plugin that
// runs it (unplugin-vue-components) escapes only parentheses. A folder such as "[01] course" is then read as a character
// class, no component is found, and <Callout> and the like stay unrendered in the preview, the HTML and the PDF.
// This widens that escape to square brackets while the plugin's file is being loaded. If the plugin's code no longer has
// that line, nothing is changed.
// The callers preload this only when the deck or theme path has a bracket, so other projects load Slidev exactly as before.
// module.register, not module.registerHooks: the sync hooks break Slidev's CommonJS dependencies on Node 23.7.
const { register } = require('module')

const hooks = String.raw`export async function load(url, context, nextLoad) {
  const result = await nextLoad(url, context)
  if (result.source && url.includes('/unplugin-vue-components/dist/')) result.source = String(result.source).replace('/[()]/g', '/[()[\\]]/g')
  return result
}`

if (register) register('data:text/javascript,' + encodeURIComponent(hooks))
