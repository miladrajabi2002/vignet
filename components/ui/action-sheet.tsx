'use client'

/**
 * ActionSheet — one short list of choices, two native-feeling shapes.
 *
 *   Phone (< md): the iOS action sheet. The choices sit in one frosted card,
 *   a destructive choice is red, and «لغو» is its own bold card underneath,
 *   in thumb reach. It slides up on the sheet curve, can be dragged down to
 *   dismiss, and ticks the vibration motor once on Android as it opens.
 *
 *   Desktop (md+): with an `anchorRef` it is a small menu pinned to that
 *   button (arrow keys, Home/End, type-ahead, Esc returns focus to the
 *   button). Without one it is a compact
 *   centered card with the same rows.
 *
 * Picking a choice closes the sheet first and runs `onSelect` once the exit
 * finishes, so a follow-up sheet (a delete confirmation) rises after this
 * one has gone, like iOS chains them. `keepOpen` runs it at once instead
 * (for a confirm that shows its own busy state).
 *
 *   <ActionSheet
 *     open={open}
 *     onClose={() => setOpen(false)}
 *     anchorRef={buttonRef}
 *     title="سارا محمدی"
 *     actions={[
 *       { key: 'resolve', label: 'علامت حل‌شده', onSelect: resolve },
 *       { key: 'delete', label: 'حذف گفتگو', tone: 'danger', separated: true, onSelect: askDelete },
 *     ]}
 *   />
 */

import {
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  type RefObject,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, animate, motion, useIsPresent, useMotionValue, useReducedMotion, useTransform } from 'framer-motion'
import { Check, Loader2 } from 'lucide-react'
import { haptic } from '@/lib/haptics'
import { useSheetLayerState } from '@/lib/sheet-stack'
import { DESKTOP_QUERY, useMediaQuery } from '@/lib/hooks/use-media-query'
import { EASE } from '@/lib/motion'
import { cn } from '@/lib/utils'

export interface ActionSheetAction {
  key: string
  label: ReactNode
  /** A short second line (phone and desktop). */
  hint?: ReactNode
  icon?: ReactNode
  /** Right-aligned extra, e.g. a count badge. */
  trailing?: ReactNode
  tone?: 'default' | 'danger'
  /** Marks the current choice of a picker (renders a check, role=menuitemradio). */
  checked?: boolean
  disabled?: boolean
  busy?: boolean
  /** Start a new group: a divider on desktop, a gap on the phone. */
  separated?: boolean
  /** Run `onSelect` without closing (the caller closes it). */
  keepOpen?: boolean
  /**
   * Make the row a real link. The browser follows it on the tap itself (so a
   * new tab is never popup-blocked) and the sheet closes alongside; `onSelect`
   * is optional then and runs on the same click.
   */
  href?: string
  /** Open `href` in a new tab. */
  external?: boolean
  /** Download `href` instead of opening it (`true`, or a file name). */
  download?: boolean | string
  onSelect?: () => void
}

interface ActionSheetProps {
  open: boolean
  onClose: () => void
  actions: ActionSheetAction[]
  title?: ReactNode
  message?: ReactNode
  /** Extra content under the message (an error line, an undo note). */
  children?: ReactNode
  cancelLabel?: string
  /** Desktop: pin a menu to this element. */
  anchorRef?: RefObject<HTMLElement | null>
  /** Accessible name when there is no visible title. */
  ariaLabel?: string
  /** While true, the sheet cannot be dismissed (a request is in flight). */
  locked?: boolean
}

const SHEET_IN = { duration: 0.42, ease: [0.32, 0.72, 0, 1] as const }
const SHEET_OUT = { duration: 0.24, ease: EASE.exit }
const SNAP_BACK = { type: 'spring' as const, stiffness: 520, damping: 42, mass: 0.8 }
const DRAG_SLOP = 6
const DISMISS_VELOCITY = 600

function linkProps(action: ActionSheetAction) {
  return {
    href: action.href,
    target: action.external ? '_blank' : undefined,
    rel: action.external ? 'noopener noreferrer' : undefined,
    download: action.download === true ? '' : action.download || undefined,
  }
}

