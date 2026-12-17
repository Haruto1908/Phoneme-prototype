/**
 * Internationalisation. Every account has a primary language (stored on the user, see api/_lib/auth.ts); the UI,
 * tips, pronunciation feedback, spoken cheers, dates and errors all follow it. The words being taught (the
 * English sounds and example words) stay in English in every language.
 *
 * Adding a language: add a file in ./locales typed `Messages` (the build fails until every key is translated),
 * an entry in LANGUAGES, its ARTICULATION hints, its reasons in ./pronounce/reasons.ts, and the code in
 * api/_lib/lang.ts.
 */
import { en, type Messages, type StringKey } from './locales/en'
import { ja } from './locales/ja'
import { ko } from './locales/ko'
import { esMX } from './locales/es-MX'

export type { StringKey } from './locales/en'

/** BCP-47 tags, stored as-is on the account. */
export type Lang = 'en' | 'ja' | 'ko' | 'es-MX'

export interface LanguageInfo {
  code: Lang
  /** in its own language — what a speaker of it looks for in the picker */
  name: string
  /** compact label for the header button */
  short: string
  /** <html lang>, Intl formatting and speech synthesis */
  locale: string
}

export const LANGUAGES: readonly LanguageInfo[] = [
  { code: 'en', name: 'English', short: 'EN', locale: 'en-US' },
  { code: 'ja', name: '日本語', short: '日本語', locale: 'ja-JP' },
  { code: 'ko', name: '한국어', short: '한국어', locale: 'ko-KR' },
  { code: 'es-MX', name: 'Español (México)', short: 'ES', locale: 'es-MX' },
]
export const DEFAULT_LANG: Lang = 'en'

const MESSAGES: Record<Lang, Messages> = { en, ja, ko, 'es-MX': esMX }

export const langInfo = (lang: Lang): LanguageInfo => LANGUAGES.find((l) => l.code === lang) ?? LANGUAGES[0]

/**
 * Any user/URL/stored value → a supported language, or null. Accepts the old 'jp' code, any case, and bare 'es'
 * (Mexican Spanish is the Spanish we teach in).
 */
export function normLang(v: unknown): Lang | null {
  const s = String(v ?? '').trim().toLowerCase()
  if (s === 'en' || s.startsWith('en-')) return 'en'
  if (s === 'ja' || s === 'jp' || s.startsWith('ja-')) return 'ja'
  if (s === 'ko' || s.startsWith('ko-')) return 'ko'
  if (s === 'es' || s.startsWith('es-')) return 'es-MX'
  return null
}

/** t('subtitle', 'en', { host: 'Brooke' }) → "Brooke will say it with you." Falls back to English per key. */
export function t(key: StringKey, lang: Lang, vars?: Record<string, string | number>): string {
  let s: string = MESSAGES[lang]?.[key] ?? en[key]
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.replaceAll(`{${k}}`, String(v))
  return s
}

/** Message for a server error code, falling back to the generic one for codes this build does not know. */
export function errorText(code: string, lang: Lang): string {
  const key = `err.${code}` as StringKey
  return t(key in en ? key : 'err.server', lang)
}

/**
 * Short "how to make it" line per sound, shown under the player. English comes from the manifest (`english`);
 * the other languages are written here and reviewed by native teachers.
 */
