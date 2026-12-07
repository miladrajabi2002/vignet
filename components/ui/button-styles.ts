import { cn } from '@/lib/utils'

/*
 * The shared button's classes, in a module with no 'use client', so server
 * components can style a <Link> as a button too (buttonClass). <Button>
 * (components/ui/button.tsx) draws from these same strings.
 */

export type ButtonVariant = 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger' | 'danger-quiet'
export type ButtonSize = 'sm' | 'md' | 'lg'

// K-2: no `transition-colors` here. As a utility it outranked .spatial-press's
// own transition list, so the press scale snapped instead of easing.
export const BUTTON_BASE =
  'spatial-press spatial-press--tight relative inline-flex items-center justify-center gap-2 rounded-[var(--radius-pill,var(--radius-control))] font-medium ' +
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
  // Solid red: only the final confirm inside a dialog.
  danger:
    'bg-red-600 text-white shadow-sm hover:bg-red-500 focus-visible:ring-red-600 [--btn-fg:#fff]',
  // Every button that starts a delete (bulk delete, clear logs, delete
  // contact…), in the user panel and the admin: a secondary button whose
  // icon is red; the whole button turns soft red on hover, press or while
  // its menu is open.
  'danger-quiet':
    'border border-[var(--border-default)] bg-white text-[var(--text-primary)] shadow-[var(--shadow-xs)] [&_svg]:text-[var(--danger-ink)] ' +
    'hover:border-[var(--danger-border)] hover:bg-[var(--danger-tint)] hover:text-[var(--danger-ink)] ' +
    'active:border-[var(--danger-border)] active:bg-[var(--danger-tint)] active:text-[var(--danger-ink)] ' +
    'aria-expanded:border-[var(--danger-border)] aria-expanded:bg-[var(--danger-tint)] aria-expanded:text-[var(--danger-ink)] [--btn-fg:var(--danger-ink)]',
}

/** The quiet delete look on a button that keeps its own layout (a tile, a full-width row). */
export const DANGER_QUIET_TONE = BUTTON_VARIANTS['danger-quiet']

/**
 * Delete as an icon in a row or card: a 40px circle with a 44px hit area,
 * grey until hover or press. Give it the 16px <Trash2> icon.
 */
export const DANGER_ICON_BUTTON =
  'spatial-press relative inline-grid size-10 shrink-0 place-items-center rounded-full text-[var(--text-muted)] ' +
  'before:absolute before:-inset-0.5 ' +
  'hover:bg-[var(--danger-soft)] hover:text-[var(--danger-ink)] active:bg-[var(--danger-soft)] active:text-[var(--danger-ink)] ' +
  'aria-expanded:bg-[var(--danger-soft)] aria-expanded:text-[var(--danger-ink)] ' +
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] disabled:cursor-not-allowed disabled:opacity-40'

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
