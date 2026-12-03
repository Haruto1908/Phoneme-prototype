/**
 * The teacher dashboard's detail modals: one per headline figure (attempts, mode changes, students, progress)
 * and one per student. Each loads the activity feed for the chosen period and draws it with ./charts.
 */
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { langInfo, normLang, t, type Lang, type StringKey } from '../lib/i18n'
import { ACTIVITY_RANGES, managerApi, type ActivityRange, type ActivityReply, type StudentRow } from '../lib/manager'
import { inGroup, languages, MODE_KEYS, overview, progressBySound, soundHistory, type ModeKey, type Overview } from '../lib/insights'
import { reasonText, type ReasonKey } from '../lib/pronounce/reasons'
import type { Role } from '../lib/auth'
import { gt, GROUPS } from '../lib/groups'
import type { Sound } from '../types'
import { BarList, ChartCard, ColumnChart, DotRange, Donut, Kpi, Legend, LineChart, type Series } from './charts'
import { CloseIcon } from './icons'

export type InsightKind = 'attempts' | 'modes' | 'students' | 'progress'

const MODE_COLOR: Record<ModeKey, string> = { avatar: 'var(--series-1)', human: 'var(--series-2)', both: 'var(--series-3)' }
const STAR_COLOR = ['var(--seq-1)', 'var(--seq-2)', 'var(--seq-3)'] as const
const STAR_KEY = ['stars1', 'stars2', 'stars3'] as const
const TITLE: Record<InsightKind, StringKey> = { attempts: 'insAttempts', modes: 'insModes', students: 'insStudents', progress: 'insProgress' }

/** Students | Teachers, with how many of each. */
export function GroupSwitch({ group, onGroup, counts, lang }: { group: Role; onGroup: (g: Role) => void; counts?: Record<Role, number>; lang: Lang }) {
  return (
    <div className="flex rounded-full bg-sunk p-1" role="radiogroup" aria-label={t('groupLabel', lang)}>
      {GROUPS.map((g) => (
        <button
          key={g}
          type="button"
          role="radio"
          aria-checked={group === g}
          onClick={() => onGroup(g)}
          className={`flex h-8 items-center gap-1.5 rounded-full px-3.5 text-xs font-extrabold transition-colors ${group === g ? 'bg-panel-strong text-ink shadow-raise' : 'text-muted hover:text-ink'}`}
        >
          {gt('students', lang, g)}
          {counts && <span className={`rounded-full px-1.5 tabular-nums ${group === g ? 'bg-sunk' : 'bg-panel-strong/60'}`}>{counts[g]}</span>}
        </button>
      ))}
    </div>
  )
}

interface Common {
  /** the group being evaluated */
  group: Role
  lang: Lang
  sounds: Sound[]
  host: string
  rows: StudentRow[]
  baselineAttempts: number
}

/** Activity for a period, refetched when the period changes. */
function useActivity(range: ActivityRange) {
  const [data, setData] = useState<ActivityReply | null>(null)
  const [failed, setFailed] = useState<ActivityRange | null>(null)
  useEffect(() => {
    let off = false
    managerApi
      .activity(range)
      .then((d) => !off && setData(d))
      .catch(() => !off && setFailed(range))
    return () => {
      off = true
    }
  }, [range])
  return { data: data && data.days === range ? data : null, error: failed === range }
}

