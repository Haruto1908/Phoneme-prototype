/**
 * Matching for the banned word list, in plain JavaScript so the app (src/lib/banned.ts) and the dictionary script
 * (scripts/make-words.mjs) share one rule. Types: banned-match.d.ts.
 */

/** Parse banned-words.txt: words separated by spaces or new lines, lines starting with # are comments. */
export function parseBanned(text) {
  const words = new Set()
  for (const line of text.split(/\r?\n/)) {
    if (line.trim().startsWith('#')) continue
    for (const w of line.trim().toLowerCase().split(/\s+/)) if (w) words.add(w)
  }
  return words
}

/**
 * The word and the stems it may be a simple form of: guns → gun, gunned → gun, killing → kill, killers → kill.
 * Careful not to reach a banned word from an ordinary one: "brass" is not a plural (ss), "hood" does not double a
 * consonant, "assessed" does not undouble its ss, and -y only comes off a longer stem ("dopey" → dope, not "bray" → bra).
 */
function forms(word) {
  const out = [word]
  for (const end of ['s', 'es', 'ed', 'd', 'ing', 'er', 'ers', 'y']) {
    if (!word.endsWith(end)) continue
    const stem = word.slice(0, -end.length)
    if (stem.length < (end === 'y' ? 4 : 2)) continue
    if (end === 's' && stem.endsWith('s')) continue
    out.push(stem)
    // a doubled final consonant: gunned → gunn → gun
    if (['ed', 'ing', 'er', 'ers'].includes(end) && stem.length > 2 && stem.at(-1) === stem.at(-2) && !/[aeious]/.test(stem.at(-1)))
      out.push(stem.slice(0, -1))
  }
  return out
}

/** True when any word in the input (any case, curly apostrophes) is in `banned` or a simple form of one. */
export function matchesBanned(banned, input) {
  const words = input.toLowerCase().replace(/[’`]/g, "'").split(/[^a-z']+/).map((w) => w.replace(/^'+|'+$/g, ''))
  return words.some((word) => word && forms(word).some((w) => banned.has(w)))
}
