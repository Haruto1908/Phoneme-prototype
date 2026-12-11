/**
 * The Word Builder's phonetic dictionary: which real word a row of sounds makes ("k" "æ" "t" → "cat").
 * The data is public/words.json, made by scripts/make-words.mjs.
 */
import { asset } from './media'

let words: Record<string, string> = {}
/** words-also.json: words the reverse Word Builder needs that words.json has no room for (sun, beside son). */
let also: Record<string, string[]> = {}
let loading: Promise<void> | null = null

/** Fetch the dictionary early: the lookup happens inside the Play tap and can't wait. */
export function preloadWords(): void {
  loading ??= fetch(asset('words.json'))
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
    .then((d: Record<string, string>) => {
      words = d
      byWord = null
    })
    // the reverse lookup's extras; without them it still knows every word in words.json
    .then(() => fetch(asset('words-also.json')))
    .then((r) => (r.ok ? r.json() : {}))
    .then((d: Record<string, string[]>) => {
      also = d
      byWord = null
    })
    .catch(() => {
      loading = null // try again next time; until then the sounds simply play without the word
    })
}

/** Different ways to write the same sound: one spelling each, as in words.json. */
const FOLD: Record<string, string> = { ː: '', ɡ: 'g', r: 'ɹ', ə: 'ʌ', ɚ: 'ɝ', ʍ: 'w' }

/** The word these sounds (IPA) make, or null. Joined, so a card such as "ks" or "ɑɹ" counts as its two sounds. */
export function findWord(ipa: string[]): string | null {
  const key = ipa.join('').replace(/[ːɡrəɚʍ]/g, (ch) => FOLD[ch])
  return Object.hasOwn(words, key) ? words[key] : null
}

/** The reverse lookup, built on first use: word → every way to say it (words.json keys). */
let byWord: Map<string, string[]> | null = null

/** Sounds written with more than one IPA character (words.json spells them this way). */
const MULTI = ['aɪ', 'aʊ', 'eɪ', 'oʊ', 'ɔɪ', 'tʃ', 'dʒ']

/** Split IPA into its sounds: "tʃɝtʃ" → ["tʃ", "ɝ", "tʃ"]. */
export function splitIpa(key: string): string[] {
  const out: string[] = []
  for (let i = 0; i < key.length; ) {
    const s = MULTI.find((m) => key.startsWith(m, i)) ?? key[i]
    out.push(s)
    i += s.length
  }
  return out
}

/** One sound of a typed word: its IPA, and the card that teaches it (null while the chart has no card for it). */
export interface WordSound {
  ipa: string
  id: string | null
}

/**
 * The reverse Word Builder: the sounds that make a typed word ("cat" → k æ t), matched to the chart's cards.
 * When the word can be said more than one way, the way the chart can already build wins. Null for an unknown word.
 */
export function findSounds(word: string, cards: Array<{ id: string; ipa: string }>): WordSound[] | null {
  if (!byWord) {
    const m = new Map<string, string[]>()
    for (const [key, w] of Object.entries(words)) {
      const k = w.toLowerCase()
      const list = m.get(k)
      if (list) list.push(key)
      else m.set(k, [key])
    }
    for (const [w, keys] of Object.entries(also)) m.set(w, [...(m.get(w) ?? []), ...keys])
    byWord = m
  }
  const keys = byWord.get(word.trim().toLowerCase().replace(/[’`]/g, "'"))
  if (!keys) return null
  // each card as sounds in the dictionary's own spelling; a two-sound card (such as "ks") is tried first
  const fold = (s: string) => s.replace(/[ːɡrəɚʍ]/g, (ch) => FOLD[ch])
  const known = cards.map((c) => ({ id: c.id, sounds: splitIpa(fold(c.ipa)) })).sort((a, b) => b.sounds.length - a.sounds.length)
  const match = (key: string): WordSound[] => {
    const sounds = splitIpa(key)
    const out: WordSound[] = []
    for (let i = 0; i < sounds.length; ) {
      const card = known.find((c) => c.sounds.length && c.sounds.every((x, n) => sounds[i + n] === x))
      out.push(card ? { ipa: card.sounds.join(''), id: card.id } : { ipa: sounds[i], id: null })
      i += card ? card.sounds.length : 1
    }
    return out
  }
  const missing = (r: WordSound[]) => r.filter((s) => !s.id).length
  return keys.map(match).reduce((best, r) => (missing(r) < missing(best) ? r : best))
}
