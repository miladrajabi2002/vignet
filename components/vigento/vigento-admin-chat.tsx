'use client'

import { useCallback, useRef, useState } from 'react'
import { Activity, Bot, Check, CreditCard, Loader2, MessagesSquare, ShieldCheck, UserPlus, X } from '@/components/ui/icons'
import { VigentoChat, type VigentoChatMessage, type VigentoReply } from '@/components/vigento/vigento-chat'
import { cn } from '@/lib/utils'

type Proposal = { token: string; title: string; description: string; tone: 'warning' | 'danger' }

const SUGGESTIONS = [
  { text: 'امروز چه چیزی نیاز به توجه فوری دارد؟', icon: Activity },
  { text: 'کاربران جدید این هفته و وضعیت راه‌اندازی‌شان', icon: UserPlus },
  { text: 'گفتگوهایی که به اپراتور رسیده‌اند را مرور کن', icon: MessagesSquare },
  { text: 'کدام ایجنت‌ها این هفته خطا یا سکوت داشتند؟', icon: Bot },
]

/**
 * The owner-only admin console on the shared Vigento shell. Sensitive
 * operations still come back as a proposal card that runs only after the
 * owner confirms; the confirmation receipt lands in the same conversation.
 */
export function VigentoAdminChat({
  modelLabel,
  providerId,
  greeting,
  initial,
}: {
  modelLabel: string
  providerId: string
  greeting: string
  initial: { conversationId: string; messages: Array<Pick<VigentoChatMessage, 'id' | 'role' | 'content'>> } | null
}) {
  const [proposal, setProposal] = useState<Proposal | null>(null)
  const [state, setState] = useState<'idle' | 'running' | 'done'>('idle')
  const conversationRef = useRef<string | null>(initial?.conversationId ?? null)

  const onReply = useCallback((reply: VigentoReply) => {
    conversationRef.current = reply.conversationId
    const next = reply.proposal as Proposal | undefined
    if (next && typeof next.token === 'string') {
      setProposal(next)
      setState('idle')
    }
  }, [])
  const onBeforeSend = useCallback(() => {
    setProposal(null)
    setState('idle')
  }, [])

  return (
    <VigentoChat
      locale="fa"
      apiBase="/api/admin/vigento"
      defaultTitle="ویجنتوی ادمین"
      greeting={greeting}
      subtitle="وضعیت پلتفرم را با دادهٔ زنده بررسی می‌کنم؛ عملیات حساس فقط بعد از تأیید شما اجرا می‌شود."
      suggestions={SUGGESTIONS}
      note={
        <span className="inline-flex items-center gap-1.5">
          <ShieldCheck className="size-3.5" aria-hidden="true" />
          اعتبار، پلن، ایجنت، بستن گفتگو و حذف حساب فقط با کارت تأیید انجام می‌شوند.
        </span>
      }
      backHref="/admin"
      initial={initial}
      placeholder="بپرسید یا یک کار مدیریتی بنویسید…"
      badge={
        <span dir="ltr" title={providerId} className="hidden max-w-40 shrink-0 truncate rounded-full bg-[var(--bg-muted)] px-2.5 py-1 text-[12px] font-medium text-[var(--text-muted)] sm:inline-block">
          {modelLabel}
        </span>
      }
      onReply={onReply}
      onBeforeSend={onBeforeSend}
      renderAfterMessages={({ append, busy }) =>
        proposal ? (
          <ProposalCard
            proposal={proposal}
            state={state}
            disabled={busy}
            onCancel={() => setProposal(null)}
            onConfirm={async () => {
              if (state !== 'idle') return
              setState('running')
              try {
                const response = await fetch('/api/admin/vigento/actions', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ token: proposal.token, conversationId: conversationRef.current }),
                })
                const payload = (await response.json()) as { ok?: boolean; error?: string; message?: string }
                if (!response.ok || !payload.ok) throw new Error(payload.error || 'ACTION_FAILED')
                setState('done')
                append(payload.message || 'عملیات انجام شد و رسید آن در تاریخچهٔ مدیریت ثبت شد.')
                window.setTimeout(() => setProposal(null), 900)
              } catch (error) {
                setState('idle')
                append(`عملیات انجام نشد (${error instanceof Error ? error.message : 'خطای نامشخص'}). هیچ داده‌ای تغییر نکرد.`)
              }
            }}
          />
        ) : null
      }
    />
  )
}

function ProposalCard({
  proposal,
  state,
  disabled,
  onConfirm,
  onCancel,
}: {
  proposal: Proposal
  state: 'idle' | 'running' | 'done'
  disabled: boolean
  onConfirm: () => void
  onCancel: () => void
}) {
  const danger = proposal.tone === 'danger'
  return (
    <div className={cn('rounded-[1.125rem] border bg-white p-4 shadow-[var(--shadow-xs)]', danger ? 'border-red-200' : 'border-amber-200')}>
      <div className="flex items-start gap-3">
        <span className={cn('grid size-9 shrink-0 place-items-center rounded-xl', danger ? 'bg-[var(--danger-soft)] text-[var(--danger-ink)]' : 'bg-[var(--warn-soft)] text-[var(--warn-ink)]')}>
          {proposal.title.includes('اعتبار') ? <CreditCard className="size-4" /> : <ShieldCheck className="size-4" />}
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[15px] font-bold text-[var(--text-primary)]">{proposal.title}</p>
          <p className="mt-1 text-[14px] leading-6 text-[var(--text-secondary)]">{proposal.description}</p>
        </div>
      </div>
      <div className="mt-4 flex gap-2">
        <button
          type="button"
          onClick={onConfirm}
          disabled={state !== 'idle' || disabled}
          className={cn(
            'inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl px-4 text-[14px] font-bold text-white transition-[background-color,opacity] disabled:opacity-60',
            danger ? 'bg-red-600 hover:bg-red-700' : 'bg-black hover:bg-black',
          )}
        >
          {state === 'running' ? <Loader2 className="size-4 animate-spin" /> : state === 'done' ? <Check className="size-4" /> : <ShieldCheck className="size-4" />}
          {state === 'done' ? 'انجام شد' : 'تأیید و اجرا'}
        </button>
        <button
          type="button"
          onClick={onCancel}
          disabled={state === 'running'}
          className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-black/[0.09] bg-white px-4 text-[14px] font-semibold text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-surface)] disabled:opacity-50"
        >
          <X className="size-4" /> لغو
        </button>
      </div>
    </div>
  )
}
