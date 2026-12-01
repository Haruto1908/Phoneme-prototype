// Make the spoken-feedback clips once, with a natural neural voice, so every device hears the same warm voice
// instead of its own speech synthesis (see src/lib/voice.ts).
//
//   OPENAI_API_KEY=… node scripts/make-voice.mjs            all languages
//   node scripts/make-voice.mjs ja en                        only these (key read from ../Others/.env if not set)
//
// Reads src/lib/voice-lines.json, writes public/audio/voice/<lang>/<key>.mp3 and public/audio/voice/index.json.
// The app uses a language's clips only when every line it needs has one, so a partial run is safe.
// Re-run after changing a line in voice-lines.json. Only the fixed lines' text is sent to OpenAI — no user data.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const lines = JSON.parse(fs.readFileSync(path.join(root, 'src/lib/voice-lines.json'), 'utf8'))
const outDir = path.join(root, 'public/audio/voice')

function apiKey() {
  if (process.env.OPENAI_API_KEY) return process.env.OPENAI_API_KEY
  for (const f of ['.env.local', '../Others/.env']) {
    const p = path.join(root, f)
    if (!fs.existsSync(p)) continue
    const m = fs.readFileSync(p, 'utf8').match(/^\s*OPENAI_API_KEY\s*=\s*"?([^"\s]+)"?/m)
    if (m) return m[1]
  }
  throw new Error('OPENAI_API_KEY not set (environment, .env.local or ../Others/.env)')
}

const MODEL = 'gpt-4o-mini-tts'
const VOICE = 'coral' // warm, friendly female voice; close to the avatar
const STYLE = {
  en: 'A kind, cheerful preschool teacher praising a 5-year-old. Warm and bright, smiling voice, slow and very clear. Natural American English.',
  ja: '5歳の子どもをほめる、やさしくて明るい保育士さん。ゆっくり、はっきり、にこにこした声で。自然な標準語。',
  ko: '5살 아이를 칭찬하는 다정하고 밝은 유치원 선생님. 천천히, 또박또박, 웃는 목소리로. 자연스러운 표준어.',
  'es-MX': 'Una maestra de preescolar cariñosa y alegre felicitando a un niño de 5 años. Voz cálida y sonriente, lenta y muy clara. Español de México natural.',
}

const key = apiKey()
const langs = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(STYLE)
const indexFile = path.join(outDir, 'index.json')
const index = fs.existsSync(indexFile) ? JSON.parse(fs.readFileSync(indexFile, 'utf8')) : { clips: {} }

for (const lang of langs) {
  if (!STYLE[lang]) throw new Error(`unknown language ${lang}`)
  fs.mkdirSync(path.join(outDir, lang), { recursive: true })
  const done = []
  for (const [id, byLang] of Object.entries(lines)) {
    const text = byLang[lang]
    const r = await fetch('https://api.openai.com/v1/audio/speech', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: MODEL, voice: VOICE, input: text, instructions: STYLE[lang], response_format: 'mp3' }),
    })
    if (!r.ok) throw new Error(`${lang}/${id}: HTTP ${r.status} ${await r.text()}`)
    fs.writeFileSync(path.join(outDir, lang, `${id}.mp3`), Buffer.from(await r.arrayBuffer()))
    done.push(id)
    console.log(`${lang}/${id}.mp3  ${text}`)
  }
  index.clips[lang] = done
}
index.made = { model: MODEL, voice: VOICE, at: new Date().toISOString() }
fs.writeFileSync(indexFile, JSON.stringify(index, null, 2) + '\n')
console.log('wrote', path.relative(root, indexFile))
