'use client'

import { forwardRef, useEffect, useState, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { Loader2 } from '@/components/ui/icons'
import { cn } from '@/lib/utils'
import { BUTTON_BASE, BUTTON_SIZES, BUTTON_VARIANTS, type ButtonSize, type ButtonVariant } from './button-styles'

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

export type { ButtonSize, ButtonVariant } from './button-styles'

const SPINNER_DELAY_MS = 300
const SPINNER_MIN_MS = 500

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
          BUTTON_BASE,
          BUTTON_VARIANTS[variant],
          BUTTON_SIZES[size],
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
