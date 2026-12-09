'use client'

/**
 * Contextual action bar for multi-select lists.
 *
 *   Desktop (md+): a dark capsule floats up at the bottom centre with the
 *   rolling count and the actions. Esc clears, ⌘/Ctrl+A selects every row.
 *
 *   Phone: selection starts with a long-press on a row (useLongPress via
 *   SelectableRow). The same dark capsule covers the floating tab bar: the
 *   first row has ✕, the count and «انتخاب همه», the second the actions.
 *   The Android back button leaves selection mode.
 *
 * Pair it with `useSelection(ids)`; rows use <SelectableRow> and
 * <SelectCheckbox>.
 */

import { type MouseEvent, type PointerEvent, type ReactNode, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { Loader2, X } from '@/components/ui/icons'
import { RollingNumber } from '@/components/ui/rolling-number'
import { haptic } from '@/lib/haptics'
import { useLongPress } from '@/lib/hooks/use-long-press'
import { DESKTOP_QUERY, useMediaQuery } from '@/lib/hooks/use-media-query'
import type { Selection } from '@/lib/hooks/use-selection'
import { holdSelectionEntry } from '@/lib/selection-history'
import { EASE } from '@/lib/motion'
import { cn } from '@/lib/utils'

export interface SelectionAction {
  key: string
  label: string
  /** Shorter label for the phone bar (defaults to `label`). */
  shortLabel?: string
  icon: ReactNode
  tone?: 'default' | 'danger'
  disabled?: boolean
  busy?: boolean
  onSelect: () => void
}

function typingInto(target: EventTarget | null) {
  if (!(target instanceof HTMLElement)) return false
  return Boolean(target.closest('input, textarea, select, [contenteditable="true"]'))
}

export function SelectionBar({
  selection,
  actions,
  fa,
  noun,
}: {
  selection: Selection
  actions: SelectionAction[]
  fa: boolean
  /** Phone capsule: «۳ گفتگو» instead of «۳ انتخاب‌شده». */
  noun?: string
}) {
  const isDesktop = useMediaQuery(DESKTOP_QUERY)
  const reduceMotion = useReducedMotion()
  const [mounted, setMounted] = useState(false)
  useEffect(() => setMounted(true), [])
  const active = selection.size > 0
  const locale = fa ? 'fa-IR' : 'en-US'
  const selectionRef = useRef(selection)
  selectionRef.current = selection

  useEffect(() => {
    if (!active) return
    const onKey = (event: KeyboardEvent) => {
      if (typingInto(event.target)) return
      if (document.querySelector('[role="dialog"][aria-modal="true"], [role="menu"]')) return
      const current = selectionRef.current
      if (event.key === 'Escape') {
        event.preventDefault()
        current.clear()
        return
      }
      if ((event.metaKey || event.ctrlKey) && event.code === 'KeyA') {
        event.preventDefault()
        current.selectAll()
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [active])

  // Phone: selection mode owns one history entry, so the Android back
  // button (and the back gesture) leaves selection mode instead of the page.
  // With a sheet or dialog open over the bar, back closes that first.
  const backArmed = active && !isDesktop
  useEffect(() => {
    if (!backArmed) return
    // Cleared from the bar (✕, an action, Esc), the release drops the entry.
    return holdSelectionEntry(() => {
      if (document.querySelector('[role="dialog"][aria-modal="true"]')) {
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
        return 'stay'
      }
      selectionRef.current.clear()
    })
  }, [backArmed])

  if (!mounted) return null

  const enter = reduceMotion ? { opacity: 0 } : { opacity: 0, y: 24 }
  const label = fa ? 'کارهای ردیف‌های انتخاب‌شده' : 'Actions for the selected rows'
  const clearButton = (
    <button
      type="button"
      onClick={selection.clear}
      aria-label={fa ? 'لغو انتخاب' : 'Clear selection'}
      title={fa ? 'لغو انتخاب · Esc' : 'Clear selection · Esc'}
      className="grid h-9 w-9 shrink-0 place-items-center rounded-btn transition-colors hover:bg-snow/[0.12] active:bg-snow/[0.18] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-snow/60"
    >
      <X className="h-[18px] w-[18px]" aria-hidden />
    </button>
  )
  // The count's box is centred with the label (RollingNumber sits at the
  // bottom of its line box when left inline).
  const count = (withNoun: boolean) => (
    <span className="flex items-center gap-1.5 px-1.5 text-[13px] font-bold leading-5" aria-live="polite">
      <RollingNumber value={selection.size} locale={locale} className="inline-flex items-center" />
      <span>{withNoun && noun ? noun : fa ? 'انتخاب‌شده' : 'selected'}</span>
    </span>
  )
  const actionButton = (action: SelectionAction, phone: boolean) => (
    <button
      key={action.key}
      type="button"
      disabled={action.disabled || action.busy}
      onClick={action.onSelect}
      className={cn(
        'inline-flex items-center justify-center gap-2 rounded-xl text-[13px] font-medium transition-colors hover:bg-snow/[0.12] active:bg-snow/[0.18] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-snow/60 disabled:opacity-40 [&_svg]:h-4 [&_svg]:w-4',
        phone ? 'min-h-11 flex-1 px-2' : 'h-9 px-3',
        action.tone === 'danger' && 'text-[#ffb4ab]',
      )}
    >
      {action.busy ? <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden /> : action.icon}
      {phone ? (action.shortLabel ?? action.label) : action.label}
    </button>
  )

  return createPortal(
    <AnimatePresence>
      {active && isDesktop && (
        <motion.div
          key="capsule"
          role="toolbar"
          aria-label={label}
          initial={{ ...enter, x: '-50%' }}
          animate={{ opacity: 1, y: 0, x: '-50%', transition: { duration: 0.3, ease: EASE.enter } }}
          exit={{ ...enter, x: '-50%', transition: { duration: 0.18, ease: EASE.exit } }}
          className="fixed bottom-6 left-1/2 z-[60] flex items-center gap-1 whitespace-nowrap rounded-card bg-[var(--toast-bg)] ring-1 ring-inset ring-[var(--toast-edge)] p-1.5 text-snow shadow-[0_18px_40px_-12px_rgba(0,0,0,0.45)]"
        >
          {clearButton}
          {count(false)}
          <span aria-hidden className="mx-1 h-5 w-px bg-snow/[0.16]" />
          {actions.map((action) => actionButton(action, false))}
        </motion.div>
      )}

      {active && !isDesktop && (
        // Phone: the same dark capsule, two rows, over the floating tab bar.
        <motion.div
          key="phone-bar"
          role="toolbar"
          aria-label={label}
          initial={enter}
          animate={{ opacity: 1, y: 0, transition: { duration: 0.3, ease: EASE.enter } }}
          exit={{ ...enter, transition: { duration: 0.18, ease: EASE.exit } }}
          className="fixed inset-x-3 z-[60] mx-auto max-w-lg select-none rounded-card bg-[var(--toast-bg)] ring-1 ring-inset ring-[var(--toast-edge)] p-1.5 text-snow shadow-[0_18px_40px_-12px_rgba(0,0,0,0.45)] [-webkit-user-select:none] [bottom:max(0.75rem,env(safe-area-inset-bottom))]"
        >
          <div className="flex items-center gap-1">
            {clearButton}
            {count(true)}
            <button
              type="button"
              onClick={() => {
                haptic('selection')
                if (selection.allSelected) selection.clear()
                else selection.selectAll()
              }}
              className="ms-auto min-h-9 rounded-btn px-3 text-[13px] font-medium text-snow/75 transition-colors active:bg-snow/[0.12]"
            >
              {selection.allSelected ? (fa ? 'هیچ‌کدام' : 'None') : fa ? 'انتخاب همه' : 'Select all'}
            </button>
          </div>
          <div className="mt-1 flex gap-1 border-t border-snow/[0.1] pt-1">
            {actions.map((action) => actionButton(action, true))}
          </div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  )
}

/**
 * Wraps one list row. A touch long-press selects it (and starts selection
 * mode); while anything is selected, tapping the row toggles it instead of
 * opening it. Exposes `data-selected` / `data-holding` for styling.
 */
export function SelectableRow({
  selection,
  id,
  className,
  children,
  enabled = true,
  as: Tag = 'div',
}: {
  selection: Selection
  id: string
  className?: string
  children: ReactNode
  enabled?: boolean
  as?: 'div' | 'li' | 'article'
}) {
  const press = useLongPress(() => selection.toggle(id, { value: true }), { enabled })
  const selected = selection.isSelected(id)
  const active = selection.size > 0
  return (
    <Tag
      {...press.handlers}
      onPointerDown={(event: PointerEvent<HTMLElement>) => {
        // React bubbles events from portals (a ⋯ menu, a stage sheet) through
        // the row; only presses on the row itself count.
        if (!event.currentTarget.contains(event.target as Node)) return
        press.handlers.onPointerDown(event)
      }}
      onClickCapture={(event: MouseEvent<HTMLElement>) => {
        if (!event.currentTarget.contains(event.target as Node)) return
        press.handlers.onClickCapture(event)
        if (event.defaultPrevented || !enabled || !active) return
        // With a mouse or keyboard, the row's own controls (⋯, stage, switch)
        // keep working in selection mode; a touch anywhere toggles the row.
        const pointer = (event.nativeEvent as globalThis.PointerEvent).pointerType
        const touch = pointer === 'touch' || pointer === 'pen'
        if (!touch && (event.target as HTMLElement).closest?.('[data-select-ignore]')) return
        // In selection mode a tap anywhere else on the row toggles it.
        event.preventDefault()
        event.stopPropagation()
        haptic('selection')
        selection.toggle(id, { range: event.shiftKey })
      }}
      aria-selected={active ? selected : undefined}
      data-selected={selected || undefined}
      data-holding={press.holding || undefined}
      data-selecting={active || undefined}
      className={cn(
        'ui-selectable group/select relative transition-[transform,background-color] duration-press data-[holding]:scale-[0.985] data-[holding]:duration-[420ms] data-[holding]:ease-linear data-[selected]:bg-black/[0.035]',
        className,
      )}
    >
      {children}
    </Tag>
  )
}

/**
 * The row's checkbox. Desktop: shows on row hover (and always once anything is
 * selected); Shift+click selects a range. Phone: a round check that slides in
 * only in selection mode.
 */
export function SelectCheckbox({
  selection,
  id,
  label,
  className,
}: {
  selection: Selection
  id: string
  label: string
  className?: string
}) {
  const checked = selection.isSelected(id)
  const active = selection.size > 0
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      aria-label={label}
      onClick={(event) => {
        event.preventDefault()
        event.stopPropagation()
        selection.toggle(id, { range: event.shiftKey })
      }}
      onMouseDown={(event) => {
        if (event.shiftKey) event.preventDefault()
      }}
      className={cn(
        'grid shrink-0 place-items-center border-[1.5px] text-white transition-[opacity,background-color,border-color,transform] duration-press focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]',
        'h-6 w-6 rounded-full md:h-[18px] md:w-[18px] md:rounded-md',
        checked ? 'border-[var(--text-primary)] bg-[var(--text-primary)]' : 'border-black/30 bg-white',
        active ? 'opacity-100' : 'max-md:hidden md:opacity-0 md:group-hover/select:opacity-100',
        className,
      )}
    >
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" aria-hidden className="h-3.5 w-3.5 md:h-3 md:w-3">
        <path
          d="M5 12.5 10 17.5 19 7"
          strokeDasharray={24}
          strokeDashoffset={checked ? 0 : 24}
          style={{ transition: 'stroke-dashoffset 200ms cubic-bezier(0.23,1,0.32,1)' }}
        />
      </svg>
    </button>
  )
}

/** Header checkbox: none / some (mixed) / all. */
export function SelectAllCheckbox({ selection, label, className }: { selection: Selection; label: string; className?: string }) {
  const state = selection.allSelected ? 'true' : selection.size > 0 ? 'mixed' : 'false'
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={state}
      aria-label={label}
      onClick={() => (selection.allSelected ? selection.clear() : selection.selectAll())}
      className={cn(
        'grid h-[18px] w-[18px] shrink-0 place-items-center rounded-md border-[1.5px] text-white transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]',
        state === 'false' ? 'border-black/30 bg-white' : 'border-[var(--text-primary)] bg-[var(--text-primary)]',
        className,
      )}
    >
      {state === 'mixed' ? (
        <span aria-hidden className="h-0.5 w-2 rounded-full bg-white" />
      ) : (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" aria-hidden className="h-3 w-3">
          <path d="M5 12.5 10 17.5 19 7" strokeDasharray={24} strokeDashoffset={state === 'true' ? 0 : 24} style={{ transition: 'stroke-dashoffset 200ms cubic-bezier(0.23,1,0.32,1)' }} />
        </svg>
      )}
    </button>
  )
}