function Shell({
  title,
  sub,
  lang,
  onClose,
  range,
  onRange,
  group,
  onGroup,
  children,
}: {
  title: string
  sub?: string
  lang: Lang
  onClose: () => void
  range?: ActivityRange
  onRange?: (r: ActivityRange) => void
  group?: Role
  onGroup?: (g: Role) => void
  children: ReactNode
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', onKey)
      document.body.style.overflow = prev
    }
  }, [onClose])
  return (
    <div role="dialog" aria-modal="true" aria-label={title} className="fixed inset-0 z-40 flex items-center justify-center p-2 sm:p-6">
      <div className="absolute inset-0 bg-scrim backdrop-blur-[3px]" onClick={onClose} aria-hidden="true" />
      <div className="animate-pop relative flex max-h-full w-full max-w-6xl flex-col overflow-hidden rounded-[28px] bg-canvas shadow-float ring-1 ring-line">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line bg-panel-strong px-4 py-3 sm:px-5">
          <div className="min-w-0">
            <h2 className="truncate text-lg font-black tracking-tight text-ink sm:text-xl">{title}</h2>
            {sub && <p className="truncate text-xs font-semibold text-muted">{sub}</p>}
          </div>
          <div className="flex flex-wrap items-center justify-end gap-2">
            {group && onGroup && <GroupSwitch group={group} onGroup={onGroup} lang={lang} />}
            {range !== undefined && onRange && (
              <div className="flex rounded-full bg-sunk p-1" role="radiogroup" aria-label={t('timeCol', lang)}>
                {ACTIVITY_RANGES.map((r) => (
                  <button
                    key={r}
                    type="button"
                    role="radio"
                    aria-checked={range === r}
                    onClick={() => onRange(r)}
                    className={`h-8 rounded-full px-3 text-xs font-extrabold transition-colors ${range === r ? 'bg-panel-strong text-ink shadow-raise' : 'text-muted hover:text-ink'}`}
                  >
                    {r ? t('rangeDays', lang, { n: r }) : t('rangeAll', lang)}
                  </button>
                ))}
              </div>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label={t('close', lang)}
              title={t('close', lang)}
              className="flex h-10 w-10 items-center justify-center rounded-full bg-panel-strong text-ink shadow-raise ring-1 ring-line hover:-translate-y-px"
            >
              <CloseIcon className="h-5 w-5" />
            </button>
          </div>
        </header>
        <div className="overflow-y-auto p-3 sm:p-5">{children}</div>
      </div>
    </div>
  )
}

function Loading({ lang, error }: { lang: Lang; error?: boolean }) {
  return <p className="rounded-2xl bg-panel-strong px-4 py-10 text-center text-sm font-semibold text-muted ring-1 ring-line">{error ? t('err.server', lang) : t('working', lang)}</p>
}

function Empty({ lang, text }: { lang: Lang; text?: string }) {
  return <p className="rounded-2xl bg-sunk px-4 py-8 text-center text-sm font-semibold text-muted">{text ?? t('noData', lang)}</p>
}

/** Axis and tooltip labels for the period's buckets. */
function useAxis(o: Overview | null, lang: Lang) {
  return useMemo(() => {
    if (!o) return { labels: [] as string[], tips: [] as string[], unit: '' }
    const loc = langInfo(lang).locale
    const short = new Intl.DateTimeFormat(loc, { month: 'numeric', day: 'numeric' })
    const long = new Intl.DateTimeFormat(loc, { dateStyle: 'medium' })
    const dayFmt = new Intl.DateTimeFormat(loc, { weekday: 'short', year: 'numeric', month: 'short', day: 'numeric' })
    return {
      labels: o.b.starts.map((s) => short.format(s)),
      tips: o.b.starts.map((s) =>
        o.b.unit === 'week' ? `${long.format(s)} – ${long.format(s + 6 * 86_400_000)}` : dayFmt.format(s),
      ),
      unit: t(o.b.unit === 'week' ? 'perWeek' : 'perDay', lang),
    }
  }, [o, lang])
}

const pct = (x: number | null) => (x === null ? '—' : `${Math.round(x * 100)}%`)
const fix1 = (x: number | null) => (x === null ? '—' : x.toFixed(1))

function soundLabel(sounds: Sound[], id: string) {
  return `/${sounds.find((s) => s.id === id)?.ipa ?? id}/`
}
/** Sounds in chart order: manifest order, then any the manifest no longer has. */
function bySoundOrder<T extends { id: string }>(items: T[], sounds: Sound[]): T[] {
  const pos = new Map(sounds.map((s, i) => [s.id, i]))
  return [...items].sort((a, b) => (pos.get(a.id) ?? 999) - (pos.get(b.id) ?? 999))
}
function reason(key: string, lang: Lang, host: string) {
  try {
    return reasonText(key as ReasonKey, lang, host)
  } catch {
    return key
  }
}
const KpiRow = ({ children }: { children: ReactNode }) => <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">{children}</div>
const Grid2 = ({ children }: { children: ReactNode }) => <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">{children}</div>

/* ------------------------------------------------------------------ the four overview modals */

export function InsightModal({ kind, onClose, onGroup, rows: all, group, lang, sounds, host, baselineAttempts }: Common & { kind: InsightKind; onClose: () => void; onGroup: (g: Role) => void }) {
  const [range, setRange] = useState<ActivityRange>(30)
  const { data, error } = useActivity(range)
  // one group at a time: a teacher's own practice must not lift (or drag down) the class figures
  const o = data ? overview(data, undefined, inGroup(all, group)) : null
  const rows = all.filter((r) => r.role === group)
  const c = { group, lang, sounds, host, baselineAttempts, rows }
  return (
    <Shell title={gt(TITLE[kind], lang, group)} sub={t('managerTitle', lang)} lang={lang} onClose={onClose} range={kind === 'progress' ? undefined : range} onRange={setRange} group={group} onGroup={onGroup}>
      {kind === 'progress' ? (
        <ProgressView {...c} />
      ) : !data || !o ? (
        <Loading lang={lang} error={error} />
      ) : (
        <>
          {data.truncated && <p className="mb-3 text-xs font-bold text-muted">{t('truncatedNote', lang)}</p>}
          {kind === 'attempts' && <AttemptsView o={o} {...c} />}
          {kind === 'modes' && <ModesView o={o} {...c} />}
          {kind === 'students' && <StudentsView o={o} {...c} />}
        </>
      )}
    </Shell>
  )
}

function AttemptsView({ o, lang, sounds, host, group }: Common & { o: Overview }) {
  const ax = useAxis(o, lang)
  const total = o.attemptsPer.reduce((a, b) => a + b, 0)
  if (!total) return <Empty lang={lang} />
  const starSeries: Series[] = [0, 1, 2].map((i) => ({ key: STAR_KEY[i], label: t(STAR_KEY[i], lang), color: STAR_COLOR[i], values: o.starsPer[i] }))
  const soundRows = bySoundOrder(o.sounds, sounds)
  const tbl = (head: string[], rows: Array<Array<string | number>>) => ({ head, rows })
  return (
    <>
      <KpiRow>
        <Kpi label={t('totalAttempts', lang)} value={total} sub={o.activeStudents ? gt('kPerActive', lang, group, { n: Math.round(total / o.activeStudents) }) : undefined} />
        <Kpi label={t('kAvgScore', lang)} value={o.avgScore ?? '—'} sub={t('scoreHint', lang)} />
        <Kpi label={t('kAvgStars', lang)} value={fix1(o.avgStars)} sub="/ 3" />
        <Kpi label={t('kTracked', lang)} value={pct(o.trackedShare)} />
      </KpiRow>
      <Grid2>
        <ChartCard
          title={t('chAttemptsTime', lang)}
          hint={ax.unit}
          legend={<Legend items={starSeries.map((s) => ({ label: s.label, color: s.color }))} />}
          tableLabel={t('showTable', lang)}
          table={tbl([t('dayCol', lang), t('totalAttempts', lang), ...starSeries.map((s) => s.label)], ax.tips.map((d, i) => [d, o.attemptsPer[i], o.starsPer[0][i], o.starsPer[1][i], o.starsPer[2][i]]).filter((r) => r[1]))}
        >
          <ColumnChart labels={ax.labels} tipLabels={ax.tips} series={starSeries} totalLabel={t('totalAttempts', lang)} ariaLabel={t('chAttemptsTime', lang)} />
        </ChartCard>
        <ChartCard
          title={t('chScoreTime', lang)}
          hint={`${t('scoreHint', lang)} · ${ax.unit}`}
          tableLabel={t('showTable', lang)}
          table={tbl([t('dayCol', lang), t('kAvgScore', lang)], ax.tips.map((d, i) => [d, o.avgScorePer[i] ?? '']).filter((r) => r[1] !== ''))}
        >
          <LineChart labels={ax.labels} tipLabels={ax.tips} yMax={100} series={[{ key: 'score', label: t('kAvgScore', lang), color: 'var(--series-1)', values: o.avgScorePer }]} ariaLabel={t('chScoreTime', lang)} />
        </ChartCard>
        <ChartCard title={t('chStarsSplit', lang)} tableLabel={t('showTable', lang)} table={tbl([t('starsCol', lang), t('countCol', lang)], [0, 1, 2].map((i) => [t(STAR_KEY[i], lang), o.stars[i]]))}>
          <Donut
            centerLabel={t('totalAttempts', lang)}
            slices={[0, 1, 2].map((i) => ({ key: STAR_KEY[i], label: t(STAR_KEY[i], lang), color: STAR_COLOR[i], value: o.stars[i] }))}
            ariaLabel={t('chStarsSplit', lang)}
          />
        </ChartCard>
        <ChartCard title={t('chBySound', lang)} tableLabel={t('showTable', lang)} table={tbl([t('soundCol', lang), t('totalAttempts', lang), t('kAvgScore', lang), t('kAvgStars', lang), gt('students', lang, group)], soundRows.map((s) => [soundLabel(sounds, s.id), s.attempts, s.avgScore, s.avgStars.toFixed(1), s.students]))}>
          <BarList
            ariaLabel={t('chBySound', lang)}
            rows={soundRows.map((s) => ({
              key: s.id,
              label: <span className="font-ipa">{soundLabel(sounds, s.id)}</span>,
              text: soundLabel(sounds, s.id),
              value: s.attempts,
              detail: [
                { label: t('kAvgScore', lang), value: String(s.avgScore) },
                { label: t('kAvgStars', lang), value: s.avgStars.toFixed(1) },
                { label: gt('students', lang, group), value: String(s.students) },
              ],
            }))}
          />
        </ChartCard>
        <ChartCard title={t('chScoreBySound', lang)} hint={t('scoreHint', lang)}>
          <BarList
            ariaLabel={t('chScoreBySound', lang)}
            max={100}
            color="var(--series-3)"
            rows={soundRows.map((s) => ({ key: s.id, label: <span className="font-ipa">{soundLabel(sounds, s.id)}</span>, text: soundLabel(sounds, s.id), value: s.avgScore }))}
          />
        </ChartCard>
        <ChartCard title={t('chFeedback', lang)} tableLabel={t('showTable', lang)} table={tbl([t('reasonCol', lang), t('countCol', lang)], o.reasons.map((r) => [reason(r.key, lang, host), r.count]))}>
          <BarList
            ariaLabel={t('chFeedback', lang)}
            color="var(--series-2)"
            longLabels
            rows={o.reasons.slice(0, 8).map((r) => ({ key: r.key, label: reason(r.key, lang, host), text: reason(r.key, lang, host), value: r.count }))}
          />
        </ChartCard>
      </Grid2>
    </>
  )
}

function ModesView({ o, lang, group }: Common & { o: Overview }) {
  const ax = useAxis(o, lang)
  const total = MODE_KEYS.reduce((n, m) => n + o.modes[m], 0)
  if (!total) return <Empty lang={lang} />
  const series: Series[] = MODE_KEYS.map((m) => ({ key: m, label: t(m, lang), color: MODE_COLOR[m], values: o.modesPer[m] }))
  const top = [...MODE_KEYS].sort((a, b) => o.modes[b] - o.modes[a])[0]
  return (
    <>
      <KpiRow>
        <Kpi label={t('totalModes', lang)} value={total} />
        <Kpi label={t('kTopMode', lang)} value={t(top, lang)} sub={`${Math.round((o.modes[top] / total) * 100)}%`} />
        <Kpi label={t('eventStart', lang)} value={o.starts} />
        <Kpi label={t('eventSwitch', lang)} value={o.switches} />
      </KpiRow>
      <Grid2>
        <ChartCard
          title={t('chModesTime', lang)}
          hint={ax.unit}
          legend={<Legend items={series.map((s) => ({ label: s.label, color: s.color }))} />}
          tableLabel={t('showTable', lang)}
          table={{ head: [t('dayCol', lang), ...series.map((s) => s.label)], rows: ax.tips.map((d, i) => [d, ...MODE_KEYS.map((m) => o.modesPer[m][i])]).filter((r) => r.slice(1).some((v) => v)) }}
        >
          <ColumnChart labels={ax.labels} tipLabels={ax.tips} series={series} totalLabel={t('totalModes', lang)} ariaLabel={t('chModesTime', lang)} />
        </ChartCard>
        <ChartCard title={t('chModeShare', lang)}>
          <Donut centerLabel={t('totalModes', lang)} slices={MODE_KEYS.map((m) => ({ key: m, label: t(m, lang), color: MODE_COLOR[m], value: o.modes[m] }))} ariaLabel={t('chModeShare', lang)} />
        </ChartCard>
        <ChartCard title={t('chOpenSwitch', lang)}>
          <Donut
            centerLabel={t('totalModes', lang)}
            slices={[
              // neutral inks: blue/orange/green mean the three modes everywhere on this page
              { key: 'start', label: t('eventStart', lang), color: 'var(--muted)', value: o.starts },
              { key: 'switch', label: t('eventSwitch', lang), color: 'var(--ink)', value: o.switches },
            ]}
            ariaLabel={t('chOpenSwitch', lang)}
          />
        </ChartCard>
        <ChartCard title={gt('chModesByStudent', lang, group)}>
          <BarList
            ariaLabel={gt('chModesByStudent', lang, group)}
            color="var(--series-3)"
            rows={o.perStudent
              .filter((s) => s.modes)
              .sort((a, b) => b.modes - a.modes)
              .slice(0, 10)
              .map((s) => ({ key: s.email, label: <span title={s.email}>{s.email}</span>, text: s.email, value: s.modes }))}
          />
        </ChartCard>
      </Grid2>
    </>
  )
}

function StudentsView({ o, lang, rows, group }: Common & { o: Overview }) {
  const ax = useAxis(o, lang)
  if (!rows.length) return <Empty lang={lang} text={gt('noStudents', lang, group)} />
  const langs = languages(rows)
  const LANG_COLORS = ['var(--series-1)', 'var(--series-2)', 'var(--series-3)', 'var(--muted)']
  // three named slots, everything else folds into the last
  const langSlices = langs.slice(0, 3).map((l, i) => ({ key: l.lang ?? 'none', label: l.lang ? langInfo(normLang(l.lang) ?? 'en').name : t('noLang', lang), color: LANG_COLORS[i], value: l.count }))
  if (langs.length > 3) langSlices.push({ key: 'other', label: '…', color: LANG_COLORS[3], value: langs.slice(3).reduce((n, l) => n + l.count, 0) })
  const peak = Math.max(0, ...o.activePer)
  return (
    <>
      <KpiRow>
        <Kpi label={gt('students', lang, group)} value={rows.length} />
        <Kpi label={gt('kActive', lang, group)} value={o.activeStudents} />
        <Kpi label={t('totalAttempts', lang)} value={o.perStudent.reduce((n, s) => n + s.attempts, 0)} />
        <Kpi label={t('kAvgStars', lang)} value={fix1(o.avgStars)} sub="/ 3" />
      </KpiRow>
      <Grid2>
        <ChartCard
          title={gt('chActiveTime', lang, group)}
          hint={ax.unit}
          figure={<span className="text-xs font-bold text-muted">max {peak}</span>}
          tableLabel={t('showTable', lang)}
          table={{ head: [t('dayCol', lang), gt('kActive', lang, group)], rows: ax.tips.map((d, i) => [d, o.activePer[i]]).filter((r) => r[1]) }}
        >
          <ColumnChart labels={ax.labels} tipLabels={ax.tips} series={[{ key: 'active', label: gt('kActive', lang, group), color: 'var(--series-1)', values: o.activePer }]} ariaLabel={gt('chActiveTime', lang, group)} />
        </ChartCard>
        <ChartCard title={gt('chLanguages', lang, group)}>
          <Donut centerLabel={gt('students', lang, group)} slices={langSlices} ariaLabel={gt('chLanguages', lang, group)} />
        </ChartCard>
        <ChartCard title={gt('chByStudent', lang, group)} tableLabel={t('showTable', lang)} table={{ head: [gt('studentCol', lang, group), t('totalAttempts', lang), t('kAvgScore', lang), t('kAvgStars', lang), t('totalModes', lang)], rows: o.perStudent.map((s) => [s.email, s.attempts, s.avgScore ?? '—', fix1(s.avgStars), s.modes]) }}>
          {o.perStudent.some((s) => s.attempts) ? (
            <BarList
              ariaLabel={gt('chByStudent', lang, group)}
              rows={o.perStudent
                .filter((s) => s.attempts)
                .slice(0, 12)
                .map((s) => ({
                  key: s.email,
                  label: <span title={s.email}>{s.email}</span>,
                  text: s.email,
                  value: s.attempts,
                  detail: [
                    { label: t('kAvgScore', lang), value: String(s.avgScore ?? '—') },
                    { label: t('kAvgStars', lang), value: fix1(s.avgStars) },
                  ],
                }))}
            />
          ) : (
            <Empty lang={lang} />
          )}
        </ChartCard>
        <ChartCard title={gt('chStarsByStudent', lang, group)} hint="/ 3">
          {o.perStudent.some((s) => s.avgStars !== null) ? (
            <BarList
              ariaLabel={gt('chStarsByStudent', lang, group)}
              max={3}
              color="var(--seq-2)"
              fmt={(v) => v.toFixed(1)}
              rows={o.perStudent
                .filter((s) => s.avgStars !== null)
                .sort((a, b) => (b.avgStars ?? 0) - (a.avgStars ?? 0))
                .slice(0, 12)
                .map((s) => ({ key: s.email, label: <span title={s.email}>{s.email}</span>, text: s.email, value: s.avgStars as number }))}
            />
          ) : (
            <Empty lang={lang} />
          )}
        </ChartCard>
      </Grid2>
    </>
  )
}

function ProgressView({ lang, rows, sounds, group }: Common) {
  const p = bySoundOrder(progressBySound(rows), sounds)
  if (!p.length) return <Empty lang={lang} />
  const students = p.reduce((n, s) => n + s.students, 0)
  const improved = p.reduce((n, s) => n + s.improved, 0)
  const avgImp = Math.round(p.reduce((n, s) => n + s.avgImprovement * s.students, 0) / students)
  const best = [...p].sort((a, b) => b.avgImprovement - a.avgImprovement)[0]
  const labels = p.map((s) => soundLabel(sounds, s.id))
  return (
    <>
      <KpiRow>
        <Kpi label={t('improvement', lang)} value={`${avgImp > 0 ? '+' : ''}${avgImp}`} sub={t('scoreHint', lang)} />
        <Kpi label={t('progressCard', lang)} value={pct(improved / students)} sub={t('kImproved', lang, { n: improved, m: students })} />
        <Kpi label={t('soundsCol', lang)} value={p.length} />
        <Kpi label={t('bestCol', lang)} value={<span className="font-ipa">{soundLabel(sounds, best.id)}</span>} sub={`${best.avgImprovement > 0 ? '+' : ''}${best.avgImprovement}`} />
      </KpiRow>
      <Grid2>
        <ChartCard title={t('chImprovement', lang)} hint={gt('improvingHint', lang, group)}>
          <BarList
            ariaLabel={t('chImprovement', lang)}
            signed
            rows={p.map((s) => ({
              key: s.id,
              label: <span className="font-ipa">{soundLabel(sounds, s.id)}</span>,
              text: soundLabel(sounds, s.id),
              value: s.avgImprovement,
              detail: [
                { label: t('baseline', lang), value: String(s.avgBaseline) },
                { label: t('latestCol', lang), value: String(s.avgLatest) },
                { label: t('bestCol', lang), value: String(s.avgBest) },
                { label: gt('students', lang, group), value: t('kImproved', lang, { n: s.improved, m: s.students }) },
              ],
            }))}
          />
        </ChartCard>
        <ChartCard
          title={t('chBaseLatest', lang)}
          hint={t('scoreHint', lang)}
          legend={
            <Legend
              items={[
                { label: t('baseline', lang), color: 'var(--series-2)' },
                { label: t('latestCol', lang), color: 'var(--series-1)' },
                { label: t('bestCol', lang), color: 'var(--series-3)' },
              ]}
            />
          }
          tableLabel={t('showTable', lang)}
          table={{ head: [t('soundCol', lang), t('baseline', lang), t('latestCol', lang), t('bestCol', lang), t('improvement', lang), gt('students', lang, group)], rows: p.map((s, i) => [labels[i], s.avgBaseline, s.avgLatest, s.avgBest, s.avgImprovement, s.students]) }}
        >
          <DotRange
            ariaLabel={t('chBaseLatest', lang)}
            dots={[
              { label: t('baseline', lang), color: 'var(--series-2)' },
              { label: t('latestCol', lang), color: 'var(--series-1)' },
              { label: t('bestCol', lang), color: 'var(--series-3)' },
            ]}
            rows={p.map((s, i) => ({ key: s.id, label: <span className="font-ipa">{labels[i]}</span>, text: labels[i], values: [s.avgBaseline, s.avgLatest, s.avgBest] }))}
          />
        </ChartCard>
      </Grid2>
    </>
  )
}

/* ------------------------------------------------------------------ one student */

export function StudentInsight({ student, onClose, ...c }: Omit<Common, 'group'> & { student: StudentRow; onClose: () => void }) {
  const [range, setRange] = useState<ActivityRange>(0)
  const { data, error } = useActivity(range)
  const o = useMemo(() => (data ? overview(data, student.email) : null), [data, student.email])
  const { lang, sounds } = c
  const ax = useAxis(o, lang)
  const practised = bySoundOrder(
    Object.keys(student.sounds).map((id) => ({ id })),
    sounds,
  ).map((s) => s.id)
  const [sound, setSound] = useState<string | null>(practised[0] ?? null)
  const hist = data && sound ? soundHistory(data, student.email, sound) : []
  const sp = sound ? student.sounds[sound] : undefined
  const fmtDate = new Intl.DateTimeFormat(langInfo(lang).locale, { dateStyle: 'medium', timeStyle: 'short' })
  const modeTotal = o ? MODE_KEYS.reduce((n, m) => n + o.modes[m], 0) : 0
  const prog = bySoundOrder(
    Object.entries(student.sounds)
      .filter(([, s]) => s.improvement !== null)
      .map(([id, s]) => ({ id, s })),
    sounds,
  )

  return (
    <Shell title={student.email} sub={gt('insStudent', lang, student.role)} lang={lang} onClose={onClose} range={range} onRange={setRange}>
      {!data || !o ? (
        <Loading lang={lang} error={error} />
      ) : (
        <>
          <KpiRow>
            <Kpi label={t('totalAttempts', lang)} value={o.perStudent[0]?.attempts ?? 0} />
            <Kpi label={t('kAvgScore', lang)} value={o.avgScore ?? '—'} sub={t('scoreHint', lang)} />
            <Kpi label={t('kAvgStars', lang)} value={fix1(o.avgStars)} sub="/ 3" />
            <Kpi label={t('progressCard', lang)} value={prog.length ? pct(prog.filter((x) => (x.s.improvement ?? 0) > 0).length / prog.length) : '—'} sub={prog.length ? t('kImproved', lang, { n: prog.filter((x) => (x.s.improvement ?? 0) > 0).length, m: prog.length }) : undefined} />
          </KpiRow>
          <Grid2>
            <ChartCard
              title={t('chScoreHistory', lang)}
              hint={t('scoreHint', lang)}
              className="lg:col-span-2"
              legend={
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label={t('soundCol', lang)}>
                    {practised.map((id) => (
                      <button
                        key={id}
                        type="button"
                        role="radio"
                        aria-checked={sound === id}
                        onClick={() => setSound(id)}
                        className={`font-ipa h-8 min-w-10 rounded-full px-3 text-sm font-bold ring-1 transition-colors ${sound === id ? 'bg-ink text-canvas ring-ink' : 'bg-panel-strong text-ink ring-line hover:bg-sunk'}`}
                      >
                        {soundLabel(sounds, id)}
                      </button>
                    ))}
                  </div>
                  <Legend
                    items={[
                      { label: t('scoreCol', lang), color: 'var(--series-1)' },
                      ...(sp?.baseline != null ? [{ label: t('baseline', lang), color: 'var(--series-2)', dashed: true }] : []),
                    ]}
                  />
                </div>
              }
              tableLabel={t('showTable', lang)}
              table={{ head: ['#', t('timeCol', lang), t('scoreCol', lang), t('starsCol', lang)], rows: hist.map((a, i) => [i + 1, fmtDate.format(a.t), a.sc, '★'.repeat(a.st)]) }}
            >
              {hist.length ? (
                <LineChart
                  labels={hist.map((_, i) => String(i + 1))}
                  tipLabels={hist.map((a, i) => `${t('attemptN', lang, { n: i + 1 })} · ${fmtDate.format(a.t)} · ${'★'.repeat(a.st)}`)}
                  yMax={100}
                  series={[{ key: 'score', label: t('scoreCol', lang), color: 'var(--series-1)', values: hist.map((a) => a.sc) }]}
                  reference={sp?.baseline != null ? { value: sp.baseline, label: t('baseline', lang), color: 'var(--series-2)' } : undefined}
                  ariaLabel={t('chScoreHistory', lang)}
                />
              ) : (
                <Empty lang={lang} />
              )}
            </ChartCard>
            <ChartCard title={t('chAttemptsTime', lang)} hint={ax.unit} legend={<Legend items={[0, 1, 2].map((i) => ({ label: t(STAR_KEY[i], lang), color: STAR_COLOR[i] }))} />}>
              {o.attemptsPer.some((v) => v) ? (
                <ColumnChart
                  labels={ax.labels}
                  tipLabels={ax.tips}
                  series={[0, 1, 2].map((i) => ({ key: STAR_KEY[i], label: t(STAR_KEY[i], lang), color: STAR_COLOR[i], values: o.starsPer[i] }))}
                  totalLabel={t('totalAttempts', lang)}
                  ariaLabel={t('chAttemptsTime', lang)}
                />
              ) : (
                <Empty lang={lang} />
              )}
            </ChartCard>
            <ChartCard title={t('chImprovement', lang)} hint={gt('improvingHintOne', lang, student.role)}>
              {prog.length ? (
                <BarList
                  ariaLabel={t('chImprovement', lang)}
                  signed
                  rows={prog.map(({ id, s }) => ({
                    key: id,
                    label: <span className="font-ipa">{soundLabel(sounds, id)}</span>,
                    text: soundLabel(sounds, id),
                    value: s.improvement as number,
                    detail: [
                      { label: t('baseline', lang), value: String(s.baseline) },
                      { label: t('latestCol', lang), value: String(s.last) },
                      { label: t('bestCol', lang), value: String(s.best) },
                      { label: t('totalAttempts', lang), value: String(s.attempts) },
                    ],
                  }))}
                />
              ) : (
                <Empty lang={lang} />
              )}
            </ChartCard>
            <ChartCard title={t('chStarsSplit', lang)}>
              {o.stars.some((v) => v) ? (
                <Donut centerLabel={t('totalAttempts', lang)} slices={[0, 1, 2].map((i) => ({ key: STAR_KEY[i], label: t(STAR_KEY[i], lang), color: STAR_COLOR[i], value: o.stars[i] }))} ariaLabel={t('chStarsSplit', lang)} />
              ) : (
                <Empty lang={lang} />
              )}
            </ChartCard>
            <ChartCard title={t('chModeShare', lang)}>
              {modeTotal ? (
                <Donut centerLabel={t('totalModes', lang)} slices={MODE_KEYS.map((m) => ({ key: m, label: t(m, lang), color: MODE_COLOR[m], value: o.modes[m] }))} ariaLabel={t('chModeShare', lang)} />
              ) : (
                <Empty lang={lang} />
              )}
            </ChartCard>
          </Grid2>
        </>
      )}
    </Shell>
  )
}
