'use client'

import { useEffect, useRef, useState, type MouseEvent, type PointerEvent } from 'react'
import { haptic } from '@/lib/haptics'

const DELAY = 420
const MOVE_TOLERANCE = 8

/**
 * Touch long-press for list rows (it starts multi-select). Mouse pointers are
 * ignored: desktop has checkboxes and Shift+click.
 *
 * - The press arms after 420ms with a 10ms tick on Android. While held, the
 *   row reports `holding` so it can sink slightly.
 * - Moving more than 8px first (a scroll, or a swipe-row gesture) cancels it.
 * - The click that follows a fired press is swallowed, so the row's link or
 *   tap action does not also run. The iOS callout menu is suppressed too.
 *
 *   const press = useLongPress(() => selection.toggle(id, { value: true }))
 *   <div {...press.handlers} data-holding={press.holding || undefined}>…</div>
 */
export function useLongPress(onLongPress: () => void, { enabled = true }: { enabled?: boolean } = {}) {
  const callback = useRef(onLongPress)
  callback.current = onLongPress
  const state = useRef<{ x: number; y: number; timer: ReturnType<typeof setTimeout>; fired: boolean } | null>(null)
  const swallowClickUntil = useRef(0)
  const [holding, setHolding] = useState(false)

  const releaseGuard = useRef<(() => void) | null>(null)

  useEffect(() => () => {
    if (state.current) clearTimeout(state.current.timer)
    releaseGuard.current?.()
  }, [])

  // Android starts its own text selection on a long touch, even next to an
  // unselectable row. While a press is held (and briefly after it fires) the
  // document refuses to start one, and any range it made is dropped.
  function guardSelection() {
    releaseGuard.current?.()
    const block = (event: Event) => event.preventDefault()
    document.addEventListener('selectstart', block, true)
    releaseGuard.current = () => {
      document.removeEventListener('selectstart', block, true)
      releaseGuard.current = null
    }
  }

  function clearTextSelection() {
    const selection = window.getSelection()
    if (selection && !selection.isCollapsed) selection.removeAllRanges()
  }

  function cancel() {
    releaseGuard.current?.()
    if (!state.current) return
    clearTimeout(state.current.timer)
    state.current = null
    setHolding(false)
  }

  function finish() {
    if (state.current?.fired) {
      state.current = null
      clearTextSelection()
      const release = releaseGuard.current
      window.setTimeout(() => {
        if (releaseGuard.current === release) release?.()
      }, 300)
      return
    }
    cancel()
  }

  const handlers = {
    onPointerDown(event: PointerEvent) {
      if (!enabled || event.pointerType === 'mouse' || event.button !== 0) return
      cancel()
      guardSelection()
      const entry = {
        x: event.clientX,
        y: event.clientY,
        fired: false,
        timer: setTimeout(() => {
          if (!state.current) return
          state.current.fired = true
          swallowClickUntil.current = performance.now() + 700
          setHolding(false)
          clearTextSelection()
          haptic('impact')
          callback.current()
        }, DELAY),
      }
      state.current = entry
      setHolding(true)
    },
    onPointerMove(event: PointerEvent) {
      const entry = state.current
      if (!entry || entry.fired) return
      if (Math.hypot(event.clientX - entry.x, event.clientY - entry.y) > MOVE_TOLERANCE) cancel()
    },
    onPointerUp: finish,
    // Android may cancel the pointer once its own long-press kicks in; after
    // ours has fired that is the end of the press, not an abort.
    onPointerCancel: finish,
    onPointerLeave: finish,
    onContextMenu(event: MouseEvent) {
      if (enabled && (state.current || performance.now() < swallowClickUntil.current)) event.preventDefault()
    },
    onClickCapture(event: MouseEvent) {
      if (performance.now() < swallowClickUntil.current) {
        swallowClickUntil.current = 0
        event.preventDefault()
        event.stopPropagation()
      }
    },
  }

  return { handlers, holding }
}
