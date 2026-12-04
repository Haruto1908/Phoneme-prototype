/**
 * The app's spoken feedback ("Great job! You're getting closer…").
 *
 * 1. Recorded clips first: public/audio/voice/<lang>/<key>.mp3, listed in public/audio/voice/index.json, made once
 *    with a natural neural voice by scripts/make-voice.mjs from lib/voice-lines.json. Same warm voice on every device.
 * 2. Otherwise the device's speech synthesis, choosing its best voice. Taking simply the first voice for the language
 *    (what the app used to do) can land on a robotic or novelty voice — on a Mac in Chrome the first en-US voice is
 *    "Albert" — which is why the feedback "sounded terrible". Natural/neural (Edge), Google (Chrome) and
 *    Premium/Enhanced/Siri (Apple) voices are preferred; Apple's novelty and "Eloquence" voices are never used.
 */
import { langInfo, type Lang } from './i18n'
import { asset } from './media'
import { voiceText, type VoiceKey } from './pronounce/reasons'

type ClipIndex = Partial<Record<Lang, string[]>>

let index: Promise<ClipIndex> | null = null
function clipIndex(): Promise<ClipIndex> {
  if (!index) {
    index = fetch(asset('audio/voice/index.json'))
      .then((r) => (r.ok ? r.json() : {}))
      .then((d: { clips?: ClipIndex }) => d.clips ?? {})
      .catch(() => ({}))
  }
  return index
}
/** Fetch the clip list early so the first feedback is not delayed. */
export function preloadVoice(): void {
  void clipIndex()
}

let playing: HTMLAudioElement | null = null
let token = 0

export function stopSpeaking(): void {
  token++
  if (playing) {
    playing.pause()
    playing.onended = null
    playing = null
  }
  if (typeof window !== 'undefined') window.speechSynthesis?.cancel()
}

/** Say these lines one after another in `lang`. Recorded clips when every line has one, else speech synthesis. */
export async function speak(keys: VoiceKey[], lang: Lang, volume: number): Promise<void> {
  stopSpeaking()
  const mine = token
  const text = keys.map((k) => voiceText(k, lang)).join(' ')
  const clips = (await clipIndex())[lang] ?? []
  if (mine !== token) return
  if (keys.every((k) => clips.includes(k))) {
    playClips(keys.map((k) => asset(`audio/voice/${lang}/${k}.mp3`)), volume, mine, () => synth(text, lang, volume, mine))
  } else synth(text, lang, volume, mine)
}

/** Say one English word (the Word Builder's whole word; the words taught are English in every language). */
export function speakWord(word: string, volume: number): void {
  stopSpeaking()
  synth(word, 'en', volume, token)
}

/** iOS only speaks after a tap has started speech once: call this inside the tap when speakWord comes later. */
export function unlockSpeech(): void {
  const s = typeof window !== 'undefined' ? window.speechSynthesis : undefined
  if (!s) return
  const u = new SpeechSynthesisUtterance(' ')
  u.volume = 0
  s.speak(u)
}

function playClips(urls: string[], volume: number, mine: number, fallback: () => void) {
  const next = (i: number) => {
    if (mine !== token || i >= urls.length) return
    const a = new Audio(urls[i])
    a.volume = volume
    playing = a
    a.onended = () => next(i + 1)
    // a clip that will not play (missing file, autoplay refused) → the synthesized voice says the whole thing
    a.play().catch(() => {
      if (mine === token && i === 0) fallback()
    })
  }
  next(0)
}

function synth(text: string, lang: Lang, volume: number, mine: number) {
  const s = typeof window !== 'undefined' ? window.speechSynthesis : undefined
  if (!s) return
  const run = () => {
    if (mine !== token) return
    const voices = s.getVoices()
    const voice = pickVoice(voices, lang)
    // a device with voices but none for this language stays silent rather than read Japanese in an English accent
    if (voices.length && !voice) return
    const u = new SpeechSynthesisUtterance(text)
    u.lang = langInfo(lang).locale
    u.rate = 0.92 // a little slower for young children
    u.pitch = 1.05
    u.volume = volume
    if (voice) u.voice = voice
    s.cancel()
    s.speak(u)
  }
  // Chrome fills the voice list asynchronously: wait for it (briefly) instead of falling back to the default voice
  if (s.getVoices().length) run()
  else {
    let done = false
    const go = () => {
      if (done) return
      done = true
      s.removeEventListener?.('voiceschanged', go)
      run()
    }
    s.addEventListener?.('voiceschanged', go)
    setTimeout(go, 600)
  }
}

/** Apple's joke voices and the robotic "Eloquence" set: never for children's feedback. */
const NOVELTY =
  /\b(albert|bad news|bahh|bells|boing|bubbles|cellos|good news|jester|organ|superstar|trinoids|whisper|wobble|zarvox|fred|junior|ralph|kathy|princess|eddy|flo|grandma|grandpa|reed|rocko|sandy|shelley)\b/i

/** The best voice the device has for `lang`, or undefined if it has none for that language. */
export function pickVoice(voices: SpeechSynthesisVoice[], lang: Lang): SpeechSynthesisVoice | undefined {
  const locale = langInfo(lang).locale.toLowerCase()
  const base = locale.split('-')[0]
  const norm = (v: SpeechSynthesisVoice) => v.lang.replace('_', '-').toLowerCase()
  const score = (v: SpeechSynthesisVoice) => {
    const n = v.name
    let p = norm(v) === locale ? 7 : 0 // the right accent first (Mexican Spanish over Spain Spanish)
    if (/natural|neural/i.test(n)) p += 8 // Edge's online neural voices
    else if (/premium|enhanced|siri/i.test(n)) p += 7 // Apple's downloaded high-quality voices
    else if (/google/i.test(n)) p += 6 // Chrome's network voices
    else if (/online/i.test(n)) p += 5
    if (NOVELTY.test(n)) p -= 50
    return p
  }
  const mine = voices.filter((v) => norm(v).startsWith(base))
  if (!mine.length) return undefined
  return mine.reduce((best, v) => (score(v) > score(best) ? v : best))
}
