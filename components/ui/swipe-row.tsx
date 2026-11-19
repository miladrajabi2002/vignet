'use client'

import { type ReactNode, useEffect, useRef, useState } from 'react'
import { animate, motion, useMotionValue, useReducedMotion, useTransform, type MotionValue } from 'framer-motion'
import type { LucideIcon } from 'lucide-react'
import { cn } from '@/lib/utils'

/**
 * Swipe actions for list rows on touch screens (Mail-style).
 *
 *   • Swipe toward the reading start (right→left in English, left→right in
 *     Persian) to reveal the `trailing` actions; the other way reveals
 *     `leading` ones. Positions are logical, so RTL mirrors itself.
 *   • Release past half the action rail → the rail stays open; a long swipe
 *     (past FULL_SWIPE of the row) runs the side's first action directly,
 *     with a haptic tick on Android as it arms.
 *   • A gesture is claimed only once it is clearly horizontal, so vertical
 *     scrolling never fights it, and touches starting at the screen edge are
 *     left to the browser's back gesture.
 *   • One row is open at a time; scrolling, tapping elsewhere or tapping the
 *     row closes it. Rows do nothing on mouse/trackpad devices, so every
 *     action must also exist in the row's own menu or detail sheet.
 *   • With `hint`, the first such row on screen peeks its actions every time
 *     the page (or panel) holding the rows opens, unless the person has
 *     already swiped one there.
 *   • After a successful removal the row slides out before its replacement
 *     renders. Other actions spring back with a short confirmation.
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
const HINT_PEEK = 56
/** The rail runs this far under the row, so its rounded corners never show a gap. */
const RAIL_TUCK = 28

const TONE: Record<NonNullable<SwipeAction['tone']>, string> = {
  danger: 'bg-[#dc2626] text-white',
  brand: 'bg-[#111111] text-white',
  ok: 'bg-[#059669] text-white',
  neutral: 'bg-[#6b7280] text-white',
}

/** The row currently open, so opening another closes it. */
let openRow: { close: () => void } | null = null
/**
 * One peek per page, taken by the first hinted row that scrolls into view (or
 * by the person swiping a row first). Freed once every hinted row has
 * unmounted, i.e. they left the page, so coming back peeks again.
 */
