import type { CSSProperties, ReactNode } from 'react'
import { cn } from '@/lib/utils'

/**
 * Spinner — for waits whose result is not known in advance (a list that may
 * be empty, a step that may differ, a server check). When the shape of the
 * coming content IS known, use a Skeleton instead (components/ui/skeleton).
 *
 * A faint track, one arc that breathes (grows and shrinks) while it turns,
 * and a softer echo of that arc a beat behind it as a fading tail. Pure
 * SVG + CSS (`.ui-spinner*` in globals.css), no hooks, so it is safe inside
 * Suspense fallbacks and server components. Colour follows `currentColor`.
 * Reduced motion: the animation stops and a still arc stays visible.
 */
export function Spinner({
  size = 16,
  className,
  style,
  label,
}: {
  /** Rendered size in px. */
  size?: number
  className?: string
  style?: CSSProperties
  /** Screen-reader text. Omit when the surrounding UI already says it is loading. */
  label?: string
}) {
  // Keep the stroke near 1.75px whatever the size: thin reads as premium,
  // and only large spinners get a touch more weight.
  const stroke = ((size >= 28 ? 2.25 : 1.75) * 24) / size
  return (
    <span
      className={cn('ui-spinner inline-flex shrink-0', className)}
      style={{ width: size, height: size, ...style }}
      {...(label ? { role: 'status' } : { 'aria-hidden': true })}
    >
      <svg viewBox="0 0 24 24" width={size} height={size} fill="none" aria-hidden="true" className="ui-spinner__svg">
        <circle cx="12" cy="12" r="9.5" stroke="currentColor" strokeWidth={stroke} className="ui-spinner__track" />
        <circle cx="12" cy="12" r="9.5" pathLength={100} stroke="currentColor" strokeWidth={stroke} strokeLinecap="round" className="ui-spinner__tail" />
        <circle cx="12" cy="12" r="9.5" pathLength={100} stroke="currentColor" strokeWidth={stroke} strokeLinecap="round" className="ui-spinner__arc" />
      </svg>
      {label ? <span className="sr-only">{label}</span> : null}
    </span>
  )
}

/**
 * A content area that is loading: the spinner centred in the space the
 * content will take, with an optional quiet caption. Pass `minHeight` so the
 * box keeps its size and nothing jumps when the content arrives.
 */
export function LoadingBlock({
  label,
  minHeight = 96,
  size = 20,
  className,
  children,
}: {
  /** Visible caption under the spinner (also announced). */
  label?: ReactNode
  minHeight?: number | string
  size?: number
  className?: string
  children?: ReactNode
}) {
  return (
    <div
      // Only a live region when there is something to announce; a bare
      // spinner inside an already-labelled loading view stays silent.
      {...(label || children ? { role: 'status', 'aria-live': 'polite' as const } : { 'aria-busy': true })}
      className={cn('flex flex-col items-center justify-center gap-3 text-[var(--text-muted)]', className)}
      style={{ minHeight }}
    >
      <Spinner size={size} />
      {label ? <span className="ui-spinner-caption text-xs leading-5">{label}</span> : null}
      {children}
    </div>
  )
}
