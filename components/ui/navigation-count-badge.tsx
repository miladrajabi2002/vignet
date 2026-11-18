'use client'

import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { RollingNumber } from '@/components/ui/rolling-number'
import { EASE } from '@/lib/motion'
import { cn } from '@/lib/utils'

/**
 * Count pill for nav items and tabs. When a count arrives it pops in (scale
 * 0.5 → 1, 200ms) and when it is cleared it shrinks away (140ms ease-in); in
 * between, only the digits that change roll, up for more and down for fewer.
 * The first paint shows the count without any motion. The digits sit in
 * windows exactly one row tall, so the number stays centred in the pill.
 */
export function NavigationCountBadge({
  count,
  locale = 'fa-IR',
  label,
  className,
}: {
  count: number
  active?: boolean
  locale?: string
  label?: string
  className?: string
}) {
  const reduceMotion = useReducedMotion()
  const formatter = new Intl.NumberFormat(locale)
  const displayCount = count > 99 ? `${formatter.format(99)}+` : formatter.format(count)

  return (
    <AnimatePresence initial={false}>
      {count > 0 && (
        <motion.span
          key="count"
          initial={reduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.5 }}
          animate={{ opacity: 1, scale: 1, transition: { duration: reduceMotion ? 0 : 0.2, ease: EASE.enter } }}
          exit={reduceMotion ? { opacity: 0, transition: { duration: 0 } } : { opacity: 0, scale: 0.5, transition: { duration: 0.14, ease: EASE.exit } }}
          className={cn(
            // Counts are neutral ink everywhere; violet stays reserved for live /
            // AI states and gold for notifications.
            'inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full px-1 text-[12px] font-bold leading-none tabular-nums',
            'bg-[var(--text-primary)] text-white',
            className,
          )}
        >
          <span className="sr-only">{label ? `${label}: ` : ''}{displayCount}</span>
          <span aria-hidden="true" className="inline-flex items-center">
            <RollingNumber value={Math.min(count, 99)} locale={locale} />
            {count > 99 && '+'}
          </span>
        </motion.span>
      )}
    </AnimatePresence>
  )
}
