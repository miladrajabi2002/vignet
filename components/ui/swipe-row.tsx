'use client'

import { type MutableRefObject, type ReactNode, useEffect, useRef, useState } from 'react'
import {
  AnimatePresence,
  animate,
  motion,
  useMotionValue,
  useReducedMotion,
  useSpring,
  useTransform,
  type MotionValue,
} from 'framer-motion'
import { ArrowLeft, ArrowRight, type LucideIcon } from '@/components/ui/icons'
import { cn } from '@/lib/utils'

/**
 * Swipe actions for list rows on touch screens. One side only, everywhere:
 *
 *   • Every action lives on the inline-end rail. Swipe toward the reading
 *     start to reveal it: right→left in English, left→right in Persian.
 *     There is no second rail, so a row never asks "which way was delete?".
 *   • `actions[0]` sits at the screen edge. Past the rail it stretches with
 *     the finger; past FULL_SWIPE of the row it arms (haptic tick on Android)
 *     and releasing runs it. Releasing past half the rail leaves it open.
 *   • Liquid delete: when the edge action is a danger action that removes the
 *     row, its pill thins like goo as it is pulled, springs back full the
 *     moment it arms, and on release snaps off into a drop that pops while
 *     the row slides away. Pair it with an inline undo (SwipeUndoStrip).
 *   • Peek hint: with `hint`, the first such row on screen nudges twice
 *     toward its rail and shows a small "swipe for options" pill, once on
 *     this device, unless the person has already swiped a row.
 *   • A gesture is claimed only once it is clearly horizontal, so vertical
 *     scrolling never fights it, and touches starting at the screen edge are
 *     left to the browser's back gesture.
 *   • One row is open at a time; scrolling, tapping elsewhere or tapping the
 *     row closes it. Rows do nothing on mouse/trackpad devices, so every
 *     action must also exist in the row's own menu or detail sheet.
 */

export interface SwipeAction {
  key: string
  label: string
  icon: LucideIcon
  tone?: 'danger' | 'brand' | 'ok' | 'neutral'
  /** Set to false for actions that require a separate tap. */
  fullSwipe?: boolean
  /** Replaces the row after a successful action and its exit animation. */
  onRemoved?: () => void
  /** Resolve `false` when the request failed. */
  onAction: () => void | boolean | Promise<void | boolean>
}

const ACTION_WIDTH = 76
const LOCK_DISTANCE = 8
const EDGE_GUARD = 20
const FULL_SWIPE = 0.6
const OPEN_VELOCITY = 450 // px/s
const SNAP = { type: 'spring' as const, stiffness: 560, damping: 44, mass: 0.7 }
/** Springs back after a non-removing action: a touch softer, so it reads as "done". */
const RETURN = { type: 'spring' as const, stiffness: 380, damping: 30, mass: 0.8 }
/** The goo neck: stiff enough to track the finger, loose enough to wobble when it snaps. */
const NECK = { stiffness: 700, damping: 14, mass: 0.6 }
/** How much the liquid pill thins just before it snaps (0.24 = 24% thinner). */
const NECK_THIN = 0.24
const HINT_PEEK = 48
/** The rail runs this far under the row, so its rounded corners never show a gap. */
const RAIL_TUCK = 28
const EASE_OUT = [0.23, 1, 0.32, 1] as const
const EASE_DRAWER = [0.32, 0.72, 0, 1] as const

const TONE: Record<NonNullable<SwipeAction['tone']>, string> = {
  danger: 'bg-[#dc2626]',
  brand: 'bg-black',
  ok: 'bg-[#059669]',
  neutral: 'bg-[#6b7280]',
}

/** Is this element (or the page) laid out right-to-left? */
export function isRtl(element?: Element | null) {
  if (typeof window === 'undefined') return false
  return getComputedStyle(element ?? document.documentElement).direction === 'rtl'
}

/**
 * The physical direction a swiped row travels: -1 left (English), 1 right
 * (Persian). A removed row leaves this way and a restored one comes back from it.
 */
export function swipeDirection(rtl: boolean) {
  return rtl ? 1 : -1
}

