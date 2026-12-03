/**
 * Turns the compact activity feed (/api/manager/activity) and the student rows into what the dashboard charts
 * draw. Pure functions: grouping happens here, in the browser, by the teacher's local day.
 */
import type { Role } from './auth'
import type { ActAttempt, ActEvent, ActivityReply, StudentRow } from './manager'

export const MODE_KEYS = ['avatar', 'human', 'both'] as const
export type ModeKey = (typeof MODE_KEYS)[number]

const DAY = 86_400_000

/** Local midnight of a timestamp. */
function dayStart(t: number): number {
  const d = new Date(t)
  d.setHours(0, 0, 0, 0)
  return d.getTime()
}

export interface Buckets {
  /** start of each bucket (local midnight) */
  starts: number[]
  /** 'day', or 'week' when the period is long */
  unit: 'day' | 'week'
  /** index of the bucket a timestamp falls in, or -1 */
  of: (t: number) => number
}

/** One bucket per local day over the period (per week past ~16 weeks, so columns stay readable). */
export function buckets(act: ActivityReply, now = Date.now()): Buckets {
  const first = Math.min(...act.attempts.map((a) => a.t), ...act.events.map((e) => e.t), now)
  const from = dayStart(act.days ? now - (act.days - 1) * DAY : first)
  const to = dayStart(now)
  const span = Math.round((to - from) / DAY) + 1
  const unit = span > 112 ? 'week' : 'day'
  const size = unit === 'week' ? 7 : 1
  const starts: number[] = []
  // walk calendar days rather than adding 24 h, so a daylight-saving change cannot shift a bucket
  const d = new Date(from)
  while (d.getTime() <= to) {
    starts.push(d.getTime())
    d.setDate(d.getDate() + size)
  }
  const of = (t: number) => {
    if (t < starts[0]) return -1
    let lo = 0
    let hi = starts.length - 1
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1
      if (starts[mid] <= t) lo = mid
      else hi = mid - 1
    }
    return lo
  }
  return { starts, unit, of }
}

export interface Overview {
  b: Buckets
  attemptsPer: number[]
  avgScorePer: Array<number | null>
  starsPer: [number[], number[], number[]]
  activePer: number[]
  modesPer: Record<ModeKey, number[]>
  stars: [number, number, number]
  modes: Record<ModeKey, number>
  starts: number
  switches: number
  reasons: Array<{ key: string; count: number }>
  sounds: Array<{ id: string; attempts: number; avgScore: number; avgStars: number; students: number }>
  perStudent: Array<{ email: string; attempts: number; avgStars: number | null; avgScore: number | null; modes: number }>
  activeStudents: number
  avgScore: number | null
  avgStars: number | null
  trackedShare: number | null
}

const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null)

/**
 * Everything the period charts need, in one pass over attempts and events. `only` limits it to one account;
 * `include` limits it to a group (students or teachers, which the dashboard evaluates separately).
 */