let hintClaimed = false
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
  leading = [],
  trailing = [],
  disabled = false,
  hint = false,
  className,
  children,
}: {
  leading?: SwipeAction[]
  trailing?: SwipeAction[]
  disabled?: boolean
  /** Peek the actions once when this row first shows, to teach the gesture. */
  hint?: boolean
  /** Shape of the row (rounding, border) — the rails are clipped to it. */
  className?: string
  children: ReactNode
}) {
  const coarse = useCoarsePointer()
  const reduceMotion = useReducedMotion()
  const rootRef = useRef<HTMLDivElement>(null)
  const touching = useRef(false)
  const x = useMotionValue(0)
  const [rtl, setRtl] = useState(false)
  const [openSide, setOpenSide] = useState<'leading' | 'trailing' | null>(null)
  const [armed, setArmed] = useState<'leading' | 'trailing' | null>(null)
  const [busy, setBusy] = useState(false)
  /** The side whose action just ran, so its icon pops while the row returns. */
  const [confirmed, setConfirmed] = useState<'leading' | 'trailing' | null>(null)
  // A row stays swipeable until its own action finishes, even if the action
  // disables it on the way (mark read), so the return animation is not cut off.
  const enabled = coarse && (!disabled || busy || confirmed !== null) && (leading.length > 0 || trailing.length > 0)

  useEffect(() => {
    if (!confirmed) return
    const timer = window.setTimeout(() => setConfirmed(null), 360)
    return () => window.clearTimeout(timer)
  }, [confirmed])

  // Physical side of each logical rail: positive x reveals the left edge.
  const sideForX = (value: number): 'leading' | 'trailing' | null => {
    if (value === 0) return null
    const revealsLeft = value > 0
    return revealsLeft === rtl ? 'trailing' : 'leading'
  }
  const signFor = (side: 'leading' | 'trailing') => ((side === 'trailing') === rtl ? 1 : -1)
  const stateRef = useRef({ leading, trailing, rtl, openSide, busy })
  stateRef.current = { leading, trailing, rtl, openSide, busy }
  const actionsFor = (side: 'leading' | 'trailing') => (side === 'leading' ? stateRef.current.leading : stateRef.current.trailing)
  // Stable identity for the open-row registry; `close` itself changes every render.
  const handle = useRef({ close: () => {} }).current

  function settle(target: number, side: 'leading' | 'trailing' | null, velocity = 0) {
    setOpenSide(side)
    animate(x, target, reduceMotion ? { duration: 0 } : { ...SNAP, velocity })
    if (side) {
      // They found the gesture on their own; no peek for the rest of this page.
      hintClaimed = true
      if (openRow && openRow !== handle) openRow.close()
      openRow = handle
    } else if (openRow === handle) {
      openRow = null
    }
  }

  function close() {
    if (stateRef.current.busy) return
    setArmed(null)
    settle(0, null)
  }
  handle.close = close

  async function perform(action: SwipeAction) {
    try {
      return (await action.onAction()) !== false
    } catch {
      return false
    }
  }

  async function run(action: SwipeAction, side: 'leading' | 'trailing') {
    if (stateRef.current.busy) return
    stateRef.current.busy = true
    setBusy(true)
    hintClaimed = true
    if (openRow === handle) openRow = null
    const root = rootRef.current

    const ok = await perform(action)
    setOpenSide(null)
    if (ok && action.onRemoved) {
      if (root?.isConnected && !reduceMotion) {
        // A list refresh can unmount the row while its motion is in flight.
        await Promise.race([
          animate(x, signFor(side) * root.offsetWidth, { duration: 0.23, ease: [0.32, 0.72, 0, 1] }),
          new Promise<void>((resolve) => window.setTimeout(resolve, 300)),
        ])
      }
      action.onRemoved()
      return
    }
    setArmed(null)
    setConfirmed(ok ? side : null)
    stateRef.current.busy = false
    setBusy(false)
    // The outgoing spring can be caught even before the confirmation ends.
    void animate(x, 0, reduceMotion ? { duration: 0 } : { ...RETURN, delay: ok ? 0.075 : 0 })
  }

  useEffect(() => {
    setRtl(getComputedStyle(rootRef.current ?? document.documentElement).direction === 'rtl')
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
    let armedSide: 'leading' | 'trailing' | null = null

    const railWidth = (side: 'leading' | 'trailing') => actionsFor(side).length * ACTION_WIDTH

    const onTouchStart = (event: TouchEvent) => {
      suppressClick = false
      if (event.touches.length !== 1 || stateRef.current.busy || (event.target as Element).closest('[data-swipe-action]')) return
      const touch = event.touches[0]
      if (touch.clientX < EDGE_GUARD || touch.clientX > window.innerWidth - EDGE_GUARD) return
      // Catch the row mid-flight (a snap or the hint) instead of fighting it.
      touching.current = true
      x.stop()
      setConfirmed(null)
      start = { x: touch.clientX, y: touch.clientY, offset: x.get(), t: performance.now() }
      mode = 'pending'
      lastX = touch.clientX
      lastT = start.t
      velocity = 0
      armedSide = null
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
      const side = sideForX(next)
      const width = root.offsetWidth
      if (!side || actionsFor(side).length === 0) {
        next = Math.sign(next) * Math.min(16, Math.abs(next) * 0.15)
      } else if (Math.abs(next) > width * 0.92) {
        next = Math.sign(next) * (width * 0.92 + (Math.abs(next) - width * 0.92) * 0.15)
      }
      x.set(next)

      const first = side && actionsFor(side)[0]
      const nextArmed = first && first.fullSwipe !== false && Math.abs(next) > width * FULL_SWIPE ? side : null
      if (nextArmed !== armedSide) {
        armedSide = nextArmed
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
        if (!stateRef.current.openSide && x.get() !== 0) handle.close()
        return
      }
      suppressClick = true
      window.clearTimeout(suppressTimer)
      suppressTimer = window.setTimeout(() => { suppressClick = false }, 400)

      const offset = x.get()
      const side = sideForX(offset)
      const width = root.offsetWidth
      if (!side || actionsFor(side).length === 0) {
        handle.close()
        return
      }
      const first = actionsFor(side)[0]
      if (first && first.fullSwipe !== false && Math.abs(offset) > width * FULL_SWIPE) {
        void run(first, side)
        return
      }
      const rail = railWidth(side)
      if (performance.now() - lastT > 80) velocity = 0
      const towardOpen = Math.sign(velocity) === Math.sign(offset)
      setArmed(null)
      if (Math.abs(offset) > rail / 2 || (towardOpen && Math.abs(velocity) > OPEN_VELOCITY)) {
        // A long throw can put the foreground beyond the rail's resting point.
        const target = signFor(side) * rail
        settle(target, side, Math.sign(target - offset) === Math.sign(velocity) ? velocity : 0)
      } else {
        settle(0, null, towardOpen ? 0 : velocity)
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
      if (suppressClick || stateRef.current.openSide || stateRef.current.busy) {
        event.preventDefault()
        event.stopPropagation()
        suppressClick = false
        if (stateRef.current.openSide) handle.close()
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
    if (!openSide) return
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
  }, [openSide])

  useEffect(() => () => {
    if (openRow === handle) openRow = null
  }, [handle])

  // The peek: nudge the row toward its first rail and back, once it is in view.
  useEffect(() => {
    const root = rootRef.current
    if (!enabled || !hint || !root) return
    // Tracked even when this row won't peek, so the page only counts as left
    // once its last hinted row is gone.
    hintedRows.add(root)
    const side = stateRef.current.leading.length ? 'leading' : 'trailing'
    let timer = 0
    // Claimed but not yet played. A row that re-renders, unmounts or cannot
    // play hands the claim back, so a live list refresh or a re-render in the
    // first 0.7s does not swallow the page's hint.
    let pending = false
    const release = () => {
      if (!pending) return
      pending = false
      hintClaimed = false
    }
    const observer = reduceMotion || hintClaimed ? null : new IntersectionObserver(([entry]) => {
      if (!entry?.isIntersecting || entry.intersectionRatio < 0.9 || hintClaimed) return
      if (rowAboveIsVisible(root)) return
      hintClaimed = true
      pending = true
      observer?.disconnect()
      timer = window.setTimeout(() => {
        if (document.hidden || touching.current || !fullyVisible(root) || stateRef.current.openSide || stateRef.current.busy || x.get() !== 0) {
          release()
          return
        }
        pending = false
        const peek = signFor(side) * HINT_PEEK
        void animate(x, peek, {
          ...SNAP,
          onComplete: () => void animate(x, 0, { ...RETURN, delay: 0.23 }),
        })
      }, 700)
    }, { threshold: 0.9 })
    observer?.observe(root)
    return () => {
      hintedRows.delete(root)
      observer?.disconnect()
      window.clearTimeout(timer)
      release()
      // The last hinted row is gone: they left the page, so the next one peeks again.
      if (hintedRows.size === 0) hintClaimed = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, hint, reduceMotion, rtl])

  if (!enabled) return <div ref={rootRef} className={className}>{children}</div>

  return (
    <div ref={rootRef} className={cn('relative isolate overflow-hidden', className)}>
      {(['leading', 'trailing'] as const).map((side) => {
        const actions = actionsFor(side)
        if (!actions.length) return null
        // Leading sits at the inline start, trailing at the inline end.
        return (
          <Rail
            key={side}
            side={side}
            actions={actions}
            x={x}
            rtl={rtl}
            open={openSide === side}
            busy={busy}
            armed={armed === side}
            confirmed={confirmed === side}
            onRun={(action) => void run(action, side)}
          />
        )
      })}
      <motion.div style={{ x }} className="relative z-10 touch-pan-y bg-inherit">
        {children}
      </motion.div>
    </div>
  )
}

function Rail({
  side,
  actions,
  x,
  rtl,
  open,
  busy,
  armed,
  confirmed,
  onRun,
}: {
  side: 'leading' | 'trailing'
  actions: SwipeAction[]
  x: MotionValue<number>
  rtl: boolean
  open: boolean
  busy: boolean
  armed: boolean
  confirmed: boolean
  onRun: (action: SwipeAction) => void
}) {
  const reduceMotion = useReducedMotion()
  // Visible only while the row moves toward this rail.
  const onLeft = (side === 'trailing') === rtl
  const opacity = useTransform(x, (value) => ((onLeft ? value > 0 : value < 0) ? 1 : 0))
  const width = useTransform(x, (value) => Math.max(actions.length * ACTION_WIDTH, Math.abs(value)) + RAIL_TUCK)
  const buttonOffset = useTransform(x, (value) => {
    const direction = onLeft ? 1 : -1
    return direction * Math.max(0, direction * value - ACTION_WIDTH)
  })
  const liquidScale = useTransform(x, (value) => Math.min(2.9, Math.max(0.4, Math.abs(value) / ACTION_WIDTH)))
  const first = actions[0]
  const single = actions.length === 1
  const liquid = single && first.tone === 'danger' && Boolean(first.onRemoved)
  // The tucked strip under the row touches the action nearest the row.
  const edge = armed ? first : actions[actions.length - 1]

  // Laid out physically (dir="ltr") so the first action always sits at the
  // screen edge. Past the rail's own width the buttons stretch with the drag,
  // so no gap opens behind the row; armed, the first one takes it all. The
  // rail runs RAIL_TUCK under the row (padding in the edge action's colour),
  // so the row's rounded corners sit on colour instead of the page. A single
  // button can follow the edge on a fixed-width rail with just a transform.
  return (
    <motion.div
      aria-hidden={!open}
      dir="ltr"
      style={{ opacity, width: single ? '100%' : width, [onLeft ? 'paddingRight' : 'paddingLeft']: single ? 0 : RAIL_TUCK }}
      className={cn(
        'pointer-events-none absolute inset-y-0 flex',
        onLeft ? 'left-0 flex-row' : 'right-0 flex-row-reverse',
        liquid ? 'bg-[#a41435]' : edge && TONE[edge.tone ?? 'neutral'],
      )}
    >
      {actions.map((action, index) => {
        const Icon = action.icon
        const flex = single ? `0 0 ${ACTION_WIDTH}px` : armed ? (index === 0 ? '1 1 0px' : '0 0 0px') : `1 1 ${ACTION_WIDTH}px`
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
              'relative flex h-full min-w-0 overflow-hidden transition-[flex] duration-200 ease-out focus-visible:outline focus-visible:-outline-offset-2 focus-visible:outline-white motion-reduce:transition-none',
              // The label rides along the row's edge as the button stretches.
              onLeft ? 'justify-end' : 'justify-start',
              liquid ? 'text-white' : TONE[action.tone ?? 'neutral'],
              open && 'pointer-events-auto',
            )}
            style={{ flex, x: single ? buttonOffset : undefined }}
          >
            <span
              dir="auto"
              className="relative flex h-full shrink-0 flex-col items-center justify-center gap-1 px-1 text-[12px] font-bold"
              style={{ width: ACTION_WIDTH }}
            >
              {liquid && (
                <motion.span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 m-auto h-[calc(100%-8px)] w-[calc(100%-8px)] rounded-[1.125rem] bg-[#c82046]"
                  style={{ scaleX: reduceMotion ? 1 : liquidScale, originX: onLeft ? 1 : 0 }}
                />
              )}
              <motion.span
                className="relative flex"
                animate={{ scale: index > 0 || reduceMotion ? 1 : confirmed ? [1, 1.32, 1] : armed ? 1.18 : 1 }}
                transition={confirmed ? { duration: 0.36, times: [0, 0.4, 1], ease: [0.32, 0.72, 0, 1] } : SNAP}
              >
                <Icon className="h-5 w-5" aria-hidden="true" />
              </motion.span>
              <span className="relative max-w-full text-center leading-tight">{action.label}</span>
            </span>
          </motion.button>
        )
      })}
      {armed && first && <span className="sr-only">{first.label}</span>}
    </motion.div>
  )
}
