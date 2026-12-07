'use client'

import { useEffect, useId, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { animate, motion, useIsPresent, useMotionValue, useReducedMotion, useTransform } from 'framer-motion'
import { X } from '@/components/ui/icons'
import { ActionSheet } from '@/components/ui/action-sheet'
import { DURATION, EASE, SHEET_DRAG_OUT, SHEET_IN, SHEET_OUT, SHEET_SNAP } from '@/lib/motion'
import { useSheetLayerState } from '@/lib/sheet-stack'
import { cn } from '@/lib/utils'

/**
 * Edge sheet for long editors: a drawer on the inline-end edge on desktop and,
 * on phones, the iOS page sheet: almost full height, the page behind blurs
 * and dims like every other sheet, and the header drags down to dismiss.
 * With `dirty`, every way of closing asks first («دور انداختن تغییرات»). Portalled to <body> so dashboard
 * page transforms can never capture its `position: fixed` (see DialogShell).
 * Header and footer stay pinned; only the body scrolls.
 *
 * Motion: 320ms in from its edge, 200ms back out to the same edge. The exit
 * plays when the caller wraps the conditional render in <AnimatePresence>.
 * On phones it always rises from the bottom edge and leaves the same way,
 * floating create button or not.
 */
export function SideSheet({
  title,
  subtitle,
  onClose,
  children,
  footer,
  closeLabel = 'بستن',
  className,
  icon,
  badge,
  dirty = false,
  discardCopy,
  fit = false,
}: {
  title: string
  subtitle?: string
  onClose: () => void
  children: ReactNode
  footer?: ReactNode
  closeLabel?: string
  className?: string
  /** A mark before the title — what this sheet is about, at a glance. */
  icon?: ReactNode
  /** A state chip beside the title. */
  badge?: ReactNode
  /** Unsaved changes: closing asks before discarding them. */
  dirty?: boolean
  discardCopy?: { message: string; discard: string; keep: string }
  /** Phones: as tall as the content (up to the page-sheet height) instead of
   *  always near full height, for short sheets that would sit half empty. */
  fit?: boolean
}) {
  const panelRef = useRef<HTMLDivElement>(null)
  const onCloseRef = useRef(onClose)
  const titleId = useId()
  const reduceMotion = useReducedMotion()
  // False while <AnimatePresence> plays the exit: release the scroll lock,
  // keys and focus at once and stop catching clicks.
  const isPresent = useIsPresent()
  const [host, setHost] = useState<HTMLElement | null>(null)
  const [desktop, setDesktop] = useState(true)
  const [askDiscard, setAskDiscard] = useState(false)
  const dirtyRef = useRef(dirty)
  dirtyRef.current = dirty
  const dragY = useMotionValue(0)
  // Stacked sheets: step back while the discard prompt (or any sheet) is on top.
  // `stacked`: this sheet rose over another one (a customer's bottom sheet):
  // it sits above that layer, and the sheet below steps back.
  const { covered, stacked } = useSheetLayerState(isPresent)
  const stackDepth = useMotionValue(0)
  const stackScale = useTransform(stackDepth, [0, 1], [1, 0.94])
  useEffect(() => {
    animate(stackDepth, covered ? 1 : 0, reduceMotion ? { duration: 0 } : { type: 'spring', stiffness: 380, damping: 36, mass: 0.9 })
  }, [covered, reduceMotion, stackDepth])
  const drag = useRef<{ y: number; x: number; lastY: number; lastT: number; v: number; on: boolean } | null>(null)
  const [draggedOut, setDraggedOut] = useState(false)
  const requestClose = useRef<(byDrag?: boolean) => void>(() => {})
  requestClose.current = (byDrag = false) => {
    if (dirtyRef.current) {
      animate(dragY, 0, reduceMotion ? { duration: 0 } : SHEET_SNAP)
      setAskDiscard(true)
      return
    }
    if (byDrag) setDraggedOut(true)
    onCloseRef.current()
  }
  const close = () => requestClose.current()

  useEffect(() => {
    setHost(document.body)
    const query = window.matchMedia('(min-width: 768px)')
    const sync = () => setDesktop(query.matches)
    sync()
    query.addEventListener('change', sync)
    return () => query.removeEventListener('change', sync)
  }, [])

  useEffect(() => {
    onCloseRef.current = onClose
  }, [onClose])

  useEffect(() => {
    if (!host || !isPresent) return
    const panel = panelRef.current
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const focusables = () => Array.from(panel?.querySelectorAll<HTMLElement>(
      'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])',
    ) ?? [])
    const preferred = panel?.querySelector<HTMLElement>('[data-sheet-initial-focus]')
    ;(preferred ?? panel)?.focus({ preventScroll: true })

    const handler = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        // Let open popovers (date picker, selects, the discard sheet) consume Escape first.
        if (event.defaultPrevented) return
        const modals = Array.from(document.querySelectorAll<HTMLElement>('[role="dialog"][aria-modal="true"]'))
        if (modals.at(-1) !== panel) return
        event.preventDefault()
        requestClose.current()
        return
      }
      if (event.key !== 'Tab') return
      const items = focusables()
      if (!items.length) return
      const first = items[0]
      const last = items[items.length - 1]
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }
    window.addEventListener('keydown', handler)
    return () => {
      document.body.style.overflow = previousOverflow
      window.removeEventListener('keydown', handler)
      previousFocus?.focus({ preventScroll: true })
    }
  }, [host, isPresent])

  if (!host) return null

  function onHeaderPointerDown(event: ReactPointerEvent<HTMLElement>) {
    if (desktop || event.button !== 0) return
    if ((event.target as HTMLElement).closest('a, button, input, select, textarea')) return
    drag.current = { y: event.clientY, x: event.clientX, lastY: event.clientY, lastT: performance.now(), v: 0, on: false }
  }
  function onHeaderPointerMove(event: ReactPointerEvent<HTMLElement>) {
    const state = drag.current
    if (!state) return
    const dy = event.clientY - state.y
    if (!state.on) {
      if (Math.abs(dy) < 6 || Math.abs(dy) < Math.abs(event.clientX - state.x)) return
      state.on = true
      state.y = event.clientY
      event.currentTarget.setPointerCapture(event.pointerId)
    }
    const offset = event.clientY - state.y
    const now = performance.now()
    state.v = ((event.clientY - state.lastY) / Math.max(1, now - state.lastT)) * 1000
    state.lastY = event.clientY
    state.lastT = now
    dragY.set(offset >= 0 ? offset : -Math.min(20, Math.sqrt(-offset) * 2))
  }
  function onHeaderPointerUp() {
    const state = drag.current
    drag.current = null
    if (!state?.on) return
    const offset = dragY.get()
    if (offset > 140 || (state.v > 600 && offset > 0)) requestClose.current(true)
    else animate(dragY, 0, reduceMotion ? { duration: 0 } : SHEET_SNAP)
  }

  const rtl = typeof document !== 'undefined' && document.documentElement.dir === 'rtl'
  // Inline-end edge: left in RTL, right in LTR.
  const offscreen = desktop ? { x: rtl ? '-104%' : '104%', y: 0 } : { x: 0, y: '100%' }
  const enter = reduceMotion
    ? { duration: 0 }
    : desktop
      ? { duration: DURATION.sheetIn, ease: EASE.enter }
      : SHEET_IN
  const leave = reduceMotion ? { duration: 0 } : draggedOut ? SHEET_DRAG_OUT : SHEET_OUT

  return createPortal(
    <>
    <motion.div
      // Same scrim as every other sheet: the page behind blurs and dims. The
      // blur sits on this element itself, so its own fade keeps it intact.
      className={cn('fixed inset-0 bg-scrim/40', stacked ? 'z-[110]' : 'sheet-scrim-blur z-[70]')}
      initial={reduceMotion ? false : { opacity: 0 }}
      animate={{ opacity: 1, transition: enter }}
      exit={{ opacity: 0, transition: leave }}
      inert={!isPresent || undefined}
      style={isPresent ? undefined : { pointerEvents: 'none' }}
      onMouseDown={(event) => { if (isPresent && event.target === event.currentTarget) close() }}
    >
      <motion.div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className={cn(
          'fixed flex flex-col bg-white shadow-[var(--elev-2)] outline-none',
          'inset-x-0 bottom-0 rounded-t-control',
          // Over another sheet it rises a little lower, so the one behind
          // (stepping back to 94%) keeps its top edge in view: two sheets.
          fit
            ? stacked
              ? 'max-h-[calc(100dvh_-_max(8rem,calc(env(safe-area-inset-top)_+_6rem)))] md:max-h-none'
              : 'max-h-[calc(100dvh_-_max(3rem,calc(env(safe-area-inset-top)_+_1.25rem)))] md:max-h-none'
            : stacked ? 'top-[max(8rem,calc(env(safe-area-inset-top)+6rem))]' : 'top-[max(3rem,calc(env(safe-area-inset-top)+1.25rem))]',
          'md:inset-y-3 md:end-3 md:start-auto md:top-3 md:w-[min(40rem,calc(100vw-1.5rem))] md:rounded-sheet',
          className,
        )}
        style={desktop ? undefined : { y: dragY, scale: stackScale, transformOrigin: '50% 100%' }}
        initial={reduceMotion ? false : offscreen}
        animate={{ x: 0, y: 0, transition: enter }}
        exit={{ ...offscreen, transition: leave }}
      >
        <header
          onPointerDown={onHeaderPointerDown}
          onPointerMove={onHeaderPointerMove}
          onPointerUp={onHeaderPointerUp}
          onPointerCancel={onHeaderPointerUp}
          className="relative flex shrink-0 touch-none select-none items-start justify-between gap-4 border-b border-[var(--border-subtle)] px-5 pb-4 pt-6 md:touch-auto md:select-auto md:pt-5"
        >
          <span aria-hidden className="absolute start-1/2 top-2 h-1.5 w-11 -translate-x-1/2 rounded-full bg-black/15 rtl:translate-x-1/2 md:hidden" />
          <div className="flex min-w-0 items-center gap-3">
            {icon}
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                <h2 id={titleId} className="ui-h2">{title}</h2>
                {badge}
              </div>
              {subtitle ? <p className="ui-caption mt-0.5"><bdi>{subtitle}</bdi></p> : null}
            </div>
          </div>
          <button
            type="button"
            onClick={close}
            aria-label={closeLabel}
            className="grid h-11 w-11 shrink-0 place-items-center rounded-btn border border-[var(--border-default)] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
          >
            <X className="h-4 w-4" />
          </button>
        </header>
        <div className={cn('min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-5', fit && !footer && '[padding-bottom:max(1.25rem,calc(env(safe-area-inset-bottom)_+_0.75rem))] md:pb-5')}>{children}</div>
        {footer ? (
          <footer className="shrink-0 border-t border-[var(--border-subtle)] bg-white/95 px-5 py-3.5 [padding-bottom:max(0.875rem,env(safe-area-inset-bottom))] backdrop-blur md:rounded-b-sheet">
            {footer}
          </footer>
        ) : null}
      </motion.div>
    </motion.div>
    <ActionSheet
      open={askDiscard && isPresent}
      onClose={() => setAskDiscard(false)}
      message={discardCopy?.message ?? (rtl ? 'تغییرات این فرم هنوز ذخیره نشده است.' : 'Your changes are not saved yet.')}
      cancelLabel={discardCopy?.keep ?? (rtl ? 'ادامه ویرایش' : 'Keep editing')}
      actions={[
        {
          key: 'discard',
          label: discardCopy?.discard ?? (rtl ? 'دور انداختن تغییرات' : 'Discard changes'),
          tone: 'danger',
          onSelect: () => onCloseRef.current(),
        },
      ]}
    />
    </>,
    host,
  )
}
