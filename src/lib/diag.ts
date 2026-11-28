/**
 * Small in-memory log of what went wrong with media on this page (video/audio that would not play, mic errors,
 * the page being hidden mid-lesson), so a failure seen during a live demo can be read back afterwards from the
 * sound check ("Copy details"). Nothing is sent anywhere; it lives only in this tab.
 */

export interface DiagEntry {
  /** wall-clock time, so "it broke at 10:05" can be matched to a line */
  at: number
  what: string
}

const MAX = 60
const entries: DiagEntry[] = []

export function diag(what: string): void {
  entries.push({ at: Date.now(), what })
  if (entries.length > MAX) entries.shift()
}

export function diagEntries(): readonly DiagEntry[] {
  return entries
}

/** "10:05:12 message" lines (local time), oldest first. */
export function diagLines(): string[] {
  return entries.map((e) => `${new Date(e.at).toLocaleTimeString([], { hour12: false })} ${e.what}`)
}

/** Name of a rejected play() / getUserMedia error, for the log. */
export function errName(e: unknown): string {
  return e instanceof DOMException || e instanceof Error ? `${e.name}: ${e.message}` : String(e)
}

let installed = false
/** Page-level events worth knowing about after a demo. Call once at start-up. */
export function installDiag(): void {
  if (installed || typeof window === 'undefined') return
  installed = true
  // a hidden page (window minimised or fully covered by the video-call window) stops animations and throttles timers
  document.addEventListener('visibilitychange', () => diag(`page ${document.visibilityState}`))
  window.addEventListener('error', (e) => diag(`error: ${e.message}`))
  window.addEventListener('unhandledrejection', (e) => diag(`unhandled: ${errName(e.reason)}`))
  navigator.mediaDevices?.addEventListener?.('devicechange', () => diag('audio/video devices changed'))
}
