'use client'

import {
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react'
import { createPortal, flushSync } from 'react-dom'
import { AnimatePresence, animate, motion, useMotionValue, useReducedMotion, useTransform } from 'framer-motion'
import { X } from '@/components/ui/icons'
import { ActionSheet } from '@/components/ui/action-sheet'
import { DURATION, EASE, SHEET_DRAG_OUT, SHEET_IN, SHEET_OUT, SHEET_SNAP } from '@/lib/motion'
import { useSheetLayerState } from '@/lib/sheet-stack'
import { cn } from '@/lib/utils'
import { useKeyboardFit } from '@/lib/hooks/use-keyboard-fit'

const frameVariants = {
  hidden: {},
  visible: {
    transition: { when: 'beforeChildren' as const },
  },
  exit: {
    transition: { when: 'afterChildren' as const },
  },
}

const detailSheetVariants = {
  hidden: {
    y: '100%',
  },
  visible: {
    y: 0,
    transition: SHEET_IN,
  },
  exit: {
    y: '100%',
    transition: SHEET_OUT,
  },
}

const draggedDetailSheetVariants = {
  ...detailSheetVariants,
  exit: { ...detailSheetVariants.exit, transition: SHEET_DRAG_OUT },
}

const reducedDetailSheetVariants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: { duration: 0.14, ease: 'easeOut' as const },
  },
  exit: {
    opacity: 0,
    transition: { duration: 0.1, ease: 'easeIn' as const },
  },
}

const desktopDialogVariants = {
  hidden: { opacity: 0, scale: 0.97, y: 10 },
  visible: {
    opacity: 1,
    scale: 1,
    y: 0,
    transition: { duration: DURATION.modalIn, ease: EASE.enter },
  },
  exit: {
    opacity: 0,
    scale: 0.985,
    y: 6,
    transition: { duration: DURATION.modalOut, ease: EASE.exit },
  },
}

/**
 * Drag to dismiss (phone sheet only). Pulling the handle or header down — or
 * the content once it is scrolled to the top, like iOS sheets — moves the
 * sheet with the finger; letting go past a quarter of its height (at most
 * DISMISS_DISTANCE) or with a downward flick closes it, anything less springs
 * back. Upward pulls meet rubber-band resistance.
 */
const DISMISS_DISTANCE = 140
const DISMISS_VELOCITY = 600 // px/s
const DRAG_SLOP = 6

/** Stacked sheets: a sheet with another on top of it steps back to this scale. */
const STACKED_SCALE = 0.94
const STACK_SPRING = { type: 'spring' as const, stiffness: 380, damping: 36, mass: 0.9 }
/** Resize steps: an `auto` sheet springs to its new content height. */
const FIT_SPRING = { type: 'spring' as const, stiffness: 420, damping: 38, mass: 0.9 }

/**
 * Whether the touch began inside something already scrolled down: the content
 * itself or any scroller nested in it (e.g. a list that scrolls on its own
 * below a fixed search field). A pull-down there scrolls back up instead of
 * moving the sheet.
 */
function scrolledFromTop(target: EventTarget | null, content: HTMLElement | null) {
  if (!content) return false
  let node = target instanceof Element ? target : null
  // `!== 0`: iOS reports a negative scrollTop while a list bounces at its top;
  // grabbing the sheet then fights the bounce and the list stutters.
  while (node && node !== content) {
    if (node.scrollTop !== 0) return true
    node = node.parentElement
  }
  return content.scrollTop !== 0
}

function rubberBand(offset: number) {
  return offset >= 0 ? offset : -Math.min(24, Math.sqrt(-offset) * 2)
}

const FOCUSABLE_SELECTOR = [
  'button:not([disabled])',
  '[href]',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[contenteditable="true"]',
  '[tabindex]:not([tabindex="-1"])',
].join(', ')

