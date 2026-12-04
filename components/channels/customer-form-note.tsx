'use client'

import Link from 'next/link'
import { useLocale } from 'next-intl'
import { ArrowLeft, UserRound } from '@/components/ui/icons'

/**
 * The name-and-number form before a chat is set once, on the agent
 * («رفتار و پاسخ › شروع گفتگو»). Connection pages only show what applies.
 */
export function CustomerFormNote({ agentId, leadCapture, required }: { agentId: string; leadCapture: boolean; required: boolean }) {
  const fa = useLocale() !== 'en'
  const state = !leadCapture
    ? (fa ? 'خاموش' : 'Off')
    : required
      ? (fa ? 'اجباری' : 'Required')
      : (fa ? 'اختیاری؛ مشتری می‌تواند رد شود' : 'Optional; the customer can skip it')
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-base)] px-3.5 py-2.5">
      <UserRound className="h-4 w-4 shrink-0 text-[var(--text-secondary)]" aria-hidden="true" />
      <p className="min-w-0 flex-1 text-[13px] leading-6 text-[var(--text-secondary)]">
        <span className="font-bold text-[var(--text-primary)]">{fa ? 'فرم نام و شماره پیش از گفتگو: ' : 'Name and number form: '}</span>
        {state}
      </p>
      <Link href={`/agents/${agentId}/settings#start`} className="inline-flex min-h-10 items-center gap-1 text-[13px] font-bold underline-offset-4 hover:underline">
        {fa ? 'تغییر در تنظیم ایجنت' : 'Change on the agent'}
        <ArrowLeft className="h-3.5 w-3.5 ltr:rotate-180" aria-hidden="true" />
      </Link>
    </div>
  )
}
