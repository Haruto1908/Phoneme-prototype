import { useEffect, useLayoutEffect, useRef, useState, type DragEvent, type FormEvent, type ReactNode, type WheelEvent } from 'react'
import type { Manifest } from '../types'
import { palette } from './palette'
import { cardLabel } from '../lib/plan'
import { t, type Lang } from '../lib/i18n'
import { asset } from '../lib/media'
import { CARD_DRAG_TYPE, cardDrag } from '../lib/drag'
import { findSounds, type WordSound } from '../lib/dictionary'
import { isBanned } from '../lib/banned'
import { ArrowRightIcon, BlocksIcon, CloseIcon, MinusIcon, PlayIcon, PlusIcon, SearchIcon, VolumeDownIcon, VolumeUpIcon } from './icons'
import { SectionTitle } from './controls'

export const MIN_BLOCKS = 1
export const MAX_BLOCKS = 8
export const VOLUME_STEP = 0.2

interface WordBuilderProps {
  manifest: Manifest
  lang: Lang
  /** Sound id per block, null when empty. */
  slots: Array<string | null>
  onSlots: (slots: Array<string | null>) => void
  /** Block waiting for the next card tap, if any. */
  armed: number | null
  onArmed: (i: number | null) => void
  volume: number
  /** Nudge the volume by ±VOLUME_STEP (the parent clamps to 0–1). */
  onVolume: (delta: number) => void
  /** Play the filled blocks in order (close-ups back to back, in the pop-up). Called from the tap itself. */
  onPlay: () => void
  /** Open one sound to practise it (the reverse Word Builder's sound chips). */
  onOpenSound: (id: string) => void
}

/**
 * Composition 4: a row of blocks the child fills with sounds (a card's "+", a drag, or tap a block and then a card),
 * with volume down / up and play at the top right.
 */
