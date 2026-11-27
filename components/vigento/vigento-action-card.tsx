'use client'

import { useState } from 'react'
import Link from 'next/link'
import { motion, useReducedMotion } from 'framer-motion'
import { ArrowLeft, ArrowRight, Bot, Check, CircleAlert, Loader2, Power, ShieldCheck, Workflow, X } from 'lucide-react'
import type { VigentoLocale } from '@/components/vigento/vigento-chat'
import { cn } from '@/lib/utils'

/** The card the server built for one drafted change (see lib/vigento/user-actions). */
export interface VigentoActionProposal {
  token: string
  kind: 'scenario' | 'agent' | 'scenario_toggle'
  title: string
  summary: string
  tone: 'default' | 'warning' | 'danger'
  rows: Array<{ label: string; before?: string | null; after: string }>
  warnings: string[]
}

export type VigentoActionState =
  | { status: 'idle' }
  | { status: 'running' }
  | { status: 'done'; href: string | null }
  | { status: 'cancelled' }
  | { status: 'error'; code: string; final: boolean }

export function isVigentoActionProposal(value: unknown): value is VigentoActionProposal {
  if (!value || typeof value !== 'object') return false
  const v = value as Partial<VigentoActionProposal>
  return typeof v.token === 'string' && typeof v.title === 'string' && Array.isArray(v.rows)
}

const ERRORS: Record<string, { fa: string; en: string }> = {
  ACTION_TOKEN_EXPIRED: { fa: 'این کارت منقضی شده. دوباره از ویجنتو بخواهید.', en: 'This card expired. Ask Vigento again.' },
  ACTION_ALREADY_DONE: { fa: 'این تغییر قبلاً انجام شده است.', en: 'This change was already made.' },
  PLAN_BLOCKED: { fa: 'اشتراک فعال نیست؛ اول پلن را تمدید کنید.', en: 'Your plan is not active; renew it first.' },
  IG_NOT_CONNECTED: { fa: 'اینستاگرام این ایجنت دیگر وصل نیست.', en: 'This agent’s Instagram is no longer connected.' },
  AGENT_NOT_FOUND: { fa: 'این ایجنت دیگر پیدا نشد.', en: 'That agent no longer exists.' },
  NOT_FOUND: { fa: 'این سناریو دیگر پیدا نشد.', en: 'That scenario no longer exists.' },
  SUPPORT_SESSION_READ_ONLY: { fa: 'در حالت پشتیبانی نمی‌شود تنظیمات صاحب حساب را تغییر داد.', en: 'A support session cannot change the owner’s settings.' },
  RATE_LIMIT: { fa: 'چند لحظه صبر کنید و دوباره بزنید.', en: 'Wait a moment and try again.' },
}

/** Errors after which pressing the button again cannot help. */
const FINAL = new Set(['ACTION_TOKEN_EXPIRED', 'ACTION_ALREADY_DONE', 'ACTION_NOT_YOURS', 'INVALID_ACTION_TOKEN', 'AGENT_NOT_FOUND', 'NOT_FOUND', 'SUPPORT_SESSION_READ_ONLY'])

export function vigentoActionError(code: string, fa: boolean): { text: string; final: boolean } {
  const known = ERRORS[code]
  return {
    text: known ? (fa ? known.fa : known.en) : fa ? 'انجام نشد و چیزی تغییر نکرد. دوباره امتحان کنید.' : 'It didn’t go through and nothing changed. Try again.',
    final: FINAL.has(code),
  }
}

