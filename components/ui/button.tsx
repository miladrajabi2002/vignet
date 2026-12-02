'use client'

import { forwardRef, useEffect, useState, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { Loader2 } from 'lucide-react'
import { cn } from '@/lib/utils'

/**
 * Shared Button primitive — the single source of truth for button geometry.
 *
 * Standardizes on the dashboard's dominant visual language:
 * --radius-control (14px), a 36 / 44 / 52 height scale, `spatial-press`
 * press affordance, ink primary fill with `--shadow-control` (the same
 * shadow the public site's btnDark uses), and the unified violet
 * `--focus-ring`. Works in RTL out of the box
 * (logical properties only, icon gap via `gap-2`).
 *
 * Loading: the button disables at once (no double submit) but keeps its full
 * colour and its width. The spinner only appears after 300ms, so a fast save
 * never flashes one, and once shown it stays at least 500ms so it never
 * flickers. While it shows, the label turns transparent underneath it, so the
 * button does not change size.
 */

export type ButtonVariant = 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger'
export type ButtonSize = 'sm' | 'md' | 'lg'

const SPINNER_DELAY_MS = 300
const SPINNER_MIN_MS = 500

const BASE =
  'spatial-press spatial-press--tight relative inline-flex items-center justify-center gap-2 rounded-[var(--radius-pill,var(--radius-control))] font-medium transition-colors ' +
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] focus-visible:ring-offset-2 ' +
  // A busy button is disabled but not faded: it is working, not unavailable.
  'disabled:cursor-not-allowed [&:disabled:not([aria-busy=true])]:opacity-40 aria-busy:cursor-progress'

const VARIANTS: Record<ButtonVariant, string> = {
  primary:
    'bg-black text-white shadow-[var(--shadow-control)] hover:bg-black/85 [--btn-fg:#fff]',
  secondary:
    'border border-[var(--border-default)] bg-white text-[var(--text-secondary)] shadow-[var(--shadow-xs)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] [--btn-fg:var(--text-primary)]',
  outline:
    'border border-[var(--border-default)] bg-transparent text-[var(--text-secondary)] hover:border-[var(--border-hover)] hover:text-[var(--text-primary)] [--btn-fg:var(--text-primary)]',
  ghost:
    'bg-transparent text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] [--btn-fg:var(--text-primary)]',
  danger:
    'bg-red-600 text-white shadow-sm hover:bg-red-500 focus-visible:ring-red-600 [--btn-fg:#fff]',
}

const SIZES: Record<ButtonSize, string> = {
  // One height scale shared with the public site: 36 / 44 / 52.
  sm: 'min-h-9 px-3.5 text-[13px]',
  md: 'min-h-11 px-[18px] text-[15px]',
  lg: 'min-h-[52px] px-6 text-[15px]',
}

/** true once `loading` has lasted 300ms; then held for at least 500ms. */
function useDelayedSpinner(loading: boolean) {
  const [shownAt, setShownAt] = useState<number | null>(null)

  useEffect(() => {
    if (loading) {
      if (shownAt !== null) return
      const timer = window.setTimeout(() => setShownAt(performance.now()), SPINNER_DELAY_MS)
      return () => window.clearTimeout(timer)
    }
    if (shownAt === null) return
    const left = SPINNER_MIN_MS - (performance.now() - shownAt)
    if (left <= 0) {
      setShownAt(null)
      return
    }
    const timer = window.setTimeout(() => setShownAt(null), left)
    return () => window.clearTimeout(timer)
  }, [loading, shownAt])

  return shownAt !== null
}

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant
  size?: ButtonSize
  /** Disables the button at once and shows a spinner if the wait passes 300ms. */
  loading?: boolean
  children?: ReactNode
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  function Button(
    { variant = 'primary', size = 'md', loading = false, disabled, className, children, type, ...rest },
    ref,
  ) {
    const spinning = useDelayedSpinner(loading)
    const busy = loading || spinning
    return (
      <button
        ref={ref}
        type={type ?? 'button'}
        disabled={disabled || busy}
        aria-busy={busy || undefined}
        className={cn(
          BASE,
          VARIANTS[variant],
          SIZES[size],
          className,
          // The label stays in place (it sets the width) but fades under the spinner.
          '[&>*:not([data-button-spinner])]:transition-opacity [&>*:not([data-button-spinner])]:duration-150',
          spinning && '!text-transparent [&>:not([data-button-spinner])]:opacity-0',
        )}
        {...rest}
      >
        {children}
        <span
          data-button-spinner
          aria-hidden="true"
          className={cn(
            'pointer-events-none absolute inset-0 grid place-items-center text-[color:var(--btn-fg)] transition-[opacity,transform] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)]',
            spinning ? 'scale-100 opacity-100' : 'scale-90 opacity-0',
          )}
        >
          <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" />
        </span>
      </button>
    )
  },
)