function isTopmostModal(node: HTMLElement | null) {
  const modals = Array.from(document.querySelectorAll<HTMLElement>('[role="dialog"][aria-modal="true"]'))
  return modals.at(-1) === node
}

function useDefaultCancel() {
  const [label, setLabel] = useState('لغو')
  useEffect(() => {
    if (document.documentElement.lang === 'en') setLabel('Cancel')
  }, [])
  return label
}

export function ActionSheet(props: ActionSheetProps) {
  const isDesktop = useMediaQuery(DESKTOP_QUERY)
  const [mounted, setMounted] = useState(false)
  const pendingRef = useRef<(() => void) | null>(null)
  const pendingTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const defaultCancel = useDefaultCancel()

  useEffect(() => setMounted(true), [])
  useEffect(() => () => {
    if (pendingTimer.current) clearTimeout(pendingTimer.current)
  }, [])

  const flushPending = useCallback(() => {
    if (pendingTimer.current) clearTimeout(pendingTimer.current)
    pendingTimer.current = null
    const run = pendingRef.current
    pendingRef.current = null
    run?.()
  }, [])

  const select = useCallback(
    (action: ActionSheetAction) => {
      if (action.disabled || action.busy) return
      if (action.href) {
        // The anchor navigates natively; close now, nothing to defer.
        action.onSelect?.()
        props.onClose()
        return
      }
      if (action.keepOpen) {
        action.onSelect?.()
        return
      }
      pendingRef.current = action.onSelect ?? null
      // Safety net: if the parent unmounts us, AnimatePresence never reports the exit.
      pendingTimer.current = setTimeout(flushPending, 450)
      props.onClose()
    },
    [flushPending, props],
  )

  if (!mounted) return null
  const useMenu = isDesktop && Boolean(props.anchorRef)
  const cancelLabel = props.cancelLabel ?? defaultCancel

  return createPortal(
    <AnimatePresence onExitComplete={flushPending}>
      {props.open &&
        (useMenu ? (
          <AnchoredMenu key="menu" {...props} onSelect={select} />
        ) : (
          <SheetPanel key="sheet" {...props} cancelLabel={cancelLabel} centered={isDesktop} onSelect={select} />
        ))}
    </AnimatePresence>,
    document.body,
  )
}

/** A row is a real link when it has an `href`, a button otherwise. */
function RowControl({
  action,
  rowRef,
  onActivate,
  className,
  children,
  ...rest
}: {
  action: ActionSheetAction
  rowRef?: (node: HTMLElement | null) => void
  onActivate: () => void
  className: string
  children: ReactNode
  role?: string
  tabIndex?: number
  'aria-checked'?: boolean
  'data-menu-item'?: boolean
}) {
  if (action.href && !action.disabled) {
    return (
      <a ref={rowRef} {...linkProps(action)} onClick={onActivate} className={className} {...rest}>
        {children}
      </a>
    )
  }
  return (
    <button
      ref={rowRef}
      type="button"
      disabled={action.disabled || action.busy}
      aria-busy={action.busy || undefined}
      onClick={onActivate}
      className={className}
      {...rest}
    >
      {children}
    </button>
  )
}

/* ─── phone sheet (and the centered desktop fallback) ─────────────────────── */

