/**
 * Small SVG charts for the teacher dashboard: line, (stacked) column, horizontal bar and donut, each with a hover
 * tooltip, a legend when there is more than one series, and the numbers behind it in a data table.
 *
 * Colours are roles from index.css (--series-1..3 for the three presenter modes, --seq-1..3 for 1–3 stars,
 * --good / --bad for gains and losses), so light and dark mode each get their own validated steps. Text always
 * uses the text inks (text-ink / text-muted), never a series colour.
 */
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'

export interface Series {
  key: string
  label: string
  /** a CSS colour, normally var(--series-n) */
  color: string
  values: Array<number | null>
}

/** Width of the element, kept current; charts draw at their real size so text is never stretched. */
function useWidth<T extends HTMLElement>(): [React.RefObject<T | null>, number] {
  const ref = useRef<T>(null)
  const [w, setW] = useState(0)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(([e]) => setW(Math.round(e.contentRect.width)))
    ro.observe(el)
    setW(Math.round(el.getBoundingClientRect().width))
    return () => ro.disconnect()
  }, [])
  return [ref, w]
}

/** A "nice" axis maximum and its tick step (1, 2, 2.5 or 5 × 10^n). */
function niceScale(max: number, ticks = 4): { top: number; step: number } {
  if (!(max > 0)) return { top: ticks, step: 1 }
  const raw = max / ticks
  const mag = 10 ** Math.floor(Math.log10(raw))
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? 10 * mag
  const clean = step < 1 && Number.isInteger(max) ? 1 : step
  return { top: Math.ceil(max / clean) * clean, step: clean }
}

const PAD = { l: 36, r: 12, t: 10, b: 26 }

/** Which x labels to print so they never collide: about one per 64 px, always the last one. */
function labelEvery(n: number, plotW: number): (i: number) => boolean {
  const every = Math.max(1, Math.ceil(n / Math.max(1, Math.floor(plotW / 64))))
  return (i) => i === n - 1 || (i % every === 0 && n - 1 - i >= every / 2)
}

function Tooltip({ x, y, width, children }: { x: number; y: number; width: number; children: ReactNode }) {
  // flip to the left of the pointer near the right edge
  const left = x > width - 170 ? x - 12 : x + 12
  return (
    <div
      className="pointer-events-none absolute z-10 min-w-36 rounded-xl bg-panel-strong px-3 py-2 text-xs shadow-float ring-1 ring-line"
      style={{ left, top: Math.max(0, y - 8), transform: x > width - 170 ? 'translateX(-100%)' : undefined }}
      role="status"
    >
      {children}
    </div>
  )
}

function TipRow({ color, label, value }: { color?: string; label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-3 py-0.5">
      <span className="flex items-center gap-1.5 font-semibold text-muted">
        {color && <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: color }} />}
        {label}
      </span>
      <span className="tabular-nums font-extrabold text-ink">{value}</span>
    </div>
  )
}

export function Legend({ items }: { items: Array<{ label: string; color: string; dashed?: boolean }> }) {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs font-bold text-muted">
      {items.map((it) => (
        <li key={it.label} className="flex items-center gap-1.5">
          {it.dashed ? (
            <svg width="16" height="4" aria-hidden="true">
              <line x1="0" y1="2" x2="16" y2="2" stroke={it.color} strokeWidth="2" strokeDasharray="4 3" />
            </svg>
          ) : (
            <span className="h-2.5 w-2.5 rounded-full" style={{ background: it.color }} />
          )}
          {it.label}
        </li>
      ))}
    </ul>
  )
}

function Grid({ w, h, top, step, fmt }: { w: number; h: number; top: number; step: number; fmt: (v: number) => string }) {
  const lines: number[] = []
  for (let v = 0; v <= top + 1e-9; v += step) lines.push(v)
  const y = (v: number) => PAD.t + (h - PAD.t - PAD.b) * (1 - v / top)
  return (
    <g aria-hidden="true">
      {lines.map((v) => (
        <g key={v}>
          <line x1={PAD.l} x2={w - PAD.r} y1={y(v)} y2={y(v)} stroke="var(--line)" strokeWidth={v === 0 ? 1.5 : 1} />
          <text x={PAD.l - 6} y={y(v)} dy="0.32em" textAnchor="end" className="fill-muted text-[10px] font-semibold tabular-nums">
            {fmt(v)}
          </text>
        </g>
      ))}
    </g>
  )
}

