// Hossam Open with Slidev — percent-name fix, preloaded into the Slidev process like glob-fix.js.
// Vite writes module URLs with "%" as it is, and the browser escapes everything else, so the deck "50% off.md" is requested as
// "/50%%20off.md__slidev_1.md". Vite cannot decode that ("Malformed URI sequence"), and the page stays blank.
// This escapes the stray "%" in each request before Vite reads it. File paths are not touched, so relative images keep working.
// Always preloaded: a "%" can also be in a path written in the deck (theme:, src:). A URL without a stray "%" is not changed.
const { Server } = require('http')
const path = require('path')

const decode = unit => { try { return decodeURIComponent(unit) } catch { return null } }
/** One escaped character (1-4 bytes of UTF-8), or a "%" that starts none. */
const UNIT = /%[0-7][0-9a-f]|%[cd][0-9a-f]%[89ab][0-9a-f]|%e[0-9a-f](?:%[89ab][0-9a-f]){2}|%f[0-7](?:%[89ab][0-9a-f]){3}|%/gi
/** Escaped characters go through valid(); the "%" of anything else becomes stray. */
const eachPercent = (s, valid, stray) => s.replace(UNIT, unit => decode(unit) === null ? unit.replaceAll('%', stray) : valid(unit))
const looseDecode = s => eachPercent(s, decode, '%')

/** deck: file name of the deck. A name such as "My%20deck.md" is also a valid escape, so it has to be compared with the real name. */
function fixUrl(url, deck = '') {
  const [, dir, name, rest] = url.match(/^([^?#]*\/)([^/?#]*)(.*)$/s) || []
  if (!dir || !(dir + name).includes('%')) return url
  const suffix = name.match(/__slidev_\d+\.\w+$/)?.[0]
  const real = suffix && [deck, deck.normalize('NFC'), deck.normalize('NFD')].find(d => looseDecode(d) === looseDecode(name.slice(0, -suffix.length)))
  const fix = s => eachPercent(s, unit => unit, '%25')
  return fix(dir) + (real ? encodeURI(real) + suffix : fix(name)) + rest
}

const deck = path.basename(process.argv.find(a => /\.md$/i.test(a)) || '')
const emit = Server.prototype.emit
Server.prototype.emit = function (event, req, ...rest) {
  if (event === 'request') req.url = fixUrl(req.url, deck)
  return emit.call(this, event, req, ...rest)
}

module.exports = { fixUrl }