function SheetPanel({
  onClose,
  actions,
  title,
  message,
  children,
  cancelLabel,
  ariaLabel,
  locked,
  centered,
  onSelect,
}: ActionSheetProps & { cancelLabel: string; centered: boolean; onSelect: (action: ActionSheetAction) => void }) {
  const reduceMotion = useReducedMotion()
  const reactId = useId()
  const titleId = `${reactId}-title`
  const panelRef = useRef<HTMLDivElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const firstRef = useRef<HTMLElement | null>(null)
  const onCloseRef = useRef(onClose)
  const lockedRef = useRef(locked)
  onCloseRef.current = onClose
  lockedRef.current = locked
  const dragY = useMotionValue(0)
  // The slide-in animates this same value through strings ('110%' → 0), so
  // read percentages too; a NaN here used to leave the scrim invisible.
  const dragFade = useTransform(dragY, (value: number | string) => {
    const height = panelRef.current?.offsetHeight || 400
    const px = typeof value === 'number' ? value : (parseFloat(value) / 100) * height
    if (!Number.isFinite(px) || px <= 0) return 1
    return Math.max(0, 1 - px / height)
  })
  // The scrim fades on its own element, never on an ancestor: an ancestor's
  // opacity would cut its backdrop blur off from the page behind it.
  const isPresent = useIsPresent()
  const scrimFade = useMotionValue(0)
  const scrimOpacity = useTransform(() => scrimFade.get() * dragFade.get())
  useEffect(() => {
    animate(scrimFade, isPresent ? 1 : 0, { duration: isPresent ? 0.22 : 0.2 })
  }, [isPresent, scrimFade])
  const drag = useRef<{ x: number; y: number; lastY: number; lastT: number; v: number; on: boolean } | null>(null)
  const [listScrolls, setListScrolls] = useState(false)
  const hasHints = actions.some((action) => action.hint)
  // Mounted only while open: any sheet under this one steps back.
  const { stacked } = useSheetLayerState(true)

  useEffect(() => {
    haptic('open')
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const frame = requestAnimationFrame(() => firstRef.current?.focus({ preventScroll: true }))
    const list = listRef.current
    if (list) setListScrolls(list.scrollHeight > list.clientHeight + 1)

    function onKeyDown(event: KeyboardEvent) {
      if (!isTopmostModal(panelRef.current)) return
      if (event.key === 'Escape') {
        event.preventDefault()
        if (!lockedRef.current) onCloseRef.current()
        return
      }
      if (event.key !== 'Tab') return
      const focusable = Array.from(panelRef.current?.querySelectorAll<HTMLElement>('button:not([disabled]), a[href]') ?? [])
      if (!focusable.length) return
      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }
    document.addEventListener('keydown', onKeyDown)
    return () => {
      cancelAnimationFrame(frame)
      document.body.style.overflow = previousOverflow
      document.removeEventListener('keydown', onKeyDown)
      previousFocus?.focus({ preventScroll: true })
    }
  }, [])

  const suppressClickUntil = useRef(0)

  function onPointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    if (centered || event.button !== 0 || lockedRef.current) return
    if (listScrolls && listRef.current?.contains(event.target as Node)) return
    drag.current = { x: event.clientX, y: event.clientY, lastY: event.clientY, lastT: performance.now(), v: 0, on: false }
  }

  function onPointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    const state = drag.current
    if (!state) return
    const dy = event.clientY - state.y
    if (!state.on) {
      if (Math.abs(dy) < DRAG_SLOP || Math.abs(dy) < Math.abs(event.clientX - state.x)) return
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

  function onPointerUp() {
    const state = drag.current
    drag.current = null
    if (!state?.on) return
    suppressClickUntil.current = performance.now() + 350
    const offset = dragY.get()
    const height = panelRef.current?.offsetHeight ?? 400
    if (offset > Math.min(140, height * 0.25) || (state.v > DISMISS_VELOCITY && offset > 0)) {
      onCloseRef.current()
      return
    }
    animate(dragY, 0, reduceMotion ? { duration: 0 } : SNAP_BACK)
  }

  const head = title || message || children
  // iOS action sheet rows: everything centred, one tap target per row. A
  // count or badge (`trailing`) sits right after the label on the same line.
  const rowClass = (action: ActionSheetAction) =>
    cn(
      'relative flex min-h-14 w-full flex-col items-center justify-center border-b border-black/[0.08] px-12 py-3 text-center transition-colors last:border-b-0 focus-visible:bg-black/[0.05] focus-visible:outline-none active:bg-black/[0.06] disabled:cursor-not-allowed',
      action.disabled
        ? 'text-[var(--text-hint)]'
        : action.tone === 'danger'
          ? 'text-[var(--danger-ink,#c42b1c)]'
          : 'text-[var(--text-primary)]',
      centered && 'min-h-12 hover:bg-black/[0.035]',
    )

  const panelMotion = reduceMotion
    ? { initial: { opacity: 0 }, animate: { opacity: 1, transition: { duration: 0.14 } }, exit: { opacity: 0, transition: { duration: 0.1 } } }
    : centered
      ? {
          initial: { opacity: 0, scale: 0.96, y: 8 },
          animate: { opacity: 1, scale: 1, y: 0, transition: { duration: 0.22, ease: EASE.enter } },
          exit: { opacity: 0, scale: 0.985, transition: { duration: 0.14, ease: EASE.exit } },
        }
      : {
          initial: { y: '110%' },
          animate: { y: 0, transition: SHEET_IN },
          exit: { y: '110%', transition: SHEET_OUT },
        }

  return (
    <motion.div
      className={cn('fixed inset-0 z-[1000]', centered && 'grid place-items-center p-6')}
      initial={{ opacity: 1 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 1, transition: { duration: reduceMotion ? 0.1 : 0.24 } }}
    >
      <button
        type="button"
        tabIndex={-1}
        aria-hidden="true"
        className="absolute inset-0 cursor-default"
        onClick={() => {
          if (!lockedRef.current) onClose()
        }}
      >
        <motion.span style={{ opacity: scrimOpacity }} className={cn('absolute inset-0 bg-black/40', !stacked && 'sheet-scrim-blur')} />
      </button>

      <motion.div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={title ? titleId : undefined}
        aria-label={title ? undefined : ariaLabel}
        style={centered ? undefined : { y: dragY }}
        {...panelMotion}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onClickCapture={(event) => {
          if (performance.now() < suppressClickUntil.current) {
            event.preventDefault()
            event.stopPropagation()
          }
        }}
        className={cn(
          'outline-none',
          centered
            ? 'relative w-full max-w-sm'
            : 'absolute inset-x-2 bottom-0 select-none [padding-bottom:max(0.5rem,env(safe-area-inset-bottom))]',
          !centered && !listScrolls && 'touch-none',
        )}
      >
        <div className="overflow-hidden rounded-2xl bg-white shadow-[var(--elev-2)]">
          {head && (
            <div className="flex flex-col gap-1 border-b border-black/[0.08] px-5 py-3.5 text-center">
              {title && (
                <h2 id={titleId} className="text-[13px] font-semibold text-[var(--text-secondary)]">
                  {title}
                </h2>
              )}
              {message && <p className="text-[13px] leading-6 text-[var(--text-muted)]">{message}</p>}
              {children}
            </div>
          )}
          <div ref={listRef} className={cn(listScrolls && 'touch-pan-y', 'max-h-[min(60dvh,32rem)] overflow-y-auto overscroll-contain')}>
            {actions.map((action, index) => (
              <div key={action.key}>
                {action.separated && index > 0 && <div aria-hidden className="h-2 bg-[var(--bg-base)]" />}
                <RowControl
                  action={action}
                  rowRef={index === 0 ? (node) => { firstRef.current = node } : undefined}
                  onActivate={() => {
                    if (action.tone === 'danger') haptic('confirm')
                    onSelect(action)
                  }}
                  className={rowClass(action)}
                >
                  {action.busy && (
                    <Loader2 className="absolute start-5 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin motion-reduce:animate-none" aria-hidden />
                  )}
                  <span className="flex max-w-full items-center justify-center gap-2">
                    {action.icon && (
                      <span className={cn('grid h-5 w-5 shrink-0 place-items-center [&_svg]:h-5 [&_svg]:w-5', !action.disabled && action.tone !== 'danger' && 'text-[var(--text-secondary)]')}>
                        {action.icon}
                      </span>
                    )}
                    <span className={cn('min-w-0', hasHints ? 'text-[16px]' : 'text-[17px]', action.tone === 'danger' && !action.disabled && 'font-medium')}>
                      {action.label}
                    </span>
                    {action.trailing && <span className={cn('shrink-0', action.disabled && 'opacity-50')}>{action.trailing}</span>}
                  </span>
                  {action.hint && (
                    <span className={cn('mt-0.5 block text-[12.5px] leading-5', action.disabled ? 'text-[var(--text-hint)]' : 'text-[var(--text-muted)]')}>
                      {action.hint}
                    </span>
                  )}
                  {action.checked && (
                    <Check aria-label="✓" className="absolute end-5 top-1/2 h-5 w-5 -translate-y-1/2 text-[var(--text-primary)]" />
                  )}
                </RowControl>
              </div>
            ))}
          </div>
        </div>
        <button
          type="button"
          disabled={locked}
          onClick={onClose}
          className="mt-2 flex min-h-14 w-full items-center justify-center rounded-2xl bg-white text-[17px] font-bold text-[var(--text-primary)] shadow-[var(--elev-2)] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] active:bg-[var(--bg-hover)] disabled:opacity-50"
        >
          {cancelLabel}
        </button>
      </motion.div>
    </motion.div>
  )
}

