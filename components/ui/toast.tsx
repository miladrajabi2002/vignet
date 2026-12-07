'use client'

import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type MouseEvent, type ReactNode, type Ref } from 'react'
import { Toaster, toast as sonner } from 'sonner'
import { Check, CircleAlert, Info, Loader2, MessageSquareText, RotateCcw, Undo2 } from '@/components/ui/icons'
import { cn } from '@/lib/utils'

/**
 * The one toast of the app (dashboard, admin, login). Every transient
 * message — undo after a delete, saved / failed, a new notification, the
 * install / enable-alerts prompt — renders this component through
 * `notify.*` (lib/notify.tsx). Nothing else draws a floating toast.
 *
 * Shape: a warm-black pill. Start: a ring that empties as the toast's time
 * runs out (with the seconds inside for undo, the kind's icon otherwise).
 * Middle: title + optional one-line description. End: at most one solid
 * action and one quiet action. There is no ✕ — the timer closes it, a swipe
 * or Esc closes it sooner.
 *
 * Placement (AppToaster): phones → bottom, just above the bottom navigation;
 * desktop (md+) → top centre. Sonner supplies the stack, swipe and focus
 * handling; this file owns the look and the timer, so the ring and the
 * real dismissal can never drift apart.
 */

export type ToastKind = 'success' | 'error' | 'info' | 'loading' | 'undo' | 'message' | 'prompt'

export interface ToastAction {
  label: string
  /** Returning a promise shows a spinner on the button until it settles. */
  onClick: (event: MouseEvent<HTMLButtonElement>) => unknown
  icon?: 'undo' | 'retry'
}

export interface ToastCancel {
  label: string
  onClick?: () => void
}

export interface VToastProps {
  id: string | number
  /** Bumped on every show/update so the timer restarts for the new content. */
  rev: number
  kind: ToastKind
  title: ReactNode
  description?: ReactNode
  icon?: ReactNode
  action?: ToastAction
  cancel?: ToastCancel
  /** Milliseconds; Infinity keeps it until answered or dismissed. */
  duration: number
}

// ── Pause: mouse hover over the stack, keyboard focus inside it, or a hidden tab.
// Touch is ignored on purpose: a tap fires pointerover without a matching
// pointerout, which would freeze the toast on screen.
const TOASTER = '[data-sonner-toaster]'
const pause = { hover: false, focus: false, hidden: false }
const listeners = new Set<() => void>()
function setPause(key: keyof typeof pause, value: boolean) {
  if (pause[key] === value) return
  pause[key] = value
  listeners.forEach((listener) => listener())
}
function subscribePause(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}
// A focused button that re-renders away (undo → restoring) or unmounts
// fires no focusout, so the focus flag is re-read after every toast render.
function syncFocusPause() {
  if (typeof document === 'undefined') return
  setPause('focus', Boolean(document.activeElement?.closest(TOASTER)))
}
function useToastPaused() {
  return useSyncExternalStore(subscribePause, () => pause.hover || pause.focus || pause.hidden, () => false)
}

function useMinWidth(px: number) {
  return useSyncExternalStore(
    (onChange) => {
      const query = window.matchMedia(`(min-width: ${px}px)`)
      query.addEventListener('change', onChange)
      return () => query.removeEventListener('change', onChange)
    },
    () => window.matchMedia(`(min-width: ${px}px)`).matches,
    () => false,
  )
}

