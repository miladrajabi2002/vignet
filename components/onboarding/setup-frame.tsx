'use client'

import type { ReactNode } from 'react'
import Link from 'next/link'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { ChevronRight, LogOut } from 'lucide-react'
import { logout } from '@/app/actions/auth'
import { Logo } from '@/components/ui/logo'
import { LoginSupport } from '@/components/auth/login-support'
import { LoadingBlock } from '@/components/ui/spinner'
import { cn } from '@/lib/utils'
import styles from './setup-frame.module.css'

export const SETUP_EASE = [0.32, 0.72, 0, 1] as const

/**
 * The setup screen's chrome (the reference look: logo, support and sign-out
 * on top; one white card with a back arrow, a segmented progress bar and
 * «قدم ۳ از ۵»). The sign-in page renders the same pieces at the end of its
 * morph, so the swap into onboarding lands on identical pixels.
 */
export function SetupHeader({ fa, action, className }: { fa: boolean; action?: ReactNode; className?: string }) {
  return (
    <header className={cn(styles.header, className)}>
      <Link href="/onboarding" aria-label={fa ? 'ویجنت' : 'Vigent'} className="inline-flex min-h-11 items-center rounded-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--focus-ring)]">
        <Logo priority className="h-7 w-24 lg:h-10 lg:w-36" />
      </Link>
      <div className="flex items-center gap-1 text-[13px] font-medium text-[var(--text-secondary)] lg:gap-3">
        {action}
        <LoginSupport locale={fa ? 'fa' : 'en'} align="end" plain />
        <form action={async () => window.location.assign(await logout())} data-vigent-logout="">
          <button type="submit" className="spatial-press inline-flex h-11 w-11 items-center justify-center gap-2 rounded-full bg-transparent text-[var(--text-secondary)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)] lg:w-auto lg:rounded-xl lg:border lg:border-[var(--border-default)] lg:bg-white lg:px-3.5 lg:text-sm lg:font-medium lg:hover:bg-[var(--bg-surface)] lg:hover:text-[var(--text-primary)]" aria-label={fa ? 'خروج' : 'Sign out'}>
            <LogOut aria-hidden className="size-5 rtl:rotate-180 lg:size-4" strokeWidth={1.75} />
            <span className="hidden lg:inline">{fa ? 'خروج' : 'Sign out'}</span>
          </button>
        </form>
      </div>
    </header>
  )
}

export function SetupStage({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn(styles.stage, className)}>{children}</div>
}

export function SetupCard({ children, id, className, animateEnter = false }: { children: ReactNode; id?: string; className?: string; animateEnter?: boolean }) {
  return (
    <section id={id} data-setup-card="" data-onboarding-enter={animateEnter ? '' : undefined} tabIndex={-1} className={cn(styles.card, 'outline-none', className)}>
      {children}
    </section>
  )
}

export function SetupTopBar({ fa, step, total, onBack, backLabel, backDisabled = false }: {
  fa: boolean
  /** 1-based. */
  step: number
  total: number
  onBack?: () => void
  backLabel?: string
  backDisabled?: boolean
}) {
  const reduce = useReducedMotion()
  const n = (value: number) => (fa ? value.toLocaleString('fa-IR') : String(value))
  return (
    <div className={styles.topBar}>
      <button
        type="button"
        onClick={onBack}
        disabled={!onBack || backDisabled}
        aria-label={backLabel ?? (fa ? 'مرحلهٔ قبل' : 'Previous step')}
        className={cn('grid h-10 w-10 shrink-0 place-items-center rounded-full text-[var(--text-secondary)] transition-[opacity,background-color] duration-200 hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)] disabled:pointer-events-none disabled:opacity-50', !onBack && 'invisible')}
      >
        <ChevronRight aria-hidden className="h-5 w-5 ltr:rotate-180" />
      </button>
      <div className="flex flex-1 items-center gap-1.5" role="progressbar" aria-valuemin={1} aria-valuemax={total} aria-valuenow={step} aria-label={fa ? 'پیشرفت راه‌اندازی' : 'Setup progress'}>
        {Array.from({ length: total }, (_, index) => (
          <span key={index} className="relative h-1 flex-1 overflow-hidden rounded-full bg-[#ecebe7]">
            <motion.span
              className="absolute inset-0 origin-right rounded-full bg-[var(--signal)] ltr:origin-left"
              initial={false}
              animate={{ scaleX: index < step ? 1 : 0, opacity: index === step - 1 ? 1 : 0.85 }}
              transition={reduce ? { duration: 0 } : { duration: 0.55, ease: SETUP_EASE, delay: index === step - 1 ? 0.12 : 0 }}
            />
          </span>
        ))}
      </div>
      <span className="relative min-w-[4.5rem] shrink-0 overflow-hidden text-end text-[12px] font-medium tabular-nums text-[var(--text-muted)]">
        <AnimatePresence mode="popLayout" initial={false}>
          <motion.span
            key={`${step}/${total}`}
            className="inline-block"
            initial={reduce ? { opacity: 0 } : { opacity: 0, y: 8, filter: 'blur(2px)' }}
            animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
            exit={reduce ? { opacity: 0 } : { opacity: 0, y: -8, filter: 'blur(2px)' }}
            transition={{ duration: 0.3, ease: SETUP_EASE }}
          >
            {fa ? `قدم ${n(step)} از ${n(total)}` : `Step ${step} of ${total}`}
          </motion.span>
        </AnimatePresence>
      </span>
    </div>
  )
}

/**
 * The card's content while the next page loads (the sign-in morph shows it
 * under the top bar). Which step comes next is decided by the server (setup
 * resumes where the owner left off), so the body is a spinner, not a guess
 * at step 1's fields. The footer keeps its height so nothing jumps.
 */
export function SetupContentSkeleton() {
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <LoadingBlock className="flex-1" minHeight={280} size={22} />
      <div aria-hidden className="flex justify-end border-t border-black/[0.06] px-4 py-3 lg:px-8 lg:py-4">
        <span className="h-12" />
      </div>
    </div>
  )
}

export function SetupBody({ children }: { children: ReactNode }) {
  return <div className={styles.body}>{children}</div>
}

/** The step's scrollable middle (it only scrolls on very short screens). */
export function SetupScroll({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn(styles.scroll, className)}>
      <div className={styles.inner}>{children}</div>
    </div>
  )
}

export function SetupFooter({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn(styles.footer, className)}>{children}</div>
}

export const setupStyles = styles