export function overview(act: ActivityReply, only?: string, include?: (email: string) => boolean): Overview {
  const keep = only === undefined ? null : act.emails.indexOf(only)
  const out = new Set(include ? act.emails.flatMap((e, i) => (include(e) ? [] : [i])) : [])
  const b = buckets(act)
  // only what falls inside the drawn days, so every total on the page matches its chart
  const atts: ActAttempt[] = act.attempts.filter((a) => (keep === null ? !out.has(a.u) : a.u === keep) && b.of(a.t) >= 0)
  const evs: ActEvent[] = act.events.filter((e) => (keep === null ? !out.has(e.u) : e.u === keep) && b.of(e.t) >= 0)
  const n = b.starts.length
  const zero = () => new Array<number>(n).fill(0)

  const attemptsPer = zero()
  const scoreSum = zero()
  const starsPer: [number[], number[], number[]] = [zero(), zero(), zero()]
  const active: Array<Set<number>> = Array.from({ length: n }, () => new Set())
  const modesPer: Record<ModeKey, number[]> = { avatar: zero(), human: zero(), both: zero() }
  const stars: [number, number, number] = [0, 0, 0]
  const modes: Record<ModeKey, number> = { avatar: 0, human: 0, both: 0 }
  const reasons = new Map<string, number>()
  const sounds = new Map<string, { attempts: number; score: number; stars: number; students: Set<number> }>()
  const students = new Map<number, { attempts: number; stars: number; score: number; modes: number }>()
  const stu = (u: number) => {
    let s = students.get(u)
    if (!s) students.set(u, (s = { attempts: 0, stars: 0, score: 0, modes: 0 }))
    return s
  }
  let tracked = 0
  let starts = 0
  let switches = 0

  for (const a of atts) {
    const i = b.of(a.t)
    if (i >= 0) {
      attemptsPer[i]++
      scoreSum[i] += a.sc
      starsPer[a.st - 1][i]++
      active[i].add(a.u)
    }
    stars[a.st - 1]++
    if (a.p) tracked++
    if (a.r) reasons.set(a.r, (reasons.get(a.r) ?? 0) + 1)
    let s = sounds.get(a.s)
    if (!s) sounds.set(a.s, (s = { attempts: 0, score: 0, stars: 0, students: new Set() }))
    s.attempts++
    s.score += a.sc
    s.stars += a.st
    s.students.add(a.u)
    const p = stu(a.u)
    p.attempts++
    p.stars += a.st
    p.score += a.sc
  }
  for (const e of evs) {
    const i = b.of(e.t)
    if (i >= 0 && e.m in modesPer) {
      modesPer[e.m][i]++
      active[i].add(e.u)
    }
    if (e.m in modes) modes[e.m]++
    if (e.k) switches++
    else starts++
    stu(e.u).modes++
  }

  return {
    b,
    attemptsPer,
    avgScorePer: attemptsPer.map((c, i) => (c ? Math.round(scoreSum[i] / c) : null)),
    starsPer,
    activePer: active.map((s) => s.size),
    modesPer,
    stars,
    modes,
    starts,
    switches,
    reasons: [...reasons].map(([key, count]) => ({ key, count })).sort((x, y) => y.count - x.count),
    sounds: [...sounds].map(([id, s]) => ({
      id,
      attempts: s.attempts,
      avgScore: Math.round(s.score / s.attempts),
      avgStars: s.stars / s.attempts,
      students: s.students.size,
    })),
    perStudent: [...students]
      .map(([u, s]) => ({
        email: act.emails[u],
        attempts: s.attempts,
        avgStars: s.attempts ? s.stars / s.attempts : null,
        avgScore: s.attempts ? Math.round(s.score / s.attempts) : null,
        modes: s.modes,
      }))
      .sort((x, y) => y.attempts - x.attempts || y.modes - x.modes),
    activeStudents: students.size,
    avgScore: atts.length ? Math.round(mean(atts.map((a) => a.sc)) as number) : null,
    avgStars: mean(atts.map((a) => a.st)),
    trackedShare: atts.length ? tracked / atts.length : null,
  }
}

export interface SoundProgressSummary {
  id: string
  /** students with a baseline for this sound */
  students: number
  improved: number
  avgBaseline: number
  avgLatest: number
  avgBest: number
  avgImprovement: number
}

/**
 * Membership test for one group. An account the roster no longer lists (deleted since) counts as a student,
 * since teachers are a short fixed list.
 */
export function inGroup(rows: StudentRow[], group: Role): (email: string) => boolean {
  const teachers = new Set(rows.filter((r) => r.role === 'manager').map((r) => r.email))
  return (email) => teachers.has(email) === (group === 'manager')
}

/** All-time progress against the hidden baseline, per sound, over every student who has one. */
export function progressBySound(rows: StudentRow[]): SoundProgressSummary[] {
  const acc = new Map<string, { n: number; up: number; base: number; last: number; best: number }>()
  for (const r of rows) {
    for (const [id, s] of Object.entries(r.sounds)) {
      if (s.baseline === null) continue
      let a = acc.get(id)
      if (!a) acc.set(id, (a = { n: 0, up: 0, base: 0, last: 0, best: 0 }))
      a.n++
      if (s.last > s.baseline) a.up++
      a.base += s.baseline
      a.last += s.last
      a.best += s.best
    }
  }
  return [...acc].map(([id, a]) => ({
    id,
    students: a.n,
    improved: a.up,
    avgBaseline: Math.round(a.base / a.n),
    avgLatest: Math.round(a.last / a.n),
    avgBest: Math.round(a.best / a.n),
    avgImprovement: Math.round((a.last - a.base) / a.n),
  }))
}

/** Students per primary language (null = never set). */
export function languages(rows: StudentRow[]): Array<{ lang: string | null; count: number }> {
  const m = new Map<string | null, number>()
  for (const r of rows) m.set(r.lang, (m.get(r.lang) ?? 0) + 1)
  return [...m].map(([lang, count]) => ({ lang, count })).sort((a, b) => b.count - a.count)
}

/** One student's attempts at one sound, oldest first (for the score-over-time line). */
export function soundHistory(act: ActivityReply, email: string, soundId: string): ActAttempt[] {
  const u = act.emails.indexOf(email)
  return u < 0 ? [] : act.attempts.filter((a) => a.u === u && a.s === soundId)
}