/** The row currently open, so opening another closes it. */
let openRow: { close: () => void } | null = null
/**
 * One peek per page, taken by the first hinted row that scrolls into view (or
 * by the person swiping a row first). Freed once every hinted row has
 * unmounted, i.e. they left the page, so coming back peeks again.
 */
let hintClaimed = false
/**
 * The peek plays once for good, not once per page: it counts only once it has
 * actually played on a row (or the person found the swipe on their own).
 */
const HINT_SEEN_KEY = 'vigent:swipe-hint-seen'
function hintSeen() {
  try { return window.localStorage.getItem(HINT_SEEN_KEY) === '1' } catch { return false }
}
function markHintSeen() {
  try { window.localStorage.setItem(HINT_SEEN_KEY, '1') } catch { /* private mode: once per page */ }
}
/** Every mounted hinted row, so the topmost one on screen is the one that peeks. */
const hintedRows = new Set<HTMLElement>()

function fullyVisible(element: HTMLElement) {
  const rect = element.getBoundingClientRect()
  return rect.height > 0 && rect.top >= 0 && rect.bottom <= window.innerHeight
}

/** Is another hinted row above this one also fully on screen? Then it goes first. */
function rowAboveIsVisible(element: HTMLElement) {
  for (const other of hintedRows) {
    if (other === element) continue
    const above = other.compareDocumentPosition(element) & Node.DOCUMENT_POSITION_FOLLOWING
    if (above && fullyVisible(other)) return true
  }
  return false
}

function useCoarsePointer() {
  const [coarse, setCoarse] = useState(false)
  useEffect(() => {
    const media = window.matchMedia('(pointer: coarse)')
    const update = () => setCoarse(media.matches)
    update()
    media.addEventListener('change', update)
    return () => media.removeEventListener('change', update)
  }, [])
  return coarse
}

