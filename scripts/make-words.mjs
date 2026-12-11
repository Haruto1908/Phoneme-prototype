// Make the Word Builder's phonetic dictionary: public/words.json, { "kæt": "cat", … }, and for the reverse
// Word Builder public/words-also.json, { "sun": ["sʌn"], … }: the words that lost their sounds to another word
// (sun / son) and the other ways to say a word (read: ɹid / ɹɛd).
//
//   npm i --no-save cmu-pronouncing-dictionary wordlist-english cuss
//   node scripts/make-words.mjs
//
// Pronunciations: CMU Pronouncing Dictionary. Which words: the common tiers of SCOWL (no names, no rare words),
// minus anything rude. Notices: public/words-license.txt. The keys use the same IPA as `ipa` in public/manifest.json,
// after the folding in src/lib/dictionary.ts, so new sounds work without running this again.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { dictionary } from 'cmu-pronouncing-dictionary'
import { cuss } from 'cuss'
import lists from 'wordlist-english'

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const MAX_SOUNDS = 8 // MAX_BLOCKS in WordBuilder.tsx

const IPA = {
  AA: 'ɑ', AE: 'æ', AH: 'ʌ', AO: 'ɔ', AW: 'aʊ', AY: 'aɪ', B: 'b', CH: 'tʃ', D: 'd', DH: 'ð', EH: 'ɛ', ER: 'ɝ', EY: 'eɪ',
  F: 'f', G: 'g', HH: 'h', IH: 'ɪ', IY: 'i', JH: 'dʒ', K: 'k', L: 'l', M: 'm', N: 'n', NG: 'ŋ', OW: 'oʊ', OY: 'ɔɪ', P: 'p',
  R: 'ɹ', S: 's', SH: 'ʃ', T: 't', TH: 'θ', UH: 'ʊ', UW: 'u', V: 'v', W: 'w', Y: 'j', Z: 'z', ZH: 'ʒ',
}
const split = (s) => s.trim().split(/\s+/)
/** On the rude list, but fine (and useful) for children. */
const ALLOW = new Set(split('trap crack cracker gross peck pixie swallow tinkle spade spades gable'))
/** Not words a child should be shown, though the lists have them: non-words, then (Dec 7) sexual, rude, drug,
 *  alcohol and violent words the rude-word list does not catch; Dec 11, more that the /ʌ/ sound unlocked. */
const DROP = new Set(split(`cant dont wont isnt didnt wasnt arent im ive em ho re mi uh sic cumming buss lite
  dick dicks cock cocks prick pricks harlot harem stripper strippers erotic panties thong lingerie nipple nipples naked
  nude virgin lust aroused erect hump humped humping screwed screwing sucks sex sexy sexual bra bras breast breasts
  tampon urine urinate penthouse escort hustler bastard damn hell crap piss bloody
  drug drugs opium ecstasy stoned cigarette cigarettes vodka whiskey gin booze cocktail beer beers drunk
  kill killed kills killer killers killing murder murders murderer assassin assassinate sniper hostage hijack
  hijacker hijacking corpse stab stabbed rape bomb bombs bombing bombers
  drugged druggist druggists cuss cussed tequila gun guns gunned gunfire gunman thug thugs cult cults occult sultry lusty
  cretin sucked`))
const CONTRACTIONS = split("can't don't won't isn't didn't wasn't aren't i'm i've it's that's he's she's we're let's")
/** Words that sound the same: show the one a young child knows. */
const PREFER = new Set(
  split(`add ant bear bee blue board break by can't cent dear deer eight eye fairy feet flower for four hair hear here high hole
    horse in key knight know made mail meat new night no nose not nut one our pair pie plane please rain read red right ring road
    rose sail sea see sheep shoe some son sun stair steak sweet tail tea their there to toad toe two wait way we week where which
    whale would wrap write you`),
)

const rank = new Map()
for (const w of CONTRACTIONS) rank.set(w, 10)
for (const tier of [10, 20, 35, 40])
  for (const w of [...lists[`english/${tier}`], ...lists[`english/american/${tier}`]]) {
    if (rank.has(w) || DROP.has(w) || (w.length === 1 && w !== 'a' && w !== 'i')) continue
    if (cuss[w] >= 1 && !ALLOW.has(w)) continue
    rank.set(w, tier)
  }

const best = new Map()
const all = [] // every [word, key] kept, for words-also.json
for (const [entry, arpabet] of Object.entries(dictionary)) {
  const word = entry.replace(/\(\d+\)$/, '') // "and(1)" is a second way to say "and"
  if (!rank.has(word)) continue
  const sounds = arpabet.split(' ').map((p) => IPA[p.replace(/\d/, '')])
  if (sounds.length < 2 || sounds.length > MAX_SOUNDS) continue
  const key = sounds.join('')
  all.push([word.replace(/^i(?=$|')/, 'I'), key])
  // a word's main pronunciation beats another word's second one; then the child's word; then the more common word
  const score = (word === entry ? 0 : 1000) + (PREFER.has(word) ? 0 : 100) + rank.get(word)
  const old = best.get(key)
  if (!old || score < old.score) best.set(key, { word: word.replace(/^i(?=$|')/, 'I'), score })
}

const out = Object.fromEntries([...best].sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, v]) => [k, v.word]))
fs.writeFileSync(path.join(root, 'public/words.json'), JSON.stringify(out) + '\n')
console.log(`public/words.json: ${best.size} words`)

const also = {}
for (const [word, key] of all) {
  if (best.get(key).word === word) continue // already in words.json
  const list = (also[word.toLowerCase()] ??= [])
  if (!list.includes(key)) list.push(key)
}
const sorted = Object.fromEntries(Object.keys(also).sort().map((w) => [w, also[w]]))
fs.writeFileSync(path.join(root, 'public/words-also.json'), JSON.stringify(sorted) + '\n')
console.log(`public/words-also.json: ${Object.keys(sorted).length} words`)