export function MobileBottomSheet({
  open,
  title,
  description,
  closeLabel,
  children,
  footer,
  size = 'auto',
  motionPreset = 'default',
  mobileOnly = true,
  panelClassName,
  contentClassName,
  triggerRef,
  discardGuard,
  largeTitle = false,
  onClose,
}: {
  open: boolean
  title: string
  description?: string
  closeLabel: string
  children: ReactNode
  footer?: ReactNode
  /**
   * `page`: the page sheet for create/edit forms and detail views. Almost
   * full height; the page behind blurs and dims like every other sheet.
   */
  size?: 'auto' | 'large' | 'page'
  /**
   * Unsaved-changes guard: while `when` is true, every way of dismissing
   * (drag, backdrop, ✕, Esc) snaps back and asks first in an ActionSheet.
   */
  discardGuard?: { when: boolean; message: string; discardLabel: string; keepLabel: string }
  /**
   * Long scrolling sheets: the title starts large at the top of the content
   * and, as the content scrolls, fades into the compact header (iOS large title).
   */
  largeTitle?: boolean
  /** Use the stronger bottom-up transition only for drill-down detail views. */
  motionPreset?: 'default' | 'detail'
  /** Keep the sheet mobile-only, or turn it into a centered dialog on desktop. */
  mobileOnly?: boolean
  panelClassName?: string
  contentClassName?: string
  triggerRef?: { current: HTMLElement | null }
  onClose: () => void
}) {
  const reactId = useId()
  const titleId = `${reactId}-title`
  const descriptionId = `${reactId}-description`
  const panelRef = useRef<HTMLDivElement>(null)
  // Phones: the sheet's frame follows the visible viewport while the keyboard
  // is open, so the sheet sits above the keyboard with its header on screen
  // (.sheet-panel is capped to that space in globals.css).
  const overlayRef = useRef<HTMLDivElement>(null)
  const closeRef = useRef<HTMLButtonElement>(null)
  const onCloseRef = useRef(onClose)
  const [mounted, setMounted] = useState(false)
  useKeyboardFit(overlayRef, { active: open && mounted, page: false })
  const [isDesktopViewport, setIsDesktopViewport] = useState(false)
  const usesDesktopDialogMotion = !mobileOnly && isDesktopViewport
  const reduceMotion = useReducedMotion()
  const contentRef = useRef<HTMLDivElement>(null)
  const dragY = useMotionValue(0)
  // The slide-in drives this same value through strings ('100%' → 0).
  const overlayOpacity = useTransform(dragY, (value: number | string) => {
    const height = panelRef.current?.offsetHeight || 600
    const px = typeof value === 'number' ? value : (parseFloat(value) / 100) * height
    if (!Number.isFinite(px) || px <= 0) return 1
    return Math.max(0, 1 - px / height)
  })
  // The scrim fades on its own element, never on an ancestor: an ancestor's
  // opacity would cut its backdrop blur off from the page behind it.
  const scrimFade = useMotionValue(0)
  const scrimOpacity = useTransform(() => scrimFade.get() * overlayOpacity.get())
  // Stacked sheets: step back while another sheet is open on top of this one.
  const { covered, stacked } = useSheetLayerState(open)
  const stackDepth = useMotionValue(0)
  const stackScale = useTransform(stackDepth, [0, 1], [1, STACKED_SCALE])
  useEffect(() => {
    animate(stackDepth, covered ? 1 : 0, reduceMotion ? { duration: 0 } : STACK_SPRING)
  }, [covered, reduceMotion, stackDepth])

  // Scroll inside: the large title shrinks into the header.
  const scrollY = useMotionValue(0)
  const headerTitleOpacity = useTransform(scrollY, [28, 52], [0, 1])
  const headerRule = useTransform(scrollY, [36, 56], ['rgba(0,0,0,0)', 'rgba(0,0,0,0.07)'])
  const bigTitleOpacity = useTransform(scrollY, [0, 36], [1, 0])
  const bigTitleScale = useTransform(scrollY, [0, 52], [1, 0.94])

  // Resize steps: `auto` sheets follow their content height on a spring.
  // Phone sheet only: in the desktop dialog a scrollbar appearing mid-spring
  // would change the content width and retarget it.
  const fits = size === 'auto' && !usesDesktopDialogMotion
  const showLargeTitle = largeTitle && !usesDesktopDialogMotion
  const innerRef = useRef<HTMLDivElement>(null)
  const headerRef = useRef<HTMLDivElement>(null)
  const footerRef = useRef<HTMLDivElement>(null)
  const fitHeight = useMotionValue(0)
  const [fitActive, setFitActive] = useState(false)

  const dragRef = useRef<{ startY: number; startX: number; lastY: number; lastT: number; velocity: number; active: boolean; crossed: boolean } | null>(null)
  const dragEnabledRef = useRef(false)
  const touchTargetRef = useRef<EventTarget | null>(null)

  const [askDiscard, setAskDiscard] = useState(false)
  const guardRef = useRef(discardGuard)
  guardRef.current = discardGuard
  // Every dismiss path goes through here so the unsaved-changes guard holds.
  // A drag that closes the sheet leaves on SHEET_DRAG_OUT instead of SHEET_OUT.
  const [draggedOut, setDraggedOut] = useState(false)
  const requestCloseRef = useRef<(byDrag?: boolean) => void>(() => {})
  requestCloseRef.current = (byDrag = false) => {
    if (guardRef.current?.when) {
      animate(dragY, 0, reduceMotion ? { duration: 0 } : SHEET_SNAP)
      setAskDiscard(true)
      return
    }
    // Rendered before the close: the panel's AnimatePresence keeps the props of
    // its last render while it leaves.
    if (byDrag) flushSync(() => setDraggedOut(true))
    onClose()
  }
  const requestClose = () => requestCloseRef.current()
  onCloseRef.current = () => requestCloseRef.current()

  useEffect(() => setMounted(true), [])

  useEffect(() => {
    if (mobileOnly) return
    const media = window.matchMedia('(min-width: 768px)')
    const update = () => setIsDesktopViewport(media.matches)
    update()
    media.addEventListener('change', update)
    return () => media.removeEventListener('change', update)
  }, [mobileOnly])

  useEffect(() => {
    if (open) {
      // Not on the animated paths: the panel's mount animation already runs
      // this value from '100%' to 0, and a set() here cancels that slide-up.
      // Reduced motion (and the opacity-only detail variant) never writes y,
      // so clear any offset a drag-dismiss left behind.
      if (reduceMotion) dragY.set(0)
      scrollY.set(0)
      setDraggedOut(false)
    } else setAskDiscard(false)
    animate(scrimFade, open ? 1 : 0, reduceMotion ? { duration: 0 } : { duration: open ? 0.16 : 0.12, ease: open ? 'easeOut' : 'easeIn' })
  }, [open, dragY, scrollY, scrimFade, reduceMotion])

  useEffect(() => {
    const panel = panelRef.current
    const content = contentRef.current
    const inner = innerRef.current
    if (!open || !fits || !panel || !content || !inner || typeof ResizeObserver === 'undefined') return
    let first = true
    const measure = () => {
      const contentStyle = getComputedStyle(content)
      const padding = parseFloat(contentStyle.paddingTop) + parseFloat(contentStyle.paddingBottom)
      // Header, footer and borders: everything around the scrolling content.
      const chrome = panel.offsetHeight - content.offsetHeight
      const maxHeight = parseFloat(getComputedStyle(panel).maxHeight)
      let target = chrome + padding + inner.offsetHeight
      if (Number.isFinite(maxHeight)) target = Math.min(target, maxHeight)
      if (first) {
        first = false
        fitHeight.set(target)
        setFitActive(true)
        return
      }
      if (Math.abs(target - fitHeight.get()) < 1) return
      if (reduceMotion) fitHeight.set(target)
      else animate(fitHeight, target, FIT_SPRING)
    }
    const observer = new ResizeObserver(measure)
    observer.observe(inner)
    if (headerRef.current) observer.observe(headerRef.current)
    if (footerRef.current) observer.observe(footerRef.current)
    return () => {
      observer.disconnect()
      setFitActive(false)
    }
    // Refs and motion values are stable; re-bind per open.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, fits, mounted, reduceMotion])

  useEffect(() => {
    if (!open) return

    const returnFocus =
      triggerRef?.current ??
      (document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null)
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'

    const focusFrame = window.requestAnimationFrame(() => closeRef.current?.focus())

    function isTopmostModal() {
      const modals = Array.from(
        document.querySelectorAll<HTMLElement>('[role="dialog"][aria-modal="true"]'),
      )
      return modals.at(-1) === panelRef.current
    }

    function onKeyDown(event: KeyboardEvent) {
      if (!isTopmostModal()) return

      if (event.key === 'Escape') {
        event.preventDefault()
        onCloseRef.current()
        return
      }
      if (event.key !== 'Tab') return

      const focusable = Array.from(
        panelRef.current?.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR) ?? [],
      ).filter((element) => element.getAttribute('aria-hidden') !== 'true')

      if (focusable.length === 0) {
        event.preventDefault()
        panelRef.current?.focus()
        return
      }

      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      const active = document.activeElement
      if (event.shiftKey && (active === first || !panelRef.current?.contains(active))) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && (active === last || !panelRef.current?.contains(active))) {
        event.preventDefault()
        first.focus()
      }
    }

    document.addEventListener('keydown', onKeyDown)
    return () => {
      window.cancelAnimationFrame(focusFrame)
      document.body.style.overflow = previousOverflow
      document.removeEventListener('keydown', onKeyDown)
      returnFocus?.focus({ preventScroll: true })
    }
  }, [open, triggerRef])

  dragEnabledRef.current = !usesDesktopDialogMotion

  function dismissDistance() {
    return Math.min(DISMISS_DISTANCE, (panelRef.current?.offsetHeight ?? 560) * 0.25)
  }

  function beginDrag(x: number, y: number) {
    dragRef.current = { startY: y, startX: x, lastY: y, lastT: performance.now(), velocity: 0, active: false, crossed: false }
  }

  /** Returns true once the gesture is a sheet drag (the caller then owns the event). */
  function moveDrag(x: number, y: number, fromContent: boolean): boolean {
    const drag = dragRef.current
    if (!drag) return false
    const dy = y - drag.startY
    if (!drag.active) {
      if (Math.abs(dy) < DRAG_SLOP || Math.abs(dy) < Math.abs(x - drag.startX)) return false
      // Content only hands over a downward pull that starts at the very top.
      if (fromContent && (dy < 0 || scrolledFromTop(touchTargetRef.current, contentRef.current))) {
        dragRef.current = null
        return false
      }
      drag.active = true
      drag.startY = y
    }
    const now = performance.now()
    const dt = Math.max(1, now - drag.lastT)
    drag.velocity = ((y - drag.lastY) / dt) * 1000
    drag.lastY = y
    drag.lastT = now
    const offset = rubberBand(y - drag.startY)
    dragY.set(offset)
    const crossed = offset > dismissDistance()
    if (crossed !== drag.crossed) {
      drag.crossed = crossed
      // A light tick as the release point is crossed (Android; iOS has no web haptics).
      if (crossed) navigator.vibrate?.(8)
    }
    return true
  }

  function endDrag() {
    const drag = dragRef.current
    dragRef.current = null
    if (!drag?.active) return
    const offset = dragY.get()
    if (offset > dismissDistance() || (drag.velocity > DISMISS_VELOCITY && offset > 0)) {
      requestCloseRef.current(true)
      return
    }
    animate(dragY, 0, reduceMotion ? { duration: 0 } : SHEET_SNAP)
  }

  function onHeaderPointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    if (!dragEnabledRef.current || event.button !== 0) return
    if ((event.target as HTMLElement).closest('a, button, input, select, textarea, [contenteditable="true"]')) return
    event.currentTarget.setPointerCapture(event.pointerId)
    beginDrag(event.clientX, event.clientY)
  }

  function onHeaderPointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    if (moveDrag(event.clientX, event.clientY, false)) event.preventDefault()
  }

  // Touch on the scrolling content: a non-passive listener so a pull-down at
  // scrollTop 0 can stop the native overscroll and move the sheet instead.
  useEffect(() => {
    const content = contentRef.current
    if (!open || !content) return
    const onTouchStart = (event: TouchEvent) => {
      if (!dragEnabledRef.current || event.touches.length !== 1) return
      const touch = event.touches[0]
      touchTargetRef.current = event.target
      beginDrag(touch.clientX, touch.clientY)
    }
    const onTouchMove = (event: TouchEvent) => {
      const touch = event.touches[0]
      if (touch && moveDrag(touch.clientX, touch.clientY, true) && event.cancelable) event.preventDefault()
    }
    const onTouchEnd = () => endDrag()
    content.addEventListener('touchstart', onTouchStart, { passive: true })
    content.addEventListener('touchmove', onTouchMove, { passive: false })
    content.addEventListener('touchend', onTouchEnd)
    content.addEventListener('touchcancel', onTouchEnd)
    return () => {
      content.removeEventListener('touchstart', onTouchStart)
      content.removeEventListener('touchmove', onTouchMove)
      content.removeEventListener('touchend', onTouchEnd)
      content.removeEventListener('touchcancel', onTouchEnd)
    }
    // The handlers only read refs and the motion value, so binding once per open is enough.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, mounted])

  if (!mounted) return null

  const usesDetailMotion = motionPreset === 'detail'
  const activeDetailVariants = reduceMotion
    ? reducedDetailSheetVariants
    : usesDesktopDialogMotion
      ? desktopDialogVariants
      : draggedOut
        ? draggedDetailSheetVariants
        : detailSheetVariants

  return createPortal(
    <>
    <AnimatePresence>
      {open && (
        <motion.div
          ref={overlayRef}
          className={cn(
            'sheet-overlay fixed inset-0 z-[100]',
            mobileOnly ? 'md:hidden' : 'md:grid md:place-items-center md:p-6',
          )}
          variants={usesDetailMotion ? frameVariants : undefined}
          initial={usesDetailMotion ? 'hidden' : false}
          animate={usesDetailMotion ? 'visible' : undefined}
          exit={usesDetailMotion ? 'exit' : undefined}
        >
          <button
            type="button"
            tabIndex={-1}
            aria-label={closeLabel}
            onClick={requestClose}
            className="absolute inset-0 cursor-default"
          >
            <motion.span
              aria-hidden="true"
              style={{ opacity: scrimOpacity }}
              className={cn('absolute inset-0 bg-black/40', !stacked && 'sheet-scrim-blur')}
            />
          </button>

          <motion.div
            ref={panelRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            aria-describedby={description ? descriptionId : undefined}
            tabIndex={-1}
            style={{
              y: dragY,
              // The desktop dialog animates its own scale; only the phone sheet steps back.
              ...(usesDesktopDialogMotion ? {} : { scale: stackScale, transformOrigin: '50% 100%' }),
              height: fitActive ? fitHeight : undefined,
            }}
            variants={usesDetailMotion ? activeDetailVariants : undefined}
            initial={
              usesDetailMotion
                ? undefined
                : reduceMotion
                  ? false
                  : usesDesktopDialogMotion
                    ? { opacity: 0, scale: 0.97, y: 10 }
                    : { y: '100%' }
            }
            animate={usesDetailMotion ? undefined : usesDesktopDialogMotion ? { opacity: 1, scale: 1, y: 0 } : { y: 0 }}
            exit={usesDetailMotion
              ? undefined
              : usesDesktopDialogMotion
                ? { opacity: 0, scale: 0.985, y: 6 }
                : { y: '100%', transition: reduceMotion ? { duration: 0 } : draggedOut ? SHEET_DRAG_OUT : SHEET_OUT }}
            transition={
              usesDetailMotion
                ? undefined
                : reduceMotion
                  ? { duration: 0 }
                  : usesDesktopDialogMotion
                    ? { duration: DURATION.modalIn, ease: EASE.enter }
                  : SHEET_IN
            }
            className={cn(
              'sheet-panel absolute inset-x-0 bottom-0 flex w-full flex-col overflow-hidden rounded-t-sheet border border-b-0 border-black/10 bg-white shadow-[var(--elev-2)] outline-none will-change-transform',
              size === 'page'
                ? 'h-[calc(100dvh-max(3rem,env(safe-area-inset-top)+1.25rem))] rounded-t-control border-0 md:rounded-sheet'
                : size === 'large'
                  ? 'h-[min(92dvh,52rem)]'
                  : 'max-h-[min(86dvh,42rem)]',
              !mobileOnly &&
                'md:relative md:inset-auto md:h-auto md:max-h-[min(90dvh,48rem)] md:max-w-xl md:rounded-sheet md:border-b md:shadow-[var(--elev-2)]',
              panelClassName,
            )}
          >
            <motion.div
              ref={headerRef}
              style={showLargeTitle ? { borderBottomColor: headerRule } : undefined}
              onPointerDown={onHeaderPointerDown}
              onPointerMove={onHeaderPointerMove}
              onPointerUp={endDrag}
              onPointerCancel={endDrag}
              className={cn(
                'shrink-0 touch-none select-none border-b border-[var(--border-subtle)] bg-white px-4 pb-3 pt-2',
                !mobileOnly && 'md:touch-auto md:select-auto',
              )}
            >
              <span
                aria-hidden="true"
                className={cn(
                  'mx-auto mb-2 block h-1.5 w-11 cursor-grab rounded-full bg-black/15 active:cursor-grabbing',
                  !mobileOnly && 'md:hidden',
                )}
              />
              <div className="flex min-h-11 items-center gap-3">
                <motion.div className="min-w-0 flex-1" style={showLargeTitle ? { opacity: headerTitleOpacity } : undefined}>
                  <h2
                    id={titleId}
                    className="truncate text-base font-bold text-[var(--text-primary)]"
                  >
                    {title}
                  </h2>
                  {description && (
                    <p
                      id={descriptionId}
                      className="mt-0.5 truncate text-xs text-[var(--text-muted)]"
                    >
                      {description}
                    </p>
                  )}
                </motion.div>
                <button
                  ref={closeRef}
                  type="button"
                  onClick={requestClose}
                  aria-label={closeLabel}
                  className="spatial-press inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-btn border border-[var(--border-default)] bg-white text-[var(--text-secondary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
                >
                  <X className="h-5 w-5" aria-hidden="true" />
                </button>
              </div>
            </motion.div>

            <div
              ref={contentRef}
              onScroll={showLargeTitle ? (event) => scrollY.set(event.currentTarget.scrollTop) : undefined}
              className={cn(
                'min-h-0 flex-1 overscroll-contain overflow-y-auto px-4 py-4',
                !footer && '[padding-bottom:max(1rem,env(safe-area-inset-bottom))]',
                contentClassName,
              )}
            >
              {showLargeTitle && (
                <motion.div
                  aria-hidden="true"
                  style={{ opacity: bigTitleOpacity, scale: bigTitleScale }}
                  className="mb-4 origin-top-right ltr:origin-top-left"
                >
                  <p className="break-words text-[28px] font-bold leading-tight tracking-tight text-[var(--text-primary)]">{title}</p>
                  {description && <p className="mt-1 text-sm text-[var(--text-muted)]">{description}</p>}
                </motion.div>
              )}
              {fits ? (
                <div ref={innerRef} className="flow-root">
                  {children}
                </div>
              ) : (
                children
              )}
            </div>

            {footer && (
              <div ref={footerRef} className="shrink-0 border-t border-[var(--border-subtle)] bg-white px-4 pt-3 [padding-bottom:max(0.75rem,env(safe-area-inset-bottom))]">
                {footer}
              </div>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
      {discardGuard && (
        <ActionSheet
          key="discard"
          open={open && askDiscard}
          onClose={() => setAskDiscard(false)}
          message={discardGuard.message}
          cancelLabel={discardGuard.keepLabel}
          actions={[
            {
              key: 'discard',
              label: discardGuard.discardLabel,
              tone: 'danger',
              onSelect: () => onClose(),
            },
          ]}
        />
      )}
    </>,
    document.body,
  )
}
