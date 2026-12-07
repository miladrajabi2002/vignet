'use client'

import type { ReactNode } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { cn } from '@/lib/utils'
import { SETUP_EASE } from '@/components/onboarding/setup-frame'

export type ChecklistStatus = 'waiting' | 'running' | 'done' | 'skipped' | 'failed'
export type ChecklistRow = { key: string; label: string; status: ChecklistStatus; result?: string; extra?: ReactNode }

/**
 * N-5: each row's circle spins while it runs (gold: the AI is at work),
 * closes into an ink disc and draws its tick when done. Skipped rows get a dash, failed ones a soft «!».
 * Rows wake up in order; a waiting row is dimmed.
 */
export function AnalysisChecklist({ rows, className }: { rows: ChecklistRow[]; className?: string }) {
  const reduce = useReducedMotion()
  return (
    <ol className={cn('relative', className)} aria-live="polite">
      {rows.map((row, index) => (
        <motion.li
          key={row.key}
          initial={reduce ? false : { opacity: 0, y: 10 }}
          animate={{ opacity: row.status === 'waiting' ? 0.45 : 1, y: 0 }}
          transition={{ duration: 0.45, ease: SETUP_EASE, delay: reduce ? 0 : index * 0.06 }}
          className="relative flex items-start gap-3 py-1.5 [@media(max-height:700px)]:py-1 lg:py-2.5 lg:[@media(max-height:820px)]:py-1.5"
        >
          {index < rows.length - 1 && (
            <span aria-hidden className="absolute start-[0.8125rem] top-[2.25rem] h-[calc(100%-1.75rem)] w-px bg-[var(--bg-muted)]">
              <motion.span
                className="absolute inset-x-0 top-0 block h-full origin-top bg-[var(--text-primary)]"
                initial={false}
                animate={{ scaleY: row.status === 'done' ? 1 : 0 }}
                transition={{ duration: reduce ? 0 : 0.5, ease: SETUP_EASE, delay: reduce ? 0 : 0.2 }}
              />
            </span>
          )}
          <StatusMark status={row.status} />
          <span className="min-w-0 flex-1 pt-0.5 lg:grid lg:grid-cols-[auto_minmax(0,1fr)] lg:items-baseline lg:gap-x-4">
            <span className={cn('block text-[15px] font-semibold leading-6 transition-colors duration-enter', row.status === 'waiting' ? 'text-[var(--text-muted)]' : 'text-[var(--text-primary)]')}>
              {row.label}
              <span className="sr-only">{row.status === 'done' ? ' — انجام شد' : row.status === 'running' ? ' — در حال انجام' : ''}</span>
            </span>
            <AnimatePresence initial={false}>
              {row.result && (
                <motion.span
                  key={row.result}
                  initial={reduce ? { opacity: 0 } : { opacity: 0, height: 0, y: -4 }}
                  animate={{ opacity: 1, height: 'auto', y: 0 }}
                  exit={{ opacity: 0, height: 0 }}
                  transition={{ duration: 0.28, ease: SETUP_EASE }}
                  className={cn('block overflow-hidden text-[13px] leading-5 [@media(max-height:700px)]:leading-[1.15rem] lg:truncate lg:text-end', row.status === 'failed' ? 'text-[var(--warn-ink)]' : 'text-[var(--text-muted)]')}
                >
                  {row.result}
                </motion.span>
              )}
            </AnimatePresence>
            {row.extra && <span className="lg:col-span-2">{row.extra}</span>}
          </span>
        </motion.li>
      ))}
    </ol>
  )
}

function StatusMark({ status }: { status: ChecklistStatus }) {
  const reduce = useReducedMotion()
  const done = status === 'done'
  return (
    <span aria-hidden className="relative grid h-[1.625rem] w-[1.625rem] shrink-0 place-items-center">
      <svg viewBox="0 0 26 26" className="absolute inset-0 h-full w-full">
        <circle cx="13" cy="13" r="11.5" fill="none" stroke="var(--bg-muted)" strokeWidth="1.5" />
        {status === 'running' && (
          <motion.circle
            cx="13" cy="13" r="11.5" fill="none" stroke="var(--signal)" strokeWidth="1.75" strokeLinecap="round"
            strokeDasharray="20 52"
            style={{ transformOrigin: '13px 13px' }}
            animate={reduce ? undefined : { rotate: 360 }}
            transition={{ repeat: Infinity, duration: 0.9, ease: 'linear' }}
          />
        )}
      </svg>
      <motion.span
        className="absolute inset-0 rounded-full bg-[var(--text-primary)]"
        initial={false}
        animate={{ scale: done ? 1 : 0.4, opacity: done ? 1 : 0 }}
        transition={{ duration: reduce ? 0 : 0.32, ease: SETUP_EASE }}
      />
      {done && (
        <svg viewBox="0 0 26 26" className="relative h-full w-full">
          <motion.path
            d="M8 13.5l3.4 3.4L18.2 9.6"
            fill="none" stroke="var(--on-ink)" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"
            initial={reduce ? false : { pathLength: 0 }}
            animate={{ pathLength: 1 }}
            transition={{ duration: 0.32, ease: 'easeOut', delay: 0.12 }}
          />
        </svg>
      )}
      {status === 'skipped' && <span className="relative h-[1.5px] w-2.5 rounded-full bg-[var(--text-hint)]" />}
      {status === 'failed' && <span className="relative text-[12px] font-bold text-[var(--warn-ink)]">!</span>}
      {status === 'waiting' && <span className="relative h-1.5 w-1.5 rounded-full bg-[var(--border-hover)]" />}
    </span>
  )
}
