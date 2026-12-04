import { cn } from '@/lib/utils'

/*
 * The shared button's classes, in a module with no 'use client', so server
 * components can style a <Link> as a button too (buttonClass). <Button>
 * (components/ui/button.tsx) draws from these same strings.
 */

export type ButtonVariant = 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger'
export type ButtonSize = 'sm' | 'md' | 'lg'

export const BUTTON_BASE =
  'spatial-press spatial-press--tight relative inline-flex items-center justify-center gap-2 rounded-[var(--radius-pill,var(--radius-control))] font-medium transition-colors ' +
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] focus-visible:ring-offset-2 ' +
  // A busy button is disabled but not faded: it is working, not unavailable.
  'disabled:cursor-not-allowed [&:disabled:not([aria-busy=true])]:opacity-40 aria-busy:cursor-progress'

export const BUTTON_VARIANTS: Record<ButtonVariant, string> = {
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

export const BUTTON_SIZES: Record<ButtonSize, string> = {
  // One height scale shared with the public site: 36 / 44 / 52.
  sm: 'min-h-9 px-3.5 text-[13px]',
  md: 'min-h-11 px-[18px] text-[15px]',
  lg: 'min-h-[52px] px-6 text-[15px]',
}

/** A link or any element that looks like the shared button. */
export function buttonClass(variant: ButtonVariant = 'primary', size: ButtonSize = 'md', className?: string) {
  return cn(BUTTON_BASE, BUTTON_VARIANTS[variant], BUTTON_SIZES[size], className)
}
