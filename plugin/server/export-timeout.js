// Hossam Open with Slidev — export time limit, preloaded into every `slidev export` (`node -r export-timeout.js …`).
// `--timeout` covers only opening the page. Slidev then waits for the slides with Playwright's own limit of 30 seconds, so a slow
// computer still fails with "locator.waitFor: Timeout 30000ms exceeded". This applies the same --timeout to those waits.
// The code is in @slidev/export, or in @slidev/cli/dist/export-*.mjs in older versions. If Slidev's code no longer has that line, nothing is changed.
const { register } = require('module')

const hooks = String.raw`export async function load(url, context, nextLoad) {
  const result = await nextLoad(url, context)
  if (result.source && /\/@slidev\/(cli\/dist\/export-|export\/dist\/)/.test(url)) result.source = String(result.source).replace(/^(\s*)(?=await page\.goto\()/gm, '$1if (typeof timeout === "number") page.setDefaultTimeout(timeout);\n$1')
  return result
}`

if (register) register('data:text/javascript,' + encodeURIComponent(hooks))