export function VigentoActionCard({
  proposal,
  state,
  locale,
  disabled,
  onConfirm,
  onCancel,
}: {
  proposal: VigentoActionProposal
  state: VigentoActionState
  locale: VigentoLocale
  disabled: boolean
  onConfirm: () => void
  onCancel: () => void
}) {
  const fa = locale === 'fa'
  const reduce = useReducedMotion()
  const Icon = proposal.kind === 'scenario' ? Workflow : proposal.kind === 'agent' ? Bot : Power
  const Arrow = fa ? ArrowLeft : ArrowRight
  const danger = proposal.tone === 'danger'

  if (state.status === 'cancelled') {
    return (
      <p className="flex items-center gap-1.5 text-[13px] text-[var(--text-muted)]">
        <X className="size-3.5" aria-hidden="true" />
        {fa ? `«${proposal.title}» لغو شد؛ چیزی تغییر نکرد.` : `“${proposal.title}” was cancelled; nothing changed.`}
      </p>
    )
  }

  const done = state.status === 'done'
  const running = state.status === 'running'
  const error = state.status === 'error' ? vigentoActionError(state.code, fa) : null

  return (
    <motion.section
      initial={reduce ? false : { opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.24, ease: [0.23, 1, 0.32, 1] }}
      aria-label={proposal.title}
      className={cn(
        'overflow-hidden rounded-[1.125rem] border bg-white shadow-[var(--shadow-xs)]',
        done ? 'border-emerald-200' : danger ? 'border-red-200' : 'border-black/[0.08]',
      )}
    >
      <header className="flex items-start gap-3 px-4 pt-4">
        <span
          className={cn(
            'grid size-9 shrink-0 place-items-center rounded-xl',
            done ? 'bg-[var(--ok-soft)] text-[var(--ok-ink)]' : danger ? 'bg-[var(--danger-soft)] text-[var(--danger-ink)]' : 'bg-[var(--bg-muted)] text-[var(--signal)]',
          )}
        >
          {done ? <Check className="size-4" strokeWidth={3} /> : <Icon className="size-4" aria-hidden="true" />}
        </span>
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-x-1.5 text-[12px] font-bold text-[var(--text-muted)]">
            {!done && !danger && (
              <span className="text-[var(--signal-strong)]">{fa ? 'پیشنهاد ویجنتو' : 'Vigento suggestion'}</span>
            )}
            {done ? (fa ? 'انجام شد' : 'Done') : fa ? 'منتظر تأیید شما' : 'Waiting for your confirmation'}
          </p>
          <h3 className="mt-0.5 break-words text-[15px] font-bold leading-6 text-[var(--text-primary)]">{proposal.title}</h3>
          {!done && <p className="mt-1 text-[13px] leading-6 text-[var(--text-secondary)]">{proposal.summary}</p>}
        </div>
      </header>

      {!done && (
        <dl className="mx-4 mt-3 divide-y divide-[var(--border-subtle)] rounded-xl bg-[var(--bg-surface)] px-3">
          {proposal.rows.map((row, index) => (
            <div key={`${row.label}-${index}`} className="py-2.5">
              <dt className="text-[12px] font-semibold text-[var(--text-muted)]">{row.label}</dt>
              <dd className="mt-0.5 text-[14px] leading-6 text-[var(--text-primary)]">
                {row.before != null ? (
                  <span className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                    <LongText text={row.before} fa={fa} className="text-[var(--text-muted)] line-through decoration-black/20" />
                    <Arrow className="size-3.5 shrink-0 text-[var(--text-hint)]" aria-label={fa ? 'به' : 'to'} />
                    <LongText text={row.after} fa={fa} className="font-semibold" />
                  </span>
                ) : (
                  <LongText text={row.after} fa={fa} className="block" />
                )}
              </dd>
            </div>
          ))}
        </dl>
      )}

      {!done && proposal.warnings.length > 0 && (
        <ul className="mx-4 mt-2 space-y-1.5 rounded-xl bg-[var(--warn-soft)] px-3 py-2.5 text-[13px] leading-6 text-[var(--warn-ink)]">
          {proposal.warnings.map((warning) => (
            <li key={warning} className="flex gap-1.5">
              <CircleAlert className="mt-1 size-3.5 shrink-0" aria-hidden="true" />
              <span>{warning}</span>
            </li>
          ))}
        </ul>
      )}

      {error && (
        <p role="alert" className="mx-4 mt-2 rounded-xl bg-[var(--danger-soft)] px-3 py-2 text-[13px] leading-6 text-[var(--danger-ink)]">
          {error.text}
        </p>
      )}

      <div className="flex gap-2 p-4">
        {done ? (
          state.href ? (
            <Link
              href={state.href}
              className="inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-xl border border-black/[0.09] bg-white px-4 text-[14px] font-bold text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-surface)]"
            >
              {proposal.kind === 'agent' ? (fa ? 'دیدن تنظیمات ایجنت' : 'Open agent settings') : fa ? 'باز کردن سناریو' : 'Open scenario'}
              <Arrow className="size-4" aria-hidden="true" />
            </Link>
          ) : null
        ) : error?.final ? (
          <button
            type="button"
            onClick={onCancel}
            className="inline-flex min-h-11 flex-1 items-center justify-center rounded-xl border border-black/[0.09] bg-white px-4 text-[14px] font-semibold text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-surface)]"
          >
            {fa ? 'بستن' : 'Close'}
          </button>
        ) : (
          <>
            <button
              type="button"
              onClick={onConfirm}
              disabled={running || disabled}
              className={cn(
                'inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl px-4 text-[14px] font-bold text-white transition-[background-color,opacity,transform] active:scale-[0.98] disabled:opacity-60 motion-reduce:active:scale-100',
                danger ? 'bg-red-600 hover:bg-red-700' : 'bg-[#111] hover:bg-black',
              )}
            >
              {running ? <Loader2 className="size-4 animate-spin motion-reduce:animate-none" /> : <ShieldCheck className="size-4" aria-hidden="true" />}
              {running ? (fa ? 'در حال انجام…' : 'Applying…') : fa ? 'تأیید و اجرا' : 'Confirm and apply'}
            </button>
            <button
              type="button"
              onClick={onCancel}
              disabled={running}
              className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-black/[0.09] bg-white px-4 text-[14px] font-semibold text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-surface)] disabled:opacity-50"
            >
              <X className="size-4" aria-hidden="true" /> {fa ? 'لغو' : 'Cancel'}
            </button>
          </>
        )}
      </div>
    </motion.section>
  )
}

/**
 * The owner approves exactly what is saved, so nothing is cut off: long text
 * starts folded to a few lines and opens in place.
 */
function LongText({ text, fa, className }: { text: string; fa: boolean; className?: string }) {
  const [open, setOpen] = useState(false)
  const long = text.length > 240 || text.split('\n').length > 5
  return (
    <span className={cn('min-w-0', className)}>
      <span dir="auto" className={cn('whitespace-pre-wrap break-words', long && !open && 'line-clamp-4')}>{text}</span>
      {long && (
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          className="ui-link mt-0.5 block text-[12px] font-bold"
        >
          {open ? (fa ? 'کمتر' : 'Less') : fa ? 'نمایش کامل' : 'Show all'}
        </button>
      )}
    </span>
  )
}