/* ─── desktop anchored menu ───────────────────────────────────────────────── */

function AnchoredMenu({
  onClose,
  actions,
  title,
  ariaLabel,
  anchorRef,
  onSelect,
}: ActionSheetProps & { onSelect: (action: ActionSheetAction) => void }) {
  const reduceMotion = useReducedMotion()
  const menuRef = useRef<HTMLDivElement>(null)
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose
  const [place, setPlace] = useState<{ top: number; left: number; origin: string } | null>(null)
  const typeahead = useRef({ text: '', at: 0 })

  useLayoutEffect(() => {
    const anchor = anchorRef?.current
    const menu = menuRef.current
    if (!anchor || !menu) return
    const rect = anchor.getBoundingClientRect()
    const width = menu.offsetWidth
    const height = menu.offsetHeight
    const rtl = getComputedStyle(anchor).direction === 'rtl'
    // Open inward: in RTL the trigger usually sits at the row's left end, so
    // left edges line up; in LTR the right edges do.
    let left = rtl ? rect.left : rect.right - width
    left = Math.max(8, Math.min(left, window.innerWidth - width - 8))
    let top = rect.bottom + 6
    let vertical = 'top'
    if (top + height > window.innerHeight - 8 && rect.top - height - 6 > 8) {
      top = rect.top - height - 6
      vertical = 'bottom'
    }
    setPlace({ top, left, origin: `${vertical} ${rtl ? 'left' : 'right'}` })
  }, [anchorRef])

  const items = useCallback(
    () => Array.from(menuRef.current?.querySelectorAll<HTMLElement>('[data-menu-item]:not([disabled])') ?? []),
    [],
  )

  useEffect(() => {
    const anchor = anchorRef?.current ?? null
    anchor?.setAttribute('aria-expanded', 'true')
    const frame = requestAnimationFrame(() => {
      const list = items()
      ;(list.find((item) => item.getAttribute('aria-checked') === 'true') ?? list[0])?.focus({ preventScroll: true })
    })
    const close = (refocus: boolean) => {
      onCloseRef.current()
      if (refocus) anchor?.focus({ preventScroll: true })
    }
    const onPointer = (event: PointerEvent) => {
      const target = event.target as Node
      if (menuRef.current?.contains(target) || anchor?.contains(target)) return
      close(false)
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        close(true)
      }
    }
    const onScroll = (event: Event) => {
      if (menuRef.current?.contains(event.target as Node)) return
      close(false)
    }
    const onResize = () => close(false)
    document.addEventListener('pointerdown', onPointer, true)
    document.addEventListener('keydown', onKey, true)
    window.addEventListener('scroll', onScroll, true)
    window.addEventListener('resize', onResize)
    return () => {
      cancelAnimationFrame(frame)
      anchor?.setAttribute('aria-expanded', 'false')
      document.removeEventListener('pointerdown', onPointer, true)
      document.removeEventListener('keydown', onKey, true)
      window.removeEventListener('scroll', onScroll, true)
      window.removeEventListener('resize', onResize)
    }
  }, [anchorRef, items])

  function onKeyDown(event: ReactKeyboardEvent<HTMLDivElement>) {
    const list = items()
    if (!list.length) return
    const current = list.indexOf(document.activeElement as HTMLElement)
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp' || event.key === 'Home' || event.key === 'End') {
      event.preventDefault()
      const next =
        event.key === 'Home' ? 0
          : event.key === 'End' ? list.length - 1
            : event.key === 'ArrowDown' ? (current + 1) % list.length
              : (current - 1 + list.length) % list.length
      list[next]?.focus()
      return
    }
    if (event.key === 'Tab') {
      onClose()
      return
    }
    if (event.key.length === 1 && !event.metaKey && !event.ctrlKey && !event.altKey) {
      const now = performance.now()
      const state = typeahead.current
      state.text = now - state.at > 700 ? event.key : state.text + event.key
      state.at = now
      const match = list.find((item) => item.textContent?.trim().toLowerCase().startsWith(state.text.toLowerCase()))
      match?.focus()
    }
  }

  const hasChecks = actions.some((action) => action.checked !== undefined)

  return (
    <motion.div
      ref={menuRef}
      role="menu"
      aria-label={typeof title === 'string' ? title : ariaLabel}
      onKeyDown={onKeyDown}
      style={{
        position: 'fixed',
        top: place?.top ?? -9999,
        left: place?.left ?? -9999,
        transformOrigin: place?.origin,
        visibility: place ? 'visible' : 'hidden',
      }}
      initial={reduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.96 }}
      animate={{ opacity: 1, scale: 1, transition: { duration: reduceMotion ? 0.1 : 0.16, ease: EASE.enter } }}
      exit={{ opacity: 0, transition: { duration: 0.1 } }}
      className="z-[1000] min-w-56 max-w-80 rounded-[14px] border border-[var(--border-default)] bg-white p-1.5 shadow-[var(--elev-2)]"
    >
      {actions.map((action, index) => (
        <div key={action.key}>
          {action.separated && index > 0 && <div role="separator" className="mx-2 my-1.5 h-px bg-[var(--border-subtle)]" />}
          <RowControl
            action={action}
            data-menu-item
            role={action.checked !== undefined ? 'menuitemradio' : 'menuitem'}
            aria-checked={action.checked !== undefined ? action.checked : undefined}
            tabIndex={-1}
            onActivate={() => onSelect(action)}
            className={cn(
              'flex w-full items-center gap-2.5 rounded-[9px] px-2.5 py-2 text-start text-[13px] outline-none transition-colors disabled:cursor-not-allowed disabled:opacity-45',
              action.tone === 'danger'
                ? 'text-[var(--danger-ink,#c42b1c)] hover:bg-red-50 focus:bg-red-50'
                : 'text-[var(--text-primary)] hover:bg-[var(--bg-hover)] focus:bg-[var(--bg-hover)]',
            )}
          >
            {hasChecks && (
              <span className="grid w-4 shrink-0 place-items-center text-[var(--text-primary)]">
                {action.checked && <Check className="h-4 w-4" aria-hidden />}
              </span>
            )}
            {action.icon && <span className="grid h-4 w-4 shrink-0 place-items-center text-[var(--text-muted)] [&_svg]:h-4 [&_svg]:w-4">{action.icon}</span>}
            <span className="min-w-0 flex-1">
              <span className={cn('block', action.tone === 'danger' && 'font-medium')}>{action.label}</span>
              {action.hint && <span className="mt-0.5 block text-[11.5px] leading-5 text-[var(--text-muted)]">{action.hint}</span>}
            </span>
            {action.busy && <Loader2 className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none" aria-hidden />}
            {action.trailing}
          </RowControl>
        </div>
      ))}
    </motion.div>
  )
}