export function WordBuilder({ manifest, lang, slots, onSlots, armed, onArmed, volume, onVolume, onPlay, onOpenSound }: WordBuilderProps) {
  const [over, setOver] = useState<number | null>(null)
  /** Reverse Word Builder: the typed word, and what it turned into (its sounds, or why not). */
  const [query, setQuery] = useState('')
  const [found, setFound] = useState<{ word: string; sounds: WordSound[] } | { error: string } | null>(null)
  const soundById = new Map(manifest.sounds.map((s) => [s.id, s]))
  const filled = slots.filter((s): s is string => !!s)

  // The row scrolls sideways (visible scrollbar, wheel, touch swipe) once it holds more blocks than fit.
  const rowRef = useRef<HTMLDivElement>(null)
  const toEnd = useRef(false)
  useLayoutEffect(() => {
    const el = rowRef.current
    if (!el || !toEnd.current) return
    toEnd.current = false
    // show the block just added; next frame, or the browser drops a smooth scroll started during this layout
    const id = requestAnimationFrame(() => el.scrollTo({ left: el.scrollWidth, behavior: 'smooth' }))
    return () => cancelAnimationFrame(id)
  }, [slots.length])
  // keep the block that waits for a card tap in view
  useEffect(() => {
    if (armed === null) return
    const b = rowRef.current?.children[armed] as HTMLElement | undefined
    b?.scrollIntoView({ inline: 'nearest', block: 'nearest', behavior: 'smooth' })
  }, [armed])
  // bring a block that was just filled into view (sideways only, so the page itself never jumps)
  const prevSlots = useRef(slots)
  useEffect(() => {
    const i = slots.findIndex((s, n) => s && s !== prevSlots.current[n])
    prevSlots.current = slots
    const el = rowRef.current
    const b = el?.children[i]
    if (!el || !b) return
    const row = el.getBoundingClientRect()
    const r = b.getBoundingClientRect()
    if (r.right > row.right) el.scrollBy({ left: r.right - row.right + 8, behavior: 'smooth' })
    else if (r.left < row.left) el.scrollBy({ left: r.left - row.left - 8, behavior: 'smooth' })
  }, [slots])
  /** While a card is dragged near either end of the row, scroll so the hidden blocks can be reached. */
  function edgeScroll(e: DragEvent<HTMLDivElement>) {
    const el = rowRef.current
    if (!el || el.scrollWidth <= el.clientWidth) return
    const r = el.getBoundingClientRect()
    const zone = Math.min(56, r.width / 4)
    if (e.clientX < r.left + zone) el.scrollLeft -= 12
    else if (e.clientX > r.right - zone) el.scrollLeft += 12
  }
  /** A mouse wheel scrolls vertically; turn it sideways over the row so a desktop mouse can scroll the blocks too. */
  function onWheel(e: WheelEvent<HTMLDivElement>) {
    const el = rowRef.current
    if (!el || el.scrollWidth <= el.clientWidth || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return
    el.scrollLeft += e.deltaY
  }

  function setSlot(i: number, id: string | null) {
    const next = slots.slice()
    next[i] = id
    onSlots(next)
  }
  function onDrop(e: DragEvent<HTMLButtonElement>, i: number) {
    e.preventDefault()
    setOver(null)
    const id = e.dataTransfer.getData(CARD_DRAG_TYPE) || e.dataTransfer.getData('text/plain') || cardDrag.id
    if (id && soundById.has(id)) {
      setSlot(i, id)
      onArmed(null)
    }
  }
  function onDragOver(e: DragEvent<HTMLButtonElement>, i: number) {
    e.preventDefault()
    e.dataTransfer.dropEffect = 'copy'
    if (over !== i) setOver(i)
  }
  function tapSlot(i: number) {
    if (slots[i]) {
      setSlot(i, null)       // tap a filled block to take the sound out again
      onArmed(null)
    } else onArmed(armed === i ? null : i)
  }
  function addBlock() {
    if (slots.length < MAX_BLOCKS) {
      toEnd.current = true
      onSlots([...slots, null])
    }
  }
  function removeBlock() {
    if (slots.length <= MIN_BLOCKS) return
    onSlots(slots.slice(0, -1))
    if (armed !== null && armed >= slots.length - 1) onArmed(null)
  }
  /** Type "cat" → its sounds k æ t go into the blocks (a sound with no card yet leaves its block empty), ready to Play. */
  function onFind(e: FormEvent) {
    e.preventDefault()
    const word = query.trim()
    if (!word) return
    // the banned list comes first: such a word is never looked up, shown or said (and not repeated back)
    if (isBanned(word)) {
      setQuery('')
      return setFound({ error: t('wbBlocked', lang) })
    }
    const sounds = findSounds(word, manifest.sounds)
    if (!sounds) return setFound({ error: t('wbNoWord', lang, { word }) })
    if (sounds.length > MAX_BLOCKS) return setFound({ error: t('wbTooLong', lang, { word }) })
    setFound({ word, sounds })
    onSlots(sounds.map((x) => x.id))
    onArmed(null)
  }
  const missing = found && 'sounds' in found ? [...new Set(found.sounds.filter((x) => !x.id).map((x) => `/${x.ipa}/`))] : []

  const level = Math.round(volume / VOLUME_STEP)
  const steps = Math.round(1 / VOLUME_STEP)

  return (
    <section className="no-select flex flex-col gap-3 panel rounded-panel p-4" aria-label={t('wordBuilder', lang)}>
      <div className="flex items-center gap-2">
        <SectionTitle icon={<BlocksIcon className="h-5 w-5" />} tone="sun">
          {t('wordBuilder', lang)}
        </SectionTitle>
        <div className="ml-auto flex items-center gap-1.5">
          <SmallButton label={t('quieter', lang)} onClick={() => onVolume(-VOLUME_STEP)} disabled={volume <= 0}>
            <VolumeDownIcon className="h-6 w-6" />
          </SmallButton>
          <div className="flex h-5 items-end gap-[3px] px-1" aria-label={`${Math.round(volume * 100)}%`} role="img">
            {Array.from({ length: steps }, (_, i) => (
              <span key={i} className={`block w-1.5 rounded-full ${i < level ? 'bg-ink' : 'bg-ink/15'}`} style={{ height: `${8 + i * 3}px` }} />
            ))}
          </div>
          <SmallButton label={t('louder', lang)} onClick={() => onVolume(VOLUME_STEP)} disabled={volume >= 1}>
            <VolumeUpIcon className="h-6 w-6" />
          </SmallButton>
          <button
            type="button"
            aria-label={t('play', lang)}
            title={filled.length ? t('play', lang) : t('wbEmpty', lang)}
            aria-disabled={!filled.length}
            onClick={() => {
              if (filled.length) onPlay()
            }}
            className={`ml-1 flex h-12 w-12 items-center justify-center rounded-full shadow-raise transition-[transform,background-color] hover:-translate-y-px active:translate-y-[2px] active:shadow-none ${filled.length ? 'bg-accent text-on-accent' : 'bg-ink/20 text-canvas'}`}
          >
            <PlayIcon className="ml-0.5 h-7 w-7" />
          </button>
        </div>
      </div>

      <div className="flex items-center gap-2">
        <div
          ref={rowRef}
          onDragOver={edgeScroll}
          onWheel={onWheel}
          className="wb-scroll flex min-w-0 flex-1 gap-2 overflow-x-auto px-0.5 pb-2.5 pt-1"
          role="group"
          aria-label={t('wordBuilder', lang)}
        >
          {slots.map((id, i) => {
            const s = id ? soundById.get(id) : undefined
            const c = s ? palette[s.color] : null
            const isArmed = armed === i
            // while a card hovers over this block, preview its figure
            const preview = over === i && cardDrag.id ? soundById.get(cardDrag.id) : undefined
            const shown = s ?? preview
            return (
              <button
                key={i}
                type="button"
                aria-label={s ? t('blockWith', lang, { n: i + 1, sound: cardLabel(s) }) : t('emptyBlock', lang, { n: i + 1 })}
                aria-pressed={isArmed}
                onClick={() => tapSlot(i)}
                onDragOver={(e) => onDragOver(e, i)}
                onDragLeave={() => setOver((o) => (o === i ? null : o))}
                onDrop={(e) => onDrop(e, i)}
                className={[
                  'relative flex h-[88px] w-16 shrink-0 flex-col items-center justify-center gap-1 rounded-2xl font-bold transition-all sm:h-24 sm:w-[76px]',
                  s && c ? `${c.bg} ${c.ink} shadow-[0_5px_0_0_var(--edge)] ring-1 ring-white/50 dark:ring-white/10` : 'border-[3px] border-dashed border-ink/20 bg-sunk text-ink/30',
                  isArmed ? 'animate-pulse scale-105 border-ink/60 ring-4 ring-ink/20' : '',
                  over === i ? 'scale-105 ring-4 ring-mint-ink/50' : '',
                ].join(' ')}
                style={c ? { ['--edge' as string]: c.edgeVar } : undefined}
              >
                {/* block number, so "block 2" means something to a child */}
                <span className={`pointer-events-none absolute left-1.5 top-1 text-[10px] font-black tabular-nums ${s ? 'opacity-60' : 'opacity-70'}`} aria-hidden="true">
                  {i + 1}
                </span>
                {shown ? (
                  <span className={`pointer-events-none flex flex-col items-center gap-1 ${s ? '' : 'opacity-50'}`} aria-hidden={!s}>
                    {shown.figure ? (
                      <img src={asset(shown.figure)} alt="" draggable={false} className="h-10 w-10 rounded-xl bg-white object-cover shadow-sm sm:h-12 sm:w-12" />
                    ) : null}
                    <span className={`font-ipa text-base leading-none sm:text-lg ${s ? '' : 'text-ink/60'}`}>{cardLabel(shown)}</span>
                  </span>
                ) : (
                  <span className="pointer-events-none text-2xl font-black">{isArmed ? '?' : '+'}</span>
                )}
              </button>
            )
          })}
        </div>
        <div className="flex flex-col gap-1">
          <SmallButton label={t('addBlock', lang)} onClick={addBlock} disabled={slots.length >= MAX_BLOCKS}>
            <PlusIcon className="h-5 w-5" />
          </SmallButton>
          <SmallButton label={t('removeBlock', lang)} onClick={removeBlock} disabled={slots.length <= MIN_BLOCKS}>
            <MinusIcon className="h-5 w-5" />
          </SmallButton>
        </div>
      </div>

      {/* Reverse Word Builder (for a teacher): type a word, see the sounds that make it */}
      <form
        onSubmit={onFind}
        role="search"
        className="group flex items-center gap-1 rounded-full bg-sunk p-1 pl-3.5 ring-1 ring-line transition-shadow focus-within:ring-2 focus-within:ring-accent/60"
      >
        <SearchIcon className="h-5 w-5 shrink-0 text-muted transition-colors group-focus-within:text-ink" />
        <input
          type="text"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value)
            setFound(null)
          }}
          placeholder={t('wbFind', lang)}
          aria-label={t('wbFind', lang)}
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          maxLength={24}
          enterKeyHint="search"
          className="min-w-0 flex-1 truncate bg-transparent px-1.5 py-2 text-base font-semibold text-ink placeholder:font-medium placeholder:text-muted focus:outline-none"
        />
        {query && (
          <button
            type="button"
            aria-label={t('wbClear', lang)}
            title={t('wbClear', lang)}
            onClick={() => {
              setQuery('')
              setFound(null)
            }}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-muted transition-colors hover:bg-ink/10 hover:text-ink"
          >
            <CloseIcon className="h-4 w-4" />
          </button>
        )}
        <button
          type="submit"
          disabled={!query.trim()}
          aria-label={t('wbFindGo', lang)}
          className="flex h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full bg-accent px-3 text-sm font-bold text-on-accent shadow-raise transition-[transform,background-color,box-shadow] hover:-translate-y-px hover:bg-accent-hover active:translate-y-[1px] active:shadow-none disabled:bg-ink/10 disabled:text-ink/40 disabled:shadow-none disabled:hover:translate-y-0 sm:px-4"
        >
          <span className="hidden sm:inline">{t('wbFindGo', lang)}</span>
          <ArrowRightIcon className="h-5 w-5" />
        </button>
      </form>
      {found && (
        <div className="flex flex-col gap-1.5" role="status">
          {'error' in found ? (
            <p className="text-sm font-semibold text-muted">{found.error}</p>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="mr-1 text-lg font-black text-ink">{found.word}</span>
                <span className="text-muted" aria-hidden="true">=</span>
                {found.sounds.map((x, i) => {
                  const card = x.id ? soundById.get(x.id) : undefined
                  const c = card ? palette[card.color] : null
                  // a sound on the chart is a button: tap it to practise that sound
                  return card && c ? (
                    <button
                      key={i}
                      type="button"
                      onClick={() => onOpenSound(card.id)}
                      aria-label={t('wbPracticeSound', lang, { sound: cardLabel(card) })}
                      title={t('wbPracticeSound', lang, { sound: cardLabel(card) })}
                      className={`font-ipa rounded-xl px-2.5 py-1 text-base font-bold leading-none shadow-[0_3px_0_0_var(--edge)] ring-1 ring-white/50 transition-transform hover:-translate-y-0.5 active:translate-y-[2px] active:shadow-none dark:ring-white/10 ${c.bg} ${c.ink}`}
                      style={{ ['--edge' as string]: c.edgeVar }}
                    >
                      {cardLabel(card)}
                    </button>
                  ) : (
                    <span key={i} className="font-ipa rounded-xl border-2 border-dashed border-ink/25 px-2.5 py-1 text-base font-bold leading-none text-ink/45">
                      {x.ipa}
                    </span>
                  )
                })}
              </div>
              {found.sounds.some((x) => x.id) && <p className="text-xs font-semibold text-muted">{t('wbTapChip', lang)}</p>}
              {missing.length > 0 && <p className="text-xs font-semibold text-muted">{t('wbMissing', lang, { sounds: missing.join(' ') })}</p>}
            </>
          )}
        </div>
      )}

      {/* mt-auto: when the panel is stretched to line up with the Sounds panel, the hint sits at its bottom */}
      <p className="mt-auto text-xs font-medium text-muted">{t('wbHint', lang)}</p>
    </section>
  )
}

function SmallButton({ label, onClick, disabled, children }: { label: string; onClick: () => void; disabled?: boolean; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className="flex h-10 w-10 items-center justify-center rounded-full bg-panel-strong text-ink shadow-raise ring-1 ring-line transition-[transform,box-shadow] hover:-translate-y-px active:translate-y-[2px] active:shadow-none disabled:opacity-35 disabled:hover:translate-y-0 disabled:active:translate-y-0"
    >
      {children}
    </button>
  )
}