export function AppToaster({ dir, label }: { dir: 'rtl' | 'ltr'; label: string }) {
  const desktop = useMinWidth(768)

  useEffect(() => {
    const onOver = (event: PointerEvent) => {
      if (event.pointerType !== 'mouse') return
      setPause('hover', Boolean((event.target as Element | null)?.closest?.(TOASTER)))
    }
    const onLeaveWindow = () => setPause('hover', false)
    const onFocus = () => {
      // focusout fires before focus lands on the next element.
      window.requestAnimationFrame(syncFocusPause)
    }
    const onVisibility = () => setPause('hidden', document.visibilityState === 'hidden')
    onVisibility()
    document.addEventListener('pointerover', onOver)
    document.documentElement.addEventListener('pointerleave', onLeaveWindow)
    document.addEventListener('focusin', onFocus)
    document.addEventListener('focusout', onFocus)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      document.removeEventListener('pointerover', onOver)
      document.documentElement.removeEventListener('pointerleave', onLeaveWindow)
      document.removeEventListener('focusin', onFocus)
      document.removeEventListener('focusout', onFocus)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [])

  return (
    <Toaster
      position={desktop ? 'top-center' : 'bottom-center'}
      dir={dir}
      gap={10}
      visibleToasts={3}
      // --toast-bottom (app/ui-system.css) lifts the stack above the mobile
      // bottom navigation whenever one is on screen.
      offset={desktop ? { top: 'max(1rem, env(safe-area-inset-top))' } : { bottom: 'var(--toast-bottom)' }}
      mobileOffset={{ bottom: 'var(--toast-bottom)', left: 12, right: 12 }}
      containerAriaLabel={label}
      style={{ '--width': '420px' } as CSSProperties}
      toastOptions={{ unstyled: true, className: 'w-full' }}
    />
  )
}

const numberFormat = () =>
  new Intl.NumberFormat(typeof document !== 'undefined' && document.documentElement.lang === 'en' ? 'en-US' : 'fa-IR')

function Ring({ tone, ringRef, spin }: { tone: 'strong' | 'ok' | 'err' | 'soft'; ringRef?: Ref<SVGCircleElement>; spin?: boolean }) {
  return (
    <svg
      viewBox="0 0 44 44"
      aria-hidden="true"
      className={cn('absolute inset-0 h-11 w-11 -rotate-90', spin && 'animate-[spin_0.9s_linear_infinite] motion-reduce:animate-[spin_2.4s_linear_infinite]')}
    >
      <circle cx="22" cy="22" r="20" fill="none" strokeWidth={tone === 'strong' ? 3 : 2} className={tone === 'strong' ? 'stroke-[var(--toast-track)]' : 'stroke-transparent'} />
      <circle
        ref={ringRef}
        cx="22"
        cy="22"
        r="20"
        fill="none"
        pathLength={100}
        strokeDasharray={spin ? '26 74' : '100'}
        strokeDashoffset={0}
        strokeLinecap="round"
        strokeWidth={tone === 'strong' || spin ? 3 : 2}
        className={cn(
          tone === 'ok' ? 'stroke-[var(--toast-ok)] opacity-60' : tone === 'err' ? 'stroke-[var(--toast-err)] opacity-60' : tone === 'soft' ? 'stroke-[var(--toast-ring)] opacity-50' : 'stroke-[var(--toast-ring)]',
        )}
      />
    </svg>
  )
}

export function VToast({ id, rev, kind, title, description, icon, action, cancel, duration }: VToastProps) {
  const paused = useToastPaused()
  const [busy, setBusy] = useState(false)
  const timed = Number.isFinite(duration) && kind !== 'loading' && kind !== 'prompt'
  const [secs, setSecs] = useState(() => Math.ceil(duration / 1000))
  const remaining = useRef(duration)
  const ringRef = useRef<SVGCircleElement>(null)
  const alive = useRef(true)

  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
      window.requestAnimationFrame(syncFocusPause)
    }
  }, [])
  useEffect(() => {
    window.requestAnimationFrame(syncFocusPause)
  })

  // New content → full time again.
  useEffect(() => {
    remaining.current = duration
    setSecs(Math.ceil(duration / 1000))
    ringRef.current?.setAttribute('stroke-dashoffset', '0')
  }, [rev, duration])

  useEffect(() => {
    if (!timed || paused || busy) return
    let last = performance.now()
    let frame = 0
    const step = (now: number) => {
      remaining.current -= now - last
      last = now
      const left = Math.max(0, remaining.current)
      ringRef.current?.setAttribute('stroke-dashoffset', (100 * (1 - left / duration)).toFixed(2))
      const nextSecs = Math.max(1, Math.ceil(left / 1000))
      setSecs((current) => (current === nextSecs ? current : nextSecs))
      if (left <= 0) {
        sonner.dismiss(id)
        return
      }
      frame = window.requestAnimationFrame(step)
    }
    frame = window.requestAnimationFrame(step)
    return () => window.cancelAnimationFrame(frame)
  }, [timed, paused, busy, duration, rev, id])

  async function run(event: MouseEvent<HTMLButtonElement>) {
    if (!action || busy) return
    const result = action.onClick(event)
    if (!(result instanceof Promise)) return
    setBusy(true)
    try {
      await result
    } finally {
      if (alive.current) setBusy(false)
    }
  }

  const stacked = kind === 'prompt'
  const tone = kind === 'success' ? 'ok' : kind === 'error' ? 'err' : 'soft'
  const badge = kind === 'success' ? <Check className="h-[17px] w-[17px]" strokeWidth={2.5} />
    : kind === 'error' ? <CircleAlert className="h-[17px] w-[17px]" />
    : icon ?? (kind === 'message' ? <MessageSquareText className="h-[17px] w-[17px]" /> : <Info className="h-[17px] w-[17px]" />)

  let lead: ReactNode
  if (kind === 'loading') {
    lead = <Ring tone="strong" spin />
  } else if (kind === 'undo') {
    lead = (
      <>
        {timed && <Ring tone="strong" ringRef={ringRef} />}
        <span className="text-[15px] font-bold tabular-nums leading-none">{numberFormat().format(timed ? secs : 0)}</span>
      </>
    )
  } else if (kind === 'prompt') {
    lead = <span className="grid h-11 w-11 place-items-center rounded-control bg-snow/[0.08] [&_svg]:h-5 [&_svg]:w-5">{icon ?? <Info />}</span>
  } else {
    lead = (
      <>
        {timed && <Ring tone={tone} ringRef={ringRef} />}
        <span
          className={cn(
            'grid h-8 w-8 place-items-center rounded-full',
            kind === 'success' ? 'bg-[var(--toast-ok-soft)] text-[var(--toast-ok)]'
              : kind === 'error' ? 'bg-[var(--toast-err-soft)] text-[var(--toast-err)]'
              : 'bg-snow/[0.08] text-[var(--toast-ink)]',
          )}
        >
          {badge}
        </span>
      </>
    )
  }

  const ActionIcon = action?.icon === 'undo' ? Undo2 : action?.icon === 'retry' ? RotateCcw : null

  return (
    <div
      role={kind === 'error' ? 'alert' : undefined}
      onKeyDown={(event) => {
        if (event.key === 'Escape') sonner.dismiss(id)
      }}
      className={cn(
        'flex w-full gap-3 rounded-sheet bg-[var(--toast-bg)] p-2.5 ps-3 text-start text-[var(--toast-ink)] shadow-[var(--toast-shadow)] ring-1 ring-inset ring-[var(--toast-edge)]',
        stacked ? 'flex-wrap items-start p-3.5 ps-3.5' : 'items-center',
      )}
    >
      <span className="relative grid h-11 w-11 shrink-0 place-items-center">{lead}</span>
      <span className="min-w-0 flex-1 py-0.5">
        <span className="line-clamp-2 block text-[15px] font-bold leading-6">{title}</span>
        {description ? (
          <span className={cn('block text-[13px] leading-5 text-[var(--toast-muted)]', stacked ? '' : 'truncate')}>{description}</span>
        ) : null}
      </span>
      {(action || cancel) && (
        <span className={cn('flex shrink-0 items-center gap-1.5', stacked && 'basis-full ps-14')}>
          {action && (
            <button
              type="button"
              disabled={busy}
              onClick={(event) => void run(event)}
              className={cn(
                'spatial-press inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-control bg-[var(--toast-btn)] px-3.5 text-[15px] font-bold text-[var(--toast-btn-ink)] transition-colors hover:bg-snow focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-snow/60 disabled:opacity-70 sm:px-4',
                stacked ? 'h-10' : 'h-11',
              )}
            >
              {action.label}
              {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : ActionIcon && <ActionIcon className="h-4 w-4" aria-hidden="true" />}
            </button>
          )}
          {cancel && (
            <button
              type="button"
              onClick={() => {
                cancel.onClick?.()
                sonner.dismiss(id)
              }}
              className={cn(
                'inline-flex items-center justify-center whitespace-nowrap rounded-control px-3.5 text-[15px] font-bold text-[var(--toast-muted)] transition-colors hover:bg-snow/[0.08] hover:text-[var(--toast-ink)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-snow/60',
                stacked ? 'h-10' : 'h-11',
              )}
            >
              {cancel.label}
            </button>
          )}
        </span>
      )}
    </div>
  )
}