const int = (v: number) => String(Math.round(v))

/**
 * Lines over shared x labels (days, attempt numbers). Gaps (null) break the line. Optional dashed reference
 * line (e.g. the baseline). Hover: crosshair plus every series' value at that x.
 */
export function LineChart({
  labels,
  tipLabels,
  series,
  yMax,
  fmt = int,
  reference,
  height = 220,
  ariaLabel,
}: {
  labels: string[]
  /** fuller x text for the tooltip (e.g. a date for an attempt number) */
  tipLabels?: string[]
  series: Series[]
  yMax?: number
  fmt?: (v: number) => string
  reference?: { value: number; label: string; color: string }
  height?: number
  ariaLabel: string
}) {
  const [ref, w] = useWidth<HTMLDivElement>()
  const [hover, setHover] = useState<number | null>(null)
  const n = labels.length
  const dataMax = Math.max(0, reference?.value ?? 0, ...series.flatMap((s) => s.values.filter((v): v is number => v !== null)))
  const { top, step } = niceScale(yMax ?? dataMax)
  const plotW = Math.max(1, w - PAD.l - PAD.r)
  const x = (i: number) => PAD.l + (n <= 1 ? plotW / 2 : (plotW * i) / (n - 1))
  const y = (v: number) => PAD.t + (height - PAD.t - PAD.b) * (1 - v / top)
  const showLabel = labelEvery(n, plotW)
  const dots = n <= 40

  const onMove = (e: React.PointerEvent<SVGRectElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    const px = e.clientX - r.left
    setHover(n <= 1 ? 0 : Math.max(0, Math.min(n - 1, Math.round((px / r.width) * (n - 1)))))
  }

  return (
    <div ref={ref} className="relative w-full" role="img" aria-label={ariaLabel}>
      {w > 0 && (
        <svg width={w} height={height} className="block overflow-visible">
          <Grid w={w} h={height} top={top} step={step} fmt={fmt} />
          {labels.map((l, i) =>
            showLabel(i) ? (
              <text key={i} x={x(i)} y={height - 8} textAnchor="middle" className="fill-muted text-[10px] font-semibold" aria-hidden="true">
                {l}
              </text>
            ) : null,
          )}
          {reference && (
            <line x1={PAD.l} x2={w - PAD.r} y1={y(reference.value)} y2={y(reference.value)} stroke={reference.color} strokeWidth={2} strokeDasharray="5 4" />
          )}
          {hover !== null && <line x1={x(hover)} x2={x(hover)} y1={PAD.t} y2={height - PAD.b} stroke="var(--muted)" strokeOpacity={0.5} strokeWidth={1} />}
          {series.map((s) => {
            // split into runs so a null leaves a gap instead of a misleading straight line
            const runs: string[] = []
            let cur = ''
            s.values.forEach((v, i) => {
              if (v === null) {
                if (cur) runs.push(cur)
                cur = ''
              } else cur += `${cur ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`
            })
            if (cur) runs.push(cur)
            return (
              <g key={s.key}>
                {runs.map((d, i) => (
                  <path key={i} d={d} fill="none" stroke={s.color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
                ))}
                {s.values.map((v, i) =>
                  v !== null && (dots || hover === i || runs.length > 1) ? (
                    <circle key={i} cx={x(i)} cy={y(v)} r={hover === i ? 5 : 3.5} fill={s.color} stroke="var(--panel-strong)" strokeWidth={2} />
                  ) : null,
                )}
              </g>
            )
          })}
          <rect
            x={PAD.l}
            y={PAD.t}
            width={plotW}
            height={height - PAD.t - PAD.b}
            fill="transparent"
            onPointerMove={onMove}
            onPointerDown={onMove}
            onPointerLeave={() => setHover(null)}
          />
        </svg>
      )}
      {hover !== null && (
        <Tooltip x={x(hover)} y={PAD.t} width={w}>
          <p className="mb-1 font-extrabold text-ink">{tipLabels?.[hover] ?? labels[hover]}</p>
          {series.map((s) => (
            <TipRow key={s.key} color={s.color} label={s.label} value={s.values[hover] === null ? '—' : fmt(s.values[hover] as number)} />
          ))}
          {reference && <TipRow color={reference.color} label={reference.label} value={fmt(reference.value)} />}
        </Tooltip>
      )}
    </div>
  )
}

/** Columns over x labels; several series stack, with a 2 px surface gap between segments. */
export function ColumnChart({
  labels,
  tipLabels,
  series,
  fmt = int,
  height = 220,
  ariaLabel,
  totalLabel,
}: {
  labels: string[]
  tipLabels?: string[]
  series: Series[]
  fmt?: (v: number) => string
  height?: number
  ariaLabel: string
  /** tooltip label for the column total when stacked */
  totalLabel?: string
}) {
  const [ref, w] = useWidth<HTMLDivElement>()
  const [hover, setHover] = useState<number | null>(null)
  const n = labels.length
  const totals = labels.map((_, i) => series.reduce((s, se) => s + (se.values[i] ?? 0), 0))
  const { top, step } = niceScale(Math.max(...totals, 0))
  const plotW = Math.max(1, w - PAD.l - PAD.r)
  const slot = plotW / Math.max(1, n)
  const bw = Math.max(2, Math.min(28, slot * 0.68))
  const plotH = height - PAD.t - PAD.b
  const showLabel = labelEvery(n, plotW)
  const cx = (i: number) => PAD.l + slot * (i + 0.5)

  return (
    <div ref={ref} className="relative w-full" role="img" aria-label={ariaLabel}>
      {w > 0 && (
        <svg width={w} height={height} className="block overflow-visible">
          <Grid w={w} h={height} top={top} step={step} fmt={fmt} />
          {labels.map((l, i) => (
            <g key={i}>
              {hover === i && <rect x={PAD.l + slot * i} y={PAD.t} width={slot} height={plotH} fill="var(--sunk)" rx={4} />}
              {(() => {
                let acc = 0
                const segs = series
                  .map((s) => ({ s, v: s.values[i] ?? 0 }))
                  .filter((g) => g.v > 0)
                return segs.map(({ s, v }, j) => {
                  const y0 = PAD.t + plotH * (1 - acc / top)
                  acc += v
                  const y1 = PAD.t + plotH * (1 - acc / top)
                  const isTop = j === segs.length - 1
                  const gap = j > 0 ? 2 : 0
                  const hgt = Math.max(1, y0 - y1 - gap)
                  const x0 = cx(i) - bw / 2
                  const r = isTop ? Math.min(4, bw / 2, hgt) : 0
                  // rounded data end (top) only; the base stays square on the axis
                  const d = `M${x0},${y1 + hgt + (0)}V${y1 + r}Q${x0},${y1} ${x0 + r},${y1}H${x0 + bw - r}Q${x0 + bw},${y1} ${x0 + bw},${y1 + r}V${y1 + hgt}Z`
                  return <path key={s.key} d={d} transform={`translate(0 0)`} fill={s.color} />
                })
              })()}
              {showLabel(i) && (
                <text x={cx(i)} y={height - 8} textAnchor="middle" className="fill-muted text-[10px] font-semibold" aria-hidden="true">
                  {l}
                </text>
              )}
              <rect
                x={PAD.l + slot * i}
                y={PAD.t}
                width={slot}
                height={plotH}
                fill="transparent"
                onPointerEnter={() => setHover(i)}
                onPointerDown={() => setHover(i)}
                onPointerLeave={() => setHover(null)}
              />
            </g>
          ))}
        </svg>
      )}
      {hover !== null && (
        <Tooltip x={cx(hover)} y={PAD.t} width={w}>
          <p className="mb-1 font-extrabold text-ink">{tipLabels?.[hover] ?? labels[hover]}</p>
          {series.length > 1 && totalLabel && <TipRow label={totalLabel} value={fmt(totals[hover])} />}
          {series.map((s) => (
            <TipRow key={s.key} color={s.color} label={s.label} value={fmt(s.values[hover] ?? 0)} />
          ))}
        </Tooltip>
      )}
    </div>
  )
}

export interface BarRow {
  key: string
  label: ReactNode
  /** plain text for the tooltip and the screen reader */
  text: string
  value: number
  color?: string
  /** extra tooltip lines */
  detail?: Array<{ label: string; value: string }>
}

/**
 * Horizontal bars, one per row, value printed at the end. `signed` centres the axis on zero and colours gains
 * and losses (--good / --bad) — the sign is printed too, so colour is never the only cue.
 */
export function BarList({
  rows,
  fmt = int,
  signed = false,
  max,
  color = 'var(--series-1)',
  longLabels = false,
  ariaLabel,
}: {
  rows: BarRow[]
  fmt?: (v: number) => string
  signed?: boolean
  max?: number
  color?: string
  /** long text (sentences): the label gets its own line above the bar */
  longLabels?: boolean
  ariaLabel: string
}) {
  const [hover, setHover] = useState<string | null>(null)
  const top = max ?? Math.max(1e-9, ...rows.map((r) => Math.abs(r.value)))
  // a zero-centred axis only when something actually went down; otherwise the bars get the full width
  const both = signed && rows.some((r) => r.value < 0)
  return (
    <ul className="flex flex-col gap-1.5" aria-label={ariaLabel}>
      {rows.map((r) => {
        const frac = Math.min(1, Math.abs(r.value) / top)
        const c = r.color ?? (signed ? (r.value >= 0 ? 'var(--good)' : 'var(--bad)') : color)
        const shown = signed && r.value > 0 ? `+${fmt(r.value)}` : fmt(r.value)
        return (
          <li
            key={r.key}
            className={`relative grid items-center gap-x-2 rounded-lg px-1 py-0.5 text-sm hover:bg-sunk ${longLabels ? 'grid-cols-[1fr_3.25rem]' : 'grid-cols-[minmax(3.5rem,8rem)_1fr_3.25rem]'}`}
            onPointerEnter={() => setHover(r.key)}
            onPointerLeave={() => setHover(null)}
            aria-label={`${r.text}: ${shown}`}
          >
            <span className={`font-bold text-ink ${longLabels ? 'col-span-2 text-xs leading-snug' : 'truncate'}`}>{r.label}</span>
            <span className="relative h-3.5">
              {both ? (
                <>
                  <span className="absolute inset-y-[-3px] left-1/2 w-px bg-line" />
                  <span
                    className="absolute inset-y-0 rounded-[4px]"
                    style={{ background: c, width: `${frac * 50}%`, left: r.value >= 0 ? '50%' : `${50 - frac * 50}%` }}
                  />
                </>
              ) : (
                <span className="absolute inset-y-0 left-0 rounded-r-[4px]" style={{ background: c, width: `${Math.max(frac * 100, r.value > 0 ? 1.5 : 0)}%` }} />
              )}
            </span>
            <span className="text-right tabular-nums text-sm font-extrabold text-ink">{shown}</span>
            {hover === r.key && r.detail && (
              <div className="pointer-events-none absolute right-0 bottom-full z-10 mb-1 min-w-40 rounded-xl bg-panel-strong px-3 py-2 text-xs shadow-float ring-1 ring-line">
                <p className="mb-1 font-extrabold text-ink">{r.text}</p>
                {r.detail.map((d) => (
                  <TipRow key={d.label} label={d.label} value={d.value} />
                ))}
              </div>
            )}
          </li>
        )
      })}
    </ul>
  )
}

/** Share of a whole: ring with the total in the middle, legend with counts and percentages beside it. */
export function Donut({
  slices,
  centerLabel,
  ariaLabel,
}: {
  slices: Array<{ key: string; label: string; color: string; value: number }>
  centerLabel: string
  ariaLabel: string
}) {
  const [hover, setHover] = useState<string | null>(null)
  const total = slices.reduce((s, x) => s + x.value, 0)
  const R = 62
  const SW = 22
  const C = 2 * Math.PI * R
  let acc = 0
  const pct = (v: number) => (total ? `${Math.round((v / total) * 100)}%` : '0%')
  const active = slices.find((s) => s.key === hover)
  return (
    <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-3" role="img" aria-label={ariaLabel}>
      <svg width={160} height={160} viewBox="0 0 160 160" className="shrink-0">
        <circle cx={80} cy={80} r={R} fill="none" stroke="var(--sunk)" strokeWidth={SW} />
        {total > 0 &&
          slices.map((s) => {
            if (!s.value) return null
            const len = (s.value / total) * C
            // 2 px surface gap between neighbouring slices (none when one slice is the whole ring)
            const gap = s.value === total ? 0 : 2
            const el = (
              <circle
                key={s.key}
                cx={80}
                cy={80}
                r={R}
                fill="none"
                stroke={s.color}
                strokeWidth={hover === s.key ? SW + 4 : SW}
                strokeDasharray={`${Math.max(0, len - gap)} ${C}`}
                strokeDashoffset={-acc}
                transform="rotate(-90 80 80)"
                onPointerEnter={() => setHover(s.key)}
                onPointerLeave={() => setHover(null)}
                style={{ transition: 'stroke-width 120ms' }}
              />
            )
            acc += len
            return el
          })}
        <text x={80} y={76} textAnchor="middle" className="fill-ink text-[26px] font-black tabular-nums">
          {active ? active.value : total}
        </text>
        <text x={80} y={96} textAnchor="middle" className="fill-muted text-[11px] font-bold">
          {active ? `${active.label} · ${pct(active.value)}` : centerLabel}
        </text>
      </svg>
      <ul className="flex min-w-36 flex-col gap-1.5 text-sm">
        {slices.map((s) => (
          <li
            key={s.key}
            className={`flex items-center justify-between gap-4 rounded-lg px-2 py-1 ${hover === s.key ? 'bg-sunk' : ''}`}
            onPointerEnter={() => setHover(s.key)}
            onPointerLeave={() => setHover(null)}
          >
            <span className="flex items-center gap-2 font-bold text-ink">
              <span className="h-3 w-3 rounded-full" style={{ background: s.color }} />
              {s.label}
            </span>
            <span className="tabular-nums font-extrabold text-ink">
              {s.value} <span className="font-semibold text-muted">· {pct(s.value)}</span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}

/** A titled card around one chart, with a headline figure and the numbers behind it in a table. */
export function ChartCard({
  title,
  hint,
  figure,
  legend,
  table,
  tableLabel,
  className = '',
  children,
}: {
  title: string
  hint?: string
  /** headline number shown at the top right */
  figure?: ReactNode
  legend?: ReactNode
  table?: { head: string[]; rows: Array<Array<string | number>> }
  tableLabel?: string
  className?: string
  children: ReactNode
}) {
  return (
    <section className={`rounded-3xl bg-panel-strong p-4 ring-1 ring-line ${className}`}>
      <div className="mb-3 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-sm font-black text-ink">{title}</h3>
          {hint && <p className="mt-0.5 text-xs font-semibold text-muted">{hint}</p>}
        </div>
        {figure && <div className="shrink-0 text-right">{figure}</div>}
      </div>
      {legend && <div className="mb-2">{legend}</div>}
      {children}
      {table && table.rows.length > 0 && (
        <details className="mt-3 text-xs">
          <summary className="cursor-pointer font-bold text-muted select-none hover:text-ink">{tableLabel ?? 'Table'}</summary>
          <div className="mt-2 max-h-56 overflow-auto rounded-xl ring-1 ring-line">
            <table className="w-full border-collapse text-left">
              <thead className="sticky top-0 bg-panel-strong">
                <tr>
                  {table.head.map((h, i) => (
                    <th key={i} className={`px-2 py-1.5 font-extrabold text-muted ${i ? 'text-right' : ''}`}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {table.rows.map((r, i) => (
                  <tr key={i} className="border-t border-line">
                    {r.map((c, j) => (
                      <td key={j} className={`px-2 py-1 font-semibold text-ink ${j ? 'text-right tabular-nums' : ''}`}>
                        {c}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      )}
    </section>
  )
}

/** Big number with a caption, for the top of a modal. */
export function Kpi({ label, value, sub }: { label: string; value: ReactNode; sub?: ReactNode }) {
  return (
    <div className="rounded-2xl bg-panel-strong px-4 py-3 ring-1 ring-line">
      <p className="text-xs font-extrabold uppercase tracking-wide text-muted">{label}</p>
      <p className="mt-1 text-2xl font-black tabular-nums text-ink">{value}</p>
      {sub && <p className="mt-0.5 text-xs font-semibold text-muted">{sub}</p>}
    </div>
  )
}

/**
 * Dot plot: for each row, where it started (first value, e.g. baseline) and where it is now (second, e.g. latest)
 * on one 0–max scale, joined by a line, plus an optional third dot (best). Reads better than lines drawn across
 * categories, which suggest a trend that is not there.
 */
export function DotRange({
  rows,
  max = 100,
  dots,
  ariaLabel,
}: {
  rows: Array<{ key: string; label: ReactNode; text: string; values: number[] }>
  max?: number
  /** one entry per value position: legend label and colour */
  dots: Array<{ label: string; color: string }>
  ariaLabel: string
}) {
  const [hover, setHover] = useState<string | null>(null)
  const pct = (v: number) => Math.max(0, Math.min(100, (v / max) * 100))
  return (
    <ul className="flex flex-col gap-1" aria-label={ariaLabel}>
      <li className="grid grid-cols-[minmax(3.5rem,6rem)_1fr] gap-2 px-1" aria-hidden="true">
        <span />
        <span className="relative h-3 text-[10px] font-semibold tabular-nums text-muted">
          {[0, 25, 50, 75, 100].map((v) => (
            <span key={v} className="absolute -translate-x-1/2" style={{ left: `${v}%` }}>
              {Math.round((v / 100) * max)}
            </span>
          ))}
        </span>
      </li>
      {rows.map((r) => {
        const [a, b] = r.values
        const lo = pct(Math.min(a, b))
        const hi = pct(Math.max(a, b))
        return (
          <li
            key={r.key}
            className="relative grid grid-cols-[minmax(3.5rem,6rem)_1fr] items-center gap-2 rounded-lg px-1 py-1 text-sm hover:bg-sunk"
            onPointerEnter={() => setHover(r.key)}
            onPointerLeave={() => setHover(null)}
            aria-label={`${r.text}: ${dots.map((d, i) => `${d.label} ${r.values[i]}`).join(', ')}`}
          >
            <span className="truncate font-bold text-ink">{r.label}</span>
            <span className="relative h-4">
              {[0, 25, 50, 75, 100].map((v) => (
                <span key={v} className="absolute top-0 bottom-0 w-px bg-line" style={{ left: `${v}%` }} />
              ))}
              <span className="absolute top-1/2 h-[3px] -translate-y-1/2 rounded-full bg-muted/50" style={{ left: `${lo}%`, width: `${hi - lo}%` }} />
              {r.values.map((v, i) => (
                <span
                  key={i}
                  className="absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-panel-strong"
                  style={{ left: `${pct(v)}%`, background: dots[i].color, zIndex: i === 1 ? 2 : 1 }}
                />
              ))}
            </span>
            {hover === r.key && (
              <div className="pointer-events-none absolute right-0 bottom-full z-10 mb-1 min-w-40 rounded-xl bg-panel-strong px-3 py-2 text-xs shadow-float ring-1 ring-line">
                <p className="mb-1 font-extrabold text-ink">{r.text}</p>
                {dots.map((d, i) => (
                  <TipRow key={d.label} color={d.color} label={d.label} value={String(r.values[i])} />
                ))}
              </div>
            )}
          </li>
        )
      })}
    </ul>
  )
}