export function SwipeRow({
  actions,
  disabled = false,
  hint = false,
  hintLabel,
  className,
  children,
}: {
  /** All on one side; the first sits at the screen edge and runs on a full swipe. */
  actions: SwipeAction[]
  disabled?: boolean
  /** Peek the actions when this row first shows, to teach the gesture. */
  hint?: boolean
  /** Text of the peek pill; defaults to the page language. */
  hintLabel?: string
  /** Shape of the row (rounding, border) — the rail is clipped to it. */
  className?: string
  children: ReactNode
}) {
  const coarse = useCoarsePointer()
  const reduceMotion = useReducedMotion()
  const rootRef = useRef<HTMLDivElement>(null)
  const widthRef = useRef(0)
  const touching = useRef(false)
  const x = useMotionValue(0)
  const [rtl, setRtl] = useState(false)
  const [open, setOpen] = useState(false)
  const [armed, setArmed] = useState(false)
  const [busy, setBusy] = useState(false)
  /** The action whose run just succeeded, so its icon pops while the row returns. */
  const [confirmed, setConfirmed] = useState<string | null>(null)
  /** The removing action in flight: its pill snaps off while the row leaves. */
  const [leaving, setLeaving] = useState<string | null>(null)
  const [hinting, setHinting] = useState(false)
  // A row stays swipeable until its own action finishes, even if the action
  // disables it on the way (mark read), so the return animation is not cut off.
  const enabled = coarse && (!disabled || busy || confirmed !== null) && actions.length > 0

  useEffect(() => {
    if (!confirmed) return
    const timer = window.setTimeout(() => setConfirmed(null), 360)
    return () => window.clearTimeout(timer)
  }, [confirmed])

  const stateRef = useRef({ actions, rtl, open, busy })
  stateRef.current = { actions, rtl, open, busy }
  /** Does this offset move the row toward the rail (rather than away from it)? */
  const towardRail = (value: number) => value !== 0 && Math.sign(value) === swipeDirection(stateRef.current.rtl)
  // Stable identity for the open-row registry; `close` itself changes every render.
  const handle = useRef({ close: () => {} }).current

  function settle(target: number, nextOpen: boolean, velocity = 0) {
    setOpen(nextOpen)
    animate(x, target, reduceMotion ? { duration: 0 } : { ...SNAP, velocity })
    if (nextOpen) {
      // They found the gesture on their own; no peek again.
      hintClaimed = true
      markHintSeen()
      if (openRow && openRow !== handle) openRow.close()
      openRow = handle
    } else if (openRow === handle) {
      openRow = null
    }
  }

  function close() {
    if (stateRef.current.busy) return
    setArmed(false)
    settle(0, false)
  }
  handle.close = close

  async function perform(action: SwipeAction) {
    try {
      return (await action.onAction()) !== false
    } catch {
      return false
    }
  }

  async function run(action: SwipeAction) {
    if (stateRef.current.busy) return
    stateRef.current.busy = true
    setBusy(true)
    setHinting(false)
    hintClaimed = true
    if (openRow === handle) openRow = null
    const root = rootRef.current
    const isEdge = stateRef.current.actions[0]?.key === action.key

    // A removing action lets the row go at once: the pill snaps off and the
    // row slides out while the request runs. A failure brings it back.
    let exit: Promise<unknown> = Promise.resolve()
    if (action.onRemoved) {
      if (isEdge) setArmed(true)
      setLeaving(action.key)
      if (root?.isConnected && !reduceMotion) {
        // A list refresh can unmount the row while its motion is in flight.
        exit = Promise.race([
          animate(x, swipeDirection(stateRef.current.rtl) * root.offsetWidth, { duration: 0.26, ease: EASE_DRAWER }),
          new Promise<void>((resolve) => window.setTimeout(resolve, 340)),
        ])
      }
    }

    const [ok] = await Promise.all([perform(action), exit])
    setOpen(false)
    if (ok && action.onRemoved) {
      action.onRemoved()
      return
    }
    setLeaving(null)
    setArmed(false)
    setConfirmed(ok ? action.key : null)
    stateRef.current.busy = false
    setBusy(false)
    // The outgoing spring can be caught even before the confirmation ends.
    void animate(x, 0, reduceMotion ? { duration: 0 } : { ...RETURN, delay: ok ? 0.075 : 0 })
  }

  useEffect(() => {
    setRtl(isRtl(rootRef.current))
  }, [enabled])

  // The goo needs the row's width to know where the snap point is.
  useEffect(() => {
    const root = rootRef.current
    if (!enabled || !root) return
    widthRef.current = root.offsetWidth
    const observer = new ResizeObserver(() => { widthRef.current = root.offsetWidth })
    observer.observe(root)
    return () => observer.disconnect()
  }, [enabled])

  useEffect(() => {
    const root = rootRef.current
    if (!enabled || !root) return

    let start: { x: number; y: number; offset: number; t: number } | null = null
    let mode: 'pending' | 'horizontal' | 'vertical' = 'pending'
    let lastX = 0
    let lastT = 0
    let velocity = 0
    let suppressClick = false
    let suppressTimer = 0
    let armedNow = false

    const canArm = () => stateRef.current.actions[0]?.fullSwipe !== false

    const onTouchStart = (event: TouchEvent) => {
      suppressClick = false
      if (event.touches.length !== 1 || stateRef.current.busy || (event.target as Element).closest('[data-swipe-action]')) return
      const touch = event.touches[0]
      if (touch.clientX < EDGE_GUARD || touch.clientX > window.innerWidth - EDGE_GUARD) return
      // Catch the row mid-flight (a snap or the hint) instead of fighting it.
      touching.current = true
      x.stop()
      setConfirmed(null)
      setHinting(false)
      start = { x: touch.clientX, y: touch.clientY, offset: x.get(), t: performance.now() }
      mode = 'pending'
      lastX = touch.clientX
      lastT = start.t
      velocity = 0
      armedNow = false
    }

    const onTouchMove = (event: TouchEvent) => {
      if (!start) return
      if (event.touches.length !== 1) {
        onTouchCancel()
        return
      }
      const touch = event.touches[0]
      const dx = touch.clientX - start.x
      const dy = touch.clientY - start.y
      if (mode === 'pending') {
        if (Math.hypot(dx, dy) < LOCK_DISTANCE) return
        mode = Math.abs(dx) > Math.abs(dy) * 1.2 ? 'horizontal' : 'vertical'
        if (mode === 'vertical') {
          start = null
          handle.close()
          return
        }
        if (openRow && openRow !== handle) openRow.close()
      }
      if (mode !== 'horizontal') return
      if (event.cancelable) event.preventDefault()

      const now = performance.now()
      velocity = ((touch.clientX - lastX) / Math.max(1, now - lastT)) * 1000
      lastX = touch.clientX
      lastT = now

      let next = start.offset + dx
      const width = root.offsetWidth
      if (!towardRail(next)) {
        // Nothing lives on the other side: a short, stiff give says so.
        next = Math.sign(next) * Math.min(16, Math.abs(next) * 0.15)
      } else if (Math.abs(next) > width * 0.92) {
        next = Math.sign(next) * (width * 0.92 + (Math.abs(next) - width * 0.92) * 0.15)
      }
      x.set(next)

      const nextArmed = canArm() && towardRail(next) && Math.abs(next) > width * FULL_SWIPE
      if (nextArmed !== armedNow) {
        armedNow = nextArmed
        if (nextArmed) navigator.vibrate?.(10)
        setArmed(nextArmed)
      }
    }

    const onTouchEnd = () => {
      touching.current = false
      if (!start) return
      const wasHorizontal = mode === 'horizontal'
      start = null
      if (!wasHorizontal) {
        if (!stateRef.current.open && x.get() !== 0) handle.close()
        return
      }
      suppressClick = true
      window.clearTimeout(suppressTimer)
      suppressTimer = window.setTimeout(() => { suppressClick = false }, 400)

      const offset = x.get()
      const width = root.offsetWidth
      if (!towardRail(offset)) {
        handle.close()
        return
      }
      const first = stateRef.current.actions[0]
      if (first && canArm() && Math.abs(offset) > width * FULL_SWIPE) {
        void run(first)
        return
      }
      const rail = stateRef.current.actions.length * ACTION_WIDTH
      if (performance.now() - lastT > 80) velocity = 0
      const towardOpen = Math.sign(velocity) === Math.sign(offset)
      setArmed(false)
      if (Math.abs(offset) > rail / 2 || (towardOpen && Math.abs(velocity) > OPEN_VELOCITY)) {
        // A long throw can put the foreground beyond the rail's resting point.
        const target = swipeDirection(stateRef.current.rtl) * rail
        settle(target, true, Math.sign(target - offset) === Math.sign(velocity) ? velocity : 0)
      } else {
        settle(0, false, towardOpen ? 0 : velocity)
      }
    }

    function onTouchCancel() {
      touching.current = false
      start = null
      handle.close()
    }

    // A tap on an open row closes it instead of opening the row's target.
    const onClickCapture = (event: MouseEvent) => {
      if ((event.target as HTMLElement).closest('[data-swipe-action]')) return
      if (suppressClick || stateRef.current.open || stateRef.current.busy) {
        event.preventDefault()
        event.stopPropagation()
        suppressClick = false
        if (stateRef.current.open) handle.close()
      }
    }

    root.addEventListener('touchstart', onTouchStart, { passive: true })
    root.addEventListener('touchmove', onTouchMove, { passive: false })
    root.addEventListener('touchend', onTouchEnd)
    root.addEventListener('touchcancel', onTouchCancel)
    root.addEventListener('click', onClickCapture, true)
    return () => {
      root.removeEventListener('touchstart', onTouchStart)
      root.removeEventListener('touchmove', onTouchMove)
      root.removeEventListener('touchend', onTouchEnd)
      root.removeEventListener('touchcancel', onTouchCancel)
      root.removeEventListener('click', onClickCapture, true)
      window.clearTimeout(suppressTimer)
      touching.current = false
    }
    // The handlers read the latest props through stateRef.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, rtl])

  // Scrolling or touching anywhere else closes the open row.
  useEffect(() => {
    if (!open) return
    const onScroll = () => handle.close()
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) handle.close()
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') handle.close()
    }
    window.addEventListener('scroll', onScroll, { passive: true, capture: true })
    document.addEventListener('pointerdown', onPointerDown, true)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('scroll', onScroll, { capture: true })
      document.removeEventListener('pointerdown', onPointerDown, true)
      document.removeEventListener('keydown', onKeyDown)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  useEffect(() => () => {
    if (openRow === handle) openRow = null
  }, [handle])

  // The peek: two nudges toward the rail, plus the pill, once it is in view.
  useEffect(() => {
    const root = rootRef.current
    if (!enabled || !hint || !root) return
    // Tracked even when this row won't peek, so the page only counts as left
    // once its last hinted row is gone.
    hintedRows.add(root)
    let timer = 0
    let hideTimer = 0
    // Claimed but not yet played. A row that re-renders, unmounts or cannot
    // play hands the claim back, so a live list refresh or a re-render in the
    // first 0.7s does not swallow the page's hint.
    let pending = false
    const release = () => {
      if (!pending) return
      pending = false
      hintClaimed = false
    }
    const observer = reduceMotion || hintClaimed || hintSeen() ? null : new IntersectionObserver(([entry]) => {
      if (!entry?.isIntersecting || entry.intersectionRatio < 0.9 || hintClaimed) return
      if (rowAboveIsVisible(root)) return
      hintClaimed = true
      pending = true
      observer?.disconnect()
      timer = window.setTimeout(() => {
        if (document.hidden || touching.current || !fullyVisible(root) || stateRef.current.open || stateRef.current.busy || x.get() !== 0) {
          release()
          return
        }
        pending = false
        markHintSeen()
        const peek = swipeDirection(stateRef.current.rtl) * HINT_PEEK
        setHinting(true)
        // Two knocks: the second smaller, like a nudge saying "there's more here".
        void animate(x, [0, peek, 0, peek * 0.6, 0], {
          duration: 1.05,
          times: [0, 0.22, 0.48, 0.68, 1],
          ease: EASE_OUT,
        })
        hideTimer = window.setTimeout(() => setHinting(false), 2400)
      }, 700)
    }, { threshold: 0.9 })
    observer?.observe(root)
    return () => {
      hintedRows.delete(root)
      observer?.disconnect()
      window.clearTimeout(timer)
      window.clearTimeout(hideTimer)
      setHinting(false)
      release()
      // The last hinted row is gone: they left the page, so the next one peeks again.
      if (hintedRows.size === 0) hintClaimed = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, hint, reduceMotion, rtl])

  if (!enabled) return <div ref={rootRef} className={className}>{children}</div>

  const english = typeof document !== 'undefined' && document.documentElement.lang === 'en'
  const HintArrow = rtl ? ArrowRight : ArrowLeft

  return (
    <div className="relative">
      <div ref={rootRef} className={cn('relative isolate overflow-hidden', className)}>
        <Rail
          actions={actions}
          x={x}
          rtl={rtl}
          widthRef={widthRef}
          open={open}
          busy={busy}
          armed={armed}
          confirmed={confirmed}
          leaving={leaving}
          onRun={(action) => void run(action)}
        />
        <motion.div style={{ x }} className="relative z-10 touch-pan-y bg-inherit">
          {children}
        </motion.div>
      </div>
      {/* Inside the row's own box: lists clip (overflow, sticky headers) and
          stack later rows over earlier ones, so outside it would get cut. */}
      <AnimatePresence>
        {hinting && (
          <motion.span
            key="hint"
            aria-hidden="true"
            initial={{ opacity: 0, y: 4, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 4, scale: 0.96 }}
            transition={{ duration: 0.2, ease: EASE_OUT }}
            className="pointer-events-none absolute inset-x-0 bottom-1.5 z-20 mx-auto flex w-max items-center gap-1 rounded-full bg-black px-2.5 py-1 text-[11px] font-bold leading-4 text-white shadow-[0_4px_14px_rgba(0,0,0,0.18)]"
          >
            <HintArrow className="size-3" aria-hidden="true" />
            <span dir="auto">{hintLabel ?? (english ? 'Swipe for options' : 'برای گزینه‌ها بکشید')}</span>
          </motion.span>
        )}
      </AnimatePresence>
    </div>
  )
}

function Rail({
  actions,
  x,
  rtl,
  widthRef,
  open,
  busy,
  armed,
  confirmed,
  leaving,
  onRun,
}: {
  actions: SwipeAction[]
  x: MotionValue<number>
  rtl: boolean
  widthRef: MutableRefObject<number>
  open: boolean
  busy: boolean
  armed: boolean
  confirmed: string | null
  leaving: string | null
  onRun: (action: SwipeAction) => void
}) {
  const reduceMotion = useReducedMotion()
  // The rail is at the inline end: the physical left in Persian.
  const onLeft = rtl
  const railWidth = actions.length * ACTION_WIDTH
  // Visible only while the row moves toward the rail.
  const opacity = useTransform(x, (value) => ((onLeft ? value > 0 : value < 0) ? 1 : 0))
  const width = useTransform(x, (value) => Math.max(railWidth, Math.abs(value)) + RAIL_TUCK)
  const first = actions[0]
  const liquid = first.tone === 'danger' && Boolean(first.onRemoved)
  // The goo neck: past the rail the edge pill thins as it is pulled, then the
  // target jumps back to full the moment it arms and the spring wobbles: the snap.
  const neckTarget = useTransform(x, (value) => {
    const pulled = Math.abs(value)
    const snapAt = widthRef.current * FULL_SWIPE
    if (!snapAt || pulled <= railWidth || pulled >= snapAt) return 1
    return 1 - NECK_THIN * ((pulled - railWidth) / (snapAt - railWidth))
  })
  const neck = useSpring(neckTarget, NECK)

  // Laid out physically (dir="ltr") so the first action always sits at the
  // screen edge. Past the rail's own width the edge action stretches with the
  // drag; armed, it takes the whole rail. The rail runs RAIL_TUCK under the
  // row so the row's rounded corners sit on the track instead of the page.
  return (
    <motion.div
      aria-hidden={!open}
      dir="ltr"
      style={{ opacity, width, [onLeft ? 'paddingRight' : 'paddingLeft']: RAIL_TUCK }}
      className={cn(
        'pointer-events-none absolute inset-y-0 flex bg-[var(--bg-muted)]',
        onLeft ? 'left-0 flex-row' : 'right-0 flex-row-reverse',
      )}
    >
      {actions.map((action, index) => {
        const Icon = action.icon
        const edge = index === 0
        const flex = edge ? (armed ? '1 1 0px' : `1 1 ${ACTION_WIDTH}px`) : armed ? '0 0 0px' : `0 0 ${ACTION_WIDTH}px`
        const gooey = edge && liquid && !reduceMotion
        const popping = gooey && leaving === action.key
        const done = confirmed === action.key
        return (
          <motion.button
            key={action.key}
            type="button"
            data-swipe-action=""
            disabled={busy}
            aria-label={action.label}
            tabIndex={open ? 0 : -1}
            onClick={(event) => {
              event.stopPropagation()
              onRun(action)
            }}
            className={cn(
              'group relative flex h-full min-w-0 overflow-hidden p-1 text-white transition-[flex] duration-200 ease-out focus-visible:outline-none motion-reduce:transition-none',
              // The icon stays at the screen edge while the pill stretches toward the finger.
              onLeft ? 'justify-start' : 'justify-end',
              open && 'pointer-events-auto',
            )}
            style={{ flex }}
          >
            {/* The pill. Liquid: thins as it is pulled, then snaps off toward the edge. */}
            <motion.span
              aria-hidden="true"
              className={cn('absolute inset-1 rounded-[1.125rem] ring-inset ring-white group-focus-visible:ring-2', TONE[action.tone ?? 'neutral'])}
              style={{ scaleY: gooey ? neck : 1, originX: onLeft ? 0 : 1 }}
              initial={false}
              animate={popping ? { scaleX: 0.18, opacity: 0 } : { scaleX: 1, opacity: 1 }}
              transition={popping ? { duration: 0.16, ease: EASE_OUT } : { duration: 0 }}
            />
            {popping && (
              // The drop it leaves behind swells and pops.
              <motion.span
                aria-hidden="true"
                className="absolute top-[calc(50%-6px)] size-3 rounded-full bg-[#dc2626]"
                style={{ [onLeft ? 'left' : 'right']: ACTION_WIDTH / 2 - 2 }}
                initial={{ scale: 0.6, opacity: 1 }}
                animate={{ scale: [0.6, 1.25, 2.1], opacity: [1, 1, 0] }}
                transition={{ duration: 0.34, times: [0, 0.4, 1], ease: EASE_OUT }}
              />
            )}
            <motion.span
              dir="auto"
              className="relative flex h-full shrink-0 flex-col items-center justify-center gap-1 px-1 text-[12px] font-bold"
              style={{ width: ACTION_WIDTH - 8 }}
              initial={false}
              animate={{ opacity: popping ? 0 : 1 }}
              transition={{ duration: 0.12 }}
            >
              <motion.span
                className="relative flex"
                animate={{ scale: reduceMotion ? 1 : done ? [1, 1.32, 1] : edge && armed ? 1.18 : 1 }}
                transition={done ? { duration: 0.36, times: [0, 0.4, 1], ease: EASE_DRAWER } : SNAP}
              >
                <Icon className="h-5 w-5" aria-hidden="true" />
              </motion.span>
              <span className="relative max-w-full text-center leading-tight">{action.label}</span>
            </motion.span>
          </motion.button>
        )
      })}
      {armed && first && <span className="sr-only">{first.label}</span>}
    </motion.div>
  )
}

/**
 * Inline undo for a row that was swiped away: a strip in the row's place with
 * a draining timer line and an Undo button. Pair the restored row with
 * `swipeRestoreMotion()` so it slides back in from where it left.
 */
export function SwipeUndoStrip({
  message,
  undoLabel,
  undoAriaLabel,
  expiresAt,
  busy = false,
  failed = false,
  icon: UndoIcon,
  busyIcon: BusyIcon,
  onUndo,
}: {
  message: string
  undoLabel: string
  undoAriaLabel?: string
  expiresAt: number
  busy?: boolean
  failed?: boolean
  icon: LucideIcon
  busyIcon: LucideIcon
  onUndo: () => void
}) {
  const reduceMotion = useReducedMotion()
  return (
    <motion.div
      initial={reduceMotion ? false : { opacity: 0, scale: 0.985 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ duration: reduceMotion ? 0 : 0.18, ease: EASE_OUT }}
      className="relative flex min-h-14 items-center gap-2 overflow-hidden rounded-card border border-[var(--border-subtle)] bg-white ps-3 pe-1.5"
    >
      <p role={failed ? 'alert' : 'status'} className="min-w-0 flex-1 truncate text-xs font-medium text-[var(--text-secondary)]" title={message}>
        {message}
      </p>
      <button
        type="button"
        disabled={busy}
        onClick={onUndo}
        aria-label={undoAriaLabel ?? undoLabel}
        className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-control px-2.5 text-xs font-bold text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] disabled:opacity-60"
      >
        {busy
          ? <BusyIcon className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
          : <UndoIcon className="size-4 rtl:-scale-x-100" aria-hidden="true" />}
        {undoLabel}
      </button>
      {!reduceMotion && (
        <motion.span
          aria-hidden="true"
          initial={{ scaleX: 1 }}
          animate={{ scaleX: 0 }}
          transition={{ duration: Math.max(0, expiresAt - Date.now()) / 1000, ease: 'linear' }}
          className="pointer-events-none absolute inset-x-0 bottom-0 h-0.5 origin-left bg-[var(--border-strong)] rtl:origin-right"
        />
      )}
    </motion.div>
  )
}

export const SWIPE_RESTORED = { x: 0, opacity: 1 }

/**
 * Where a row coming back after Undo starts: the side it was swiped out to.
 * Pass as `initial` with `animate={SWIPE_RESTORED}` on a motion.div whose
 * parent clips x.
 */
export function swipeRestoreMotion(reduceMotion: boolean | null) {
  if (reduceMotion) return { initial: { x: 0, opacity: 0 }, transition: { duration: 0.18 } }
  return { initial: { x: `${swipeDirection(isRtl()) * 100}%`, opacity: 1 }, transition: { duration: 0.3, ease: EASE_DRAWER } }
}