const ARTICULATION: Record<Exclude<Lang, 'en'>, Record<string, string>> = {
  ja: {
    th_voiceless: 'したの先を歯で かるく はさんで、まわりから息を出す。声は出さない。',
    th_voiced: 'おなじように はさんで、声を出してブーッ。',
    r: 'くちを ひらいてから やさしく すぼめる。したは うしろに引いて、先はどこにもつけない（「ら」とちがう）。',
    k: 'したの奥を上あごにつけて、はなすと息がこすれて出る。',
    ae: '口を大きくあけて、したは低く前に。',
    t: 'したの先で、上の歯のうしろをトンとたたく。',
    l: 'したの先を 上の歯のうしろに つけたまま、声を出す。声は したの よこから出る（「ら」みたいに はじかない）。',
    d: 't と おなじ ばしょに したの先を つけて、のどを ふるわせながら はなす。「ドッ」。',
    n: 'したの先を 上の歯のうしろに つけたまま、「ンー」と声を出す。声は はなから出る（はなを つまむと 出ないよ）。',
    g: 'k と おなじ ばしょ（したの奥を 上あごの奥）に つけて、のどを ふるわせながら はなす。「グッ」。',
    i: 'にっこり わらって 歯を ちかづけ、したを 高く前に あげて「イー」。',
    s: '歯を あわせて、したの先を 上の歯の うらに ちかづけて（つけない）、ヘビみたいに「スー」。声は出さない。',
    uh: 'くちを すこし あけて らくに、したは ひくく まんなかに。みじかく「ア」（「アップル」の ア より くちは ちいさく）。',
    ih: 'くちびるを すこし よこに ひいて すこし あける。したは まえに、でも「イー」より ひくく らくに。みじかく「イ」。',
    p: 'くちびるを ぎゅっと とじて いきを ためて、パッと ひらく。こえは ださない（「プ」の ウは いわないよ）。',
    eh: 'くちを はんぶん あけて、くちびるを すこし よこに。したは まえで すこし ひくく。みじかく「エ」（「エッグ」の エ）。',
  },
  ko: {
    th_voiceless: '혀끝을 이 사이에 살짝 물고, 혀 둘레로 바람을 불어. 목소리는 안 내.',
    th_voiced: '똑같이 혀를 물고, 목소리를 내서 부르르 떨어 봐.',
    r: '입을 벌렸다가 살짝 오므려. 혀는 뒤로 당기고, 혀끝은 아무 데도 닿지 않아 (한국어 ㄹ과 달라).',
    k: '혀 뒤쪽을 입천장에 붙였다가 떼면, 바람이 긁히듯이 나와.',
    ae: '입을 크게 벌리고, 혀는 낮게 앞으로.',
    t: '혀끝으로 윗니 뒤쪽을 톡 쳐.',
    l: '혀끝을 윗니 뒤쪽에 붙인 채로 목소리를 내. 소리는 혀 양옆으로 나와 (ㄹ처럼 튕기지 않아).',
    d: 't와 같은 곳에 혀끝을 대고, 목을 떨면서 떼. "드".',
    n: '혀끝을 윗니 뒤쪽에 붙인 채로 "은-" 하고 목소리를 내. 소리는 코로 나와 (코를 막으면 안 나와).',
    g: 'k와 같이 혀 뒤쪽을 입천장 뒤쪽에 붙이고, 목을 떨면서 떼. "그".',
    i: '활짝 웃으면서 이를 가깝게 하고, 혀를 높이 앞으로 올려서 "이-".',
    s: '이를 거의 붙이고, 혀끝을 윗니 뒤 잇몸 가까이 (닿지 않게) 대고 뱀처럼 "스-". 목소리는 내지 않아요.',
    uh: '입을 조금만 벌리고 힘을 빼고, 혀는 입 가운데에 낮게 두고 짧게 "어".',
    ih: '입술을 살짝 옆으로 당기고 입을 조금 벌려. 혀는 앞쪽에 두지만 "이-"보다 낮고 편하게. 짧게 "이".',
    p: '입술을 꼭 다물고 바람을 모았다가 "퍽" 하고 열어. 목소리는 안 내 ("프"처럼 "으"를 붙이지 마).',
    eh: '입을 반쯤 벌리고 입술을 살짝 옆으로 당겨. 혀는 앞쪽에 조금 낮게 두고 짧게 "에".',
  },
  'es-MX': {
    th_voiceless: 'Pon la puntita de la lengua entre los dientes y sopla el aire alrededor. Sin voz.',
    th_voiced: 'Igual, con la lengua entre los dientes, pero ahora con voz: siente cómo vibra.',
    r: 'Abre la boca y luego ciérrala suavecito. La lengua va hacia atrás y la punta no toca nada (no es como la "r" del español).',
    k: 'La parte de atrás de la lengua toca el paladar y luego se suelta: el aire sale raspando.',
    ae: 'Abre bien la boca, con la lengua abajo y hacia adelante.',
    t: 'Con la punta de la lengua, toca detrás de los dientes de arriba: ¡tac!',
    l: 'La punta de la lengua se queda detrás de los dientes de arriba y la voz sale por los lados de la lengua.',
    d: 'Como la t, pero con voz: la punta de la lengua detrás de los dientes de arriba, siente la vibración y suelta.',
    n: 'La punta de la lengua se queda detrás de los dientes de arriba y haces "nnn": la voz sale por la nariz.',
    g: 'Como la k, pero con voz: la parte de atrás de la lengua toca el paladar, siente la vibración y suelta.',
    i: 'Sonríe con los dientes casi juntos y la lengua alta y hacia adelante: "iii".',
    s: 'Dientes casi juntos y la punta de la lengua cerca (sin tocar) del borde detrás de los dientes de arriba: sopla como una serpiente, "sss". Sin voz.',
    uh: 'Boca un poco abierta y relajada, la lengua baja en el centro: una "a" corta y suave, como en "duck".',
    ih: 'Labios un poco estirados y la boca un poco abierta; la lengua adelante, pero más baja y relajada que en "iii": una "i" corta, como en "fish".',
    p: 'Junta bien los labios, guarda un poco de aire y ábrelos de golpe: un soplo pequeño. Sin voz.',
    eh: 'Boca medio abierta y labios un poco estirados; la lengua adelante y un poco baja: una "e" corta, como en "egg".',
  },
}

export function articulation(id: string, lang: Lang, english: string): string {
  return lang === 'en' ? english : (ARTICULATION[lang][id] ?? english)
}
