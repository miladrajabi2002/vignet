import Link from 'next/link'
import type { ReactNode } from 'react'
import { progressStyle } from '@/lib/motion'
import { cn } from '@/lib/utils'

/* Shared pieces of the overview: the card, its heading row, the arrow link and the chip. */

export type Tone = 'ok' | 'warn' | 'bad' | 'neutral' | 'signal'

const CHIP: Record<Tone, string> = {
  ok: 'ui-chip-ok',
  warn: 'ui-chip-warn',
  bad: 'ui-chip-danger',
  neutral: 'ui-chip-neutral',
  signal: 'ui-chip-signal',
}

export function Chip({ tone, children, className }: { tone: Tone; children: ReactNode; className?: string }) {
  return <span className={cn('ui-chip whitespace-nowrap tabular-nums', CHIP[tone], className)}>{children}</span>
}

export function OvCard({ children, className, id, label }: { children: ReactNode; className?: string; id?: string; label?: string }) {
  return (
    // OV-x1: the same surface, radius and shadow as every other card in the panel.
    <section id={id} aria-label={label} className={cn('spatial-surface min-w-0 rounded-card', className)}>
      {children}
    </section>
  )
}

export function OvHead({ title, chip, link, children, className }: {
  title: string
  chip?: { tone: Tone; text: string } | null
  link?: { href: string; label: string } | null
  /** Extra controls between the title and the link (a segmented toggle). */
  children?: ReactNode
  className?: string
}) {
  return (
    <div className={cn('flex flex-wrap items-center gap-x-3 gap-y-2', className)}>
      <h2 className="m-0 text-[15.5px] font-bold leading-6 text-[var(--text-primary)]">{title}</h2>
      {chip ? <Chip tone={chip.tone}>{chip.text}</Chip> : null}
      {children}
      {link ? <ArrowLink href={link.href} className="ms-auto">{link.label}</ArrowLink> : null}
    </div>
  )
}

/** «همه ←»: the arrow points the way the page reads. */
export function ArrowLink({ href, children, className }: { href: string; children: ReactNode; className?: string }) {
  return (
    <Link href={href} className={cn('inline-flex min-h-8 items-center whitespace-nowrap text-[12.5px] font-bold text-[var(--text-primary)] hover:text-black', className)}>
      {children}
      <span aria-hidden className="ms-1 rtl:inline ltr:hidden">←</span>
      <span aria-hidden className="ms-1 rtl:hidden ltr:inline">→</span>
    </Link>
  )
}

/** The plain bordered button; `ink` is the one dark call to action. */
export function OvButton({ href, children, ink, className }: { href: string; children: ReactNode; ink?: boolean; className?: string }) {
  return (
    <Link
      href={href}
      className={cn(
        'inline-flex min-h-[34px] items-center justify-center gap-1.5 whitespace-nowrap rounded-[10px] border px-3 text-[12.5px] font-bold transition-colors max-lg:min-h-11 max-lg:rounded-xl max-lg:px-3.5',
        ink ? 'border-black bg-black text-white hover:bg-black hover:text-white' : 'border-[rgba(17,17,17,.1)] bg-white text-[var(--text-primary)] hover:border-[rgba(17,17,17,.28)]',
        className,
      )}
    >
      {children}
    </Link>
  )
}

/** A thin progress bar; `value` is 0–100. */
export function Bar({ value, color = '#111', className }: { value: number; color?: string; className?: string }) {
  return (
    <span className={cn('block h-1.5 overflow-hidden rounded-full bg-[var(--bg-hover)]', className)}>
      <span className="progress-fill block h-full rounded-full" style={progressStyle(value, { background: color, transitionDuration: 'var(--motion-reveal)' })} />
    </span>
  )
}
