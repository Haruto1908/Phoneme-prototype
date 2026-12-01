import { useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { t, type Lang } from '../lib/i18n'
import { asset } from '../lib/media'
import { callMode, isBluetoothMic, micConstraints, micErrorKey, setCallMode, type MicError } from '../lib/mic'
import { diag, diagLines, errName } from '../lib/diag'
import { pickVoice, speak, stopSpeaking } from '../lib/voice'
import { CheckIcon, CloseIcon, MicIcon, PlayIcon, SpeakerIcon } from './icons'

/** Played by the speaker test: a clear, sustained vowel. */
const TEST_SOUND = 'audio/ae.mp3'
const MIC_TEST_MS = 3000
/** Below this peak (dBFS) the scorer would answer "we could hardly hear you". */
const QUIET_DB = -30

type SpeakerState = 'idle' | 'playing' | 'ask' | 'ok' | 'no' | 'failed'
type MicState = 'idle' | 'listening' | 'playback' | 'ok' | 'quiet' | MicError

interface MicInfo {
  label: string
  settings: MediaTrackSettings | null
  peakDb: number | null
}

/**
 * Sound check (account menu): plays a test sound, records three seconds and plays them back, shows whether
 * spoken feedback has a voice in this language, and holds the "Video call mode" switch. The details block lists
 * the browser, the mic and its processing, and any media problems logged in this tab, ready to copy for support.
 */
export function SoundCheck({ lang, onClose }: { lang: Lang; onClose: () => void }) {
  const [speaker, setSpeaker] = useState<SpeakerState>('idle')
  const [mic, setMic] = useState<MicState>('idle')
  const [level, setLevel] = useState(0)
  const [info, setInfo] = useState<MicInfo | null>(null)
  const [call, setCall] = useState(callMode)
  const [copied, setCopied] = useState(false)
  // name of the voice the spoken feedback will use, false = none for this language, null = not known yet
  const [voice, setVoice] = useState<string | false | null>(() => (window.speechSynthesis ? null : false))
  const audio = useRef<HTMLAudioElement | null>(null)
  const cleanup = useRef<(() => void) | null>(null)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
      cleanup.current?.()
      audio.current?.pause()
      stopSpeaking()
    }
  }, [onClose])

  // spoken feedback needs a voice for this language (voices load asynchronously in Chrome)
  useEffect(() => {
    const synth = window.speechSynthesis
    if (!synth) return
    const check = () => {
      const vs = synth.getVoices()
      if (vs.length) setVoice(pickVoice(vs, lang)?.name ?? false)
    }
    check()
    synth.addEventListener?.('voiceschanged', check)
    return () => synth.removeEventListener?.('voiceschanged', check)
  }, [lang])

  function playTest() {
    audio.current?.pause()
    const a = new Audio(asset(TEST_SOUND))
    audio.current = a
    setSpeaker('playing')
    a.onended = () => setSpeaker('ask')
    a.play().catch((e: unknown) => {
      diag(`sound check: test sound did not play: ${errName(e)}`)
      setSpeaker('failed')
    })
  }

  async function testMic() {
    cleanup.current?.()
    audio.current?.pause()
    setInfo(null)
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setMic('micUnsupported')
      return
    }
    let stream: MediaStream
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: micConstraints() })
    } catch (e) {
      diag(`sound check: mic failed: ${errName(e)}`)
      setMic(micErrorKey(e))
      return
    }
    const track = stream.getAudioTracks()[0]
    const label = track?.label ?? ''
    const settings = track?.getSettings?.() ?? null
    setInfo({ label, settings, peakDb: null })
    setMic('listening')

    // live level and peak while recording
    let peak = 0
    let raf = 0
    const ctx = new AudioContext()
    const an = ctx.createAnalyser()
    an.fftSize = 1024
    ctx.createMediaStreamSource(stream).connect(an)
    const buf = new Float32Array(an.fftSize)
    const tick = () => {
      an.getFloatTimeDomainData(buf)
      let s = 0
      for (const v of buf) {
        s += v * v
        peak = Math.max(peak, Math.abs(v))
      }
      setLevel(Math.min(1, Math.sqrt(s / buf.length) * 5))
      raf = requestAnimationFrame(tick)
    }
    tick()

    const chunks: Blob[] = []
    const rec = new MediaRecorder(stream)
    rec.ondataavailable = (e) => {
      if (e.data.size) chunks.push(e.data)
    }
    const timer = window.setTimeout(() => rec.state !== 'inactive' && rec.stop(), MIC_TEST_MS)
    const release = () => {
      clearTimeout(timer)
      cancelAnimationFrame(raf)
      ctx.close().catch(() => {})
      stream.getTracks().forEach((tr) => tr.stop())
      setLevel(0)
    }
    cleanup.current = () => {
      rec.onstop = null
      if (rec.state !== 'inactive') rec.stop()
      release()
    }
    rec.onstop = () => {
      release()
      cleanup.current = null
      const peakDb = peak > 0 ? Math.round(20 * Math.log10(peak)) : -100
      setInfo({ label, settings, peakDb })
      const blob = new Blob(chunks, { type: rec.mimeType || 'audio/webm' })
      const url = URL.createObjectURL(blob)
      const a = new Audio(url)
      audio.current = a
      const verdict: MicState = peakDb < QUIET_DB ? 'quiet' : 'ok'
      setMic('playback')
      a.onended = () => {
        URL.revokeObjectURL(url)
        setMic(verdict)
      }
      a.play().catch((e: unknown) => {
        diag(`sound check: playback failed: ${errName(e)}`)
        setMic(verdict)
      })
    }
    rec.start()
  }

  function toggleCall() {
    const next = !call
    setCallMode(next)
    setCall(next)
    diag(`video call mode ${next ? 'on' : 'off'}`)
  }

  function details(): string {
    const s = info?.settings
    const lines = [
      `browser: ${navigator.userAgent}`,
      `language: ${lang}; video call mode: ${call ? 'on' : 'off'}; page: ${document.visibilityState}`,
      `speaker test: ${speaker}; mic test: ${mic}`,
      `mic: ${info?.label || '(not tested)'}${info?.peakDb != null ? `; peak ${info.peakDb} dBFS` : ''}`,
      s ? `mic processing: echo ${s.echoCancellation}, noise ${s.noiseSuppression}, auto gain ${s.autoGainControl}, ${s.sampleRate ?? '?'} Hz, ${s.channelCount ?? '?'} ch` : '',
      `spoken feedback voice: ${voice === null ? 'unknown' : voice || 'none for this language'}`,
      'recent problems:',
      ...(diagLines().length ? diagLines() : ['(none)']),
    ]
    return lines.filter(Boolean).join('\n')
  }

  function copy() {
    navigator.clipboard?.writeText(details()).then(
      () => {
        setCopied(true)
        window.setTimeout(() => setCopied(false), 1500)
      },
      () => {},
    )
  }

  const micMsg: Partial<Record<MicState, string>> = {
    listening: t('scListening', lang),
    playback: t('scPlayback', lang),
    ok: t('scMicOk', lang),
    quiet: t('scMicQuiet', lang),
    micDenied: t('micDenied', lang),
    micBusy: t('micBusy', lang),
    micNone: t('micNone', lang),
    micUnsupported: t('micUnsupported', lang),
  }
  const micGood = mic === 'ok'
  const micBad = mic !== 'ok' && mic !== 'idle' && mic !== 'listening' && mic !== 'playback'

  return createPortal(
    <div role="dialog" aria-modal="true" aria-label={t('soundCheck', lang)} className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6">
      <div className="absolute inset-0 bg-scrim backdrop-blur-[3px]" onClick={onClose} aria-hidden="true" />
      <div className="animate-pop relative max-h-full w-full max-w-lg overflow-y-auto rounded-[28px] bg-panel-strong p-5 text-left shadow-float ring-1 ring-line">
        <div className="flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <h2 className="text-xl font-black tracking-tight text-ink">{t('soundCheck', lang)}</h2>
            <p className="mt-1 text-sm font-medium text-muted">{t('soundCheckHint', lang)}</p>
          </div>
          <button
            type="button"
            aria-label={t('close', lang)}
            onClick={onClose}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-sunk text-ink ring-1 ring-line transition-transform active:translate-y-[2px]"
          >
            <CloseIcon className="h-5 w-5" />
          </button>
        </div>

        {/* 1 · speaker */}
        <Step icon={<SpeakerIcon level={2} className="h-6 w-6" />} title={t('scSpeaker', lang)} good={speaker === 'ok'} bad={speaker === 'no' || speaker === 'failed'}>
          <div className="flex flex-wrap items-center gap-2">
            <ActionButton onClick={playTest} disabled={speaker === 'playing'}>
              <PlayIcon className="h-5 w-5" />
              {t('scPlayTest', lang)}
            </ActionButton>
            {speaker === 'ask' && (
              <>
                <span className="text-sm font-bold text-ink">{t('scHeard', lang)}</span>
                <SmallChoice onClick={() => setSpeaker('ok')}>{t('yes', lang)}</SmallChoice>
                <SmallChoice onClick={() => setSpeaker('no')}>{t('no', lang)}</SmallChoice>
              </>
            )}
          </div>
          {speaker === 'ok' && <Note tone="good">{t('scSpeakerOk', lang)}</Note>}
          {(speaker === 'no' || speaker === 'failed') && <Note tone="bad">{t('scSpeakerNo', lang)}</Note>}
          <div className="mt-2 flex items-center gap-2">
            <p className={`flex-1 text-xs font-semibold ${voice === false ? 'text-coral-ink' : 'text-muted'}`}>
              {t('scVoice', lang)}: {voice === null ? '…' : voice ? `${t('scVoiceOk', lang)} (${voice})` : t('scVoiceNone', lang)}
            </p>
            {/* hear the feedback voice exactly as a child will */}
            <SmallChoice onClick={() => void speak(['cheer2', 'kidCloser'], lang, 1)}>
              <span className="flex items-center gap-1.5">
                <PlayIcon className="h-4 w-4" />
                {t('play', lang)}
              </span>
            </SmallChoice>
          </div>
        </Step>

        {/* 2 · microphone */}
        <Step icon={<MicIcon className="h-6 w-6" />} title={t('scMic', lang)} good={micGood} bad={micBad}>
          <div className="flex items-center gap-3">
            <ActionButton onClick={testMic} disabled={mic === 'listening' || mic === 'playback'}>
              <MicIcon className="h-5 w-5" />
              {t('scTestMic', lang)}
            </ActionButton>
            <div className="h-3 flex-1 overflow-hidden rounded-full bg-sunk ring-1 ring-line" role="meter" aria-label={t('scMic', lang)} aria-valuemin={0} aria-valuemax={1} aria-valuenow={level}>
              <div className="h-full rounded-full bg-mint-ink transition-[width] duration-75" style={{ width: `${Math.round(level * 100)}%` }} />
            </div>
          </div>
          {micMsg[mic] && <Note tone={micGood ? 'good' : micBad ? 'bad' : 'info'}>{micMsg[mic]}</Note>}
          {info?.label && (
            <p className="mt-2 truncate text-xs font-semibold text-muted" title={info.label}>
              {info.label}
            </p>
          )}
          {info?.label && isBluetoothMic(info.label) && <Note tone="bad">{t('scBluetooth', lang)}</Note>}
        </Step>

        {/* 3 · video call mode */}
        <div className="mt-4 rounded-2xl bg-sunk p-4 ring-1 ring-line">
          <button type="button" role="switch" aria-checked={call} onClick={toggleCall} className="flex w-full items-center gap-3 text-left">
            <span className="flex-1 text-base font-extrabold text-ink">{t('callMode', lang)}</span>
            <span className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${call ? 'bg-mint-ink' : 'bg-ink/20'}`} aria-hidden="true">
              <span className={`absolute top-1 h-5 w-5 rounded-full bg-white shadow transition-[left] duration-200 ${call ? 'left-6' : 'left-1'}`} />
            </span>
          </button>
          <p className="mt-1.5 text-xs font-medium text-muted">{t('callModeHint', lang)}</p>
        </div>

        {/* details for support */}
        <details className="mt-4 rounded-2xl p-1">
          <summary className="cursor-pointer text-sm font-bold text-muted">{t('scDetails', lang)}</summary>
          <pre className="mt-2 max-h-48 overflow-auto whitespace-pre-wrap rounded-xl bg-sunk p-3 text-[11px] leading-snug text-ink ring-1 ring-line">{details()}</pre>
          <button type="button" onClick={copy} className="mt-2 flex h-10 items-center gap-2 rounded-full bg-panel-strong px-4 text-sm font-extrabold text-ink shadow-raise ring-1 ring-line active:translate-y-[2px]">
            {copied ? <CheckIcon className="h-4 w-4" /> : null}
            {copied ? t('scCopied', lang) : t('scCopy', lang)}
          </button>
        </details>
      </div>
    </div>,
    document.body,
  )
}

function Step({ icon, title, good, bad, children }: { icon: ReactNode; title: string; good: boolean; bad: boolean; children: ReactNode }) {
  return (
    <section className="mt-4 rounded-2xl bg-sunk p-4 ring-1 ring-line">
      <h3 className="mb-3 flex items-center gap-2 text-base font-extrabold text-ink">
        <span className="text-muted">{icon}</span>
        {title}
        {good && <CheckIcon className="ml-auto h-5 w-5 text-mint-ink" />}
        {bad && <span className="ml-auto text-lg font-black text-coral-ink" aria-hidden="true">!</span>}
      </h3>
      {children}
    </section>
  )
}

function ActionButton({ onClick, disabled, children }: { onClick: () => void; disabled?: boolean; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="flex h-11 shrink-0 items-center gap-2 rounded-full bg-ink px-4 text-sm font-extrabold text-canvas shadow-raise transition-transform hover:-translate-y-px active:translate-y-[2px] active:shadow-none disabled:opacity-50"
    >
      {children}
    </button>
  )
}

function SmallChoice({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" onClick={onClick} className="h-9 rounded-full bg-panel-strong px-4 text-sm font-extrabold text-ink shadow-raise ring-1 ring-line active:translate-y-[2px]">
      {children}
    </button>
  )
}

function Note({ tone, children }: { tone: 'good' | 'bad' | 'info'; children: ReactNode }) {
  const cls = tone === 'good' ? 'text-mint-ink' : tone === 'bad' ? 'text-coral-ink' : 'text-ink/80'
  return <p className={`mt-2 text-sm font-semibold leading-snug ${cls}`}>{children}</p>
}
