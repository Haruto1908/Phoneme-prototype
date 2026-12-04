/**
 * The Word Builder's phonetic dictionary: which real word a row of sounds makes ("k" "æ" "t" → "cat").
 * The data is public/words.json, made by scripts/make-words.mjs.
 */
import { asset } from './media'

let words: Record<string, string> = {}
let loading: Promise<void> | null = null

/** Fetch the dictionary early: the lookup happens inside the Play tap and can't wait. */
export function preloadWords(): void {
  loading ??= fetch(asset('words.json'))
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
    .then((d: Record<string, string>) => {
      words = d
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
