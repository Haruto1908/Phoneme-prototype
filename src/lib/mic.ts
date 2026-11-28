/**
 * Microphone settings shared by the practice recorder and the sound check.
 *
 * "Video call mode" is for demonstrating the app over Zoom / Teams / Meet. Video-call apps already run their own echo
 * cancellation and noise suppression; with the browser's on top, short sounds like /k/, /t/ and /g/ can be cut almost
 * to silence before the scorer hears them. Call mode turns the browser's processing off (auto gain stays on, so a
 * quiet mic is still lifted). Saved on this device; `?call=1` turns it on for one visit, `?call=0` off.
 */

const KEY = 'soundchart.callMode'

export function callMode(): boolean {
  const q = new URLSearchParams(window.location.search).get('call')
  if (q === '1' || q === 'on') return true
  if (q === '0' || q === 'off') return false
  try {
    return localStorage.getItem(KEY) === '1'
  } catch {
    return false
  }
}

export function setCallMode(on: boolean): void {
  try {
    localStorage.setItem(KEY, on ? '1' : '0')
  } catch {
    /* private mode */
  }
}

export function micConstraints(): MediaTrackConstraints {
  const call = callMode()
  return { echoCancellation: !call, noiseSuppression: !call, autoGainControl: true }
}

export type MicError = 'micDenied' | 'micBusy' | 'micNone' | 'micUnsupported'

/** Turn a getUserMedia failure into the message the child / presenter needs. */
export function micErrorKey(e: unknown): MicError {
  const name = e instanceof DOMException || e instanceof Error ? e.name : ''
  switch (name) {
    case 'NotAllowedError':
    case 'SecurityError':
    case 'PermissionDeniedError':
      return 'micDenied'
    // the device exists but cannot be opened: another app (often the video call) holds it, or the OS blocks it
    case 'NotReadableError':
    case 'TrackStartError':
    case 'AbortError':
      return 'micBusy'
    case 'NotFoundError':
    case 'DevicesNotFoundError':
    case 'OverconstrainedError':
      return 'micNone'
    default:
      return 'micUnsupported'
  }
}

/** Bluetooth headsets drop to low-quality "hands-free" audio while a mic is open, which spoils playback and scores. */
export function isBluetoothMic(label: string): boolean {
  return /bluetooth|airpods|hands-?free|headset|buds|\bbt\b|beats|jabra|bose/i.test(label)
}
