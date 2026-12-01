'use client'

import { useEffect, useState } from 'react'
import { flushSync } from 'react-dom'
import { useRouter } from 'next/navigation'
import { useLocale, useTranslations } from 'next-intl'
import {
  Bot,
  Check,
  CheckCircle2,
  Headset,
  Loader2,
  Maximize2,
  RotateCcw,
  Trash2,
} from 'lucide-react'
import Link from 'next/link'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { Switch } from '@/components/ui/switch'
import { IconSwap } from '@/components/ui/icon-swap'
import { OPERATOR_TAKEOVER_EVENT, type OperatorTakeoverDetail } from '@/lib/conversations/takeover-event'
import { SatisfactionText } from '@/components/crm/sales-insight'
import { satisfactionBucket } from '@/lib/ai/turn-signal'
import { queueUndo } from '@/lib/undo-queue'
import { haptic } from '@/lib/haptics'
import { cn } from '@/lib/utils'

type Status = 'OPEN' | 'RESOLVED' | 'HANDED_OFF'

async function patchConversation(conversationId: string, body: { status?: Status }) {
  const response = await fetch(`/api/conversations/${conversationId}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  return response.ok
}

/**
 * Conversation header actions: the one thing an operator does when finished
 * («حل شد»), then the rare ones (full page, delete) as plain icon buttons —
 * two icons take no more room than a «⋯» menu and need one tap less.
 */
export function ConversationHeaderActions({
  conversationId,
  status: initialStatus,
  fullPageHref,
}: {
  conversationId: string
  status: Status
  /** Set inside the inbox pane, where the thread can also open on its own page. */
  fullPageHref?: string
}) {
  const locale = useLocale()
  const fa = locale !== 'en'
  const router = useRouter()
  const [status, setStatus] = useState<Status>(initialStatus)
  const [busy, setBusy] = useState(false)

  useEffect(() => setStatus(initialStatus), [initialStatus])

  async function setResolved(next: boolean) {
    if (busy) return
    haptic('confirm')
    setBusy(true)
    try {
      const target: Status = next ? 'RESOLVED' : 'OPEN'
      if (await patchConversation(conversationId, { status: target })) {
        setStatus(target)
        router.refresh()
      }
    } finally {
      setBusy(false)
    }
  }

  const resolved = status === 'RESOLVED'

  return (
    <div className="flex shrink-0 items-center gap-1.5">
      <button
        type="button"
        disabled={busy}
        onClick={() => void setResolved(!resolved)}
        aria-label={resolved ? (fa ? 'باز کردن دوباره' : 'Reopen') : undefined}
        title={resolved ? (fa ? 'باز کردن دوباره' : 'Reopen') : undefined}
        className={cn(
          'spatial-press inline-flex min-h-10 items-center gap-1.5 whitespace-nowrap rounded-control px-2.5 text-[13px] font-bold sm:px-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] focus-visible:ring-offset-2 disabled:opacity-50',
          // On a phone «reopen» is the icon alone, the same square as delete.
          resolved && 'w-10 justify-center px-0 sm:w-auto sm:px-3',
          resolved
            ? 'border border-[var(--border-default)] bg-white font-medium text-[var(--text-primary)] hover:border-[var(--border-hover)]'
            : 'bg-[var(--text-primary)] text-white',
        )}
      >
        {busy ? (
          <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
        ) : resolved ? (
          <RotateCcw className="h-4 w-4" aria-hidden="true" />
        ) : (
          <Check className="h-4 w-4" strokeWidth={2.5} aria-hidden="true" />
        )}
        {resolved ? (
          <>
            {/* A label pushed the customer's name into an ellipsis on phones. */}
            <span className="hidden sm:inline">{fa ? 'باز کردن دوباره' : 'Reopen'}</span>
          </>
        ) : (fa ? 'حل شد' : 'Resolve')}
      </button>

      {fullPageHref && (
        <Link
          href={fullPageHref}
          aria-label={fa ? 'باز کردن در صفحهٔ کامل' : 'Open full page'}
          title={fa ? 'باز کردن در صفحهٔ کامل' : 'Open full page'}
          className="grid h-10 w-10 place-items-center rounded-control border border-[var(--border-default)] bg-white text-[var(--text-secondary)] transition-colors hover:border-[var(--border-hover)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
        >
          <Maximize2 className="h-4 w-4" aria-hidden="true" />
        </Link>
      )}
      <ConversationDeleteAction conversationId={conversationId} />
    </div>
  )
}

/**
 * «حذف گفتگو» with its confirm dialog and the global «بازگردانی» offer.
 * `icon` sits in the thread header; `sheet` is the labelled button in the
 * phone inbox's summary sheet, which stays on the list via `onDeleted`.
 */
export function ConversationDeleteAction({
  conversationId,
  variant = 'icon',
  onDeleted,
  disabled,
  open,
  onOpenChange,
}: {
  conversationId: string
  /** `menu` renders no trigger: the confirmation opens from `open` (a ⋯ menu row). */
  variant?: 'icon' | 'sheet' | 'inbox' | 'menu'
  /** Replaces the default «back to /conversations» navigation. */
  onDeleted?: () => void
  disabled?: boolean
  open?: boolean
  onOpenChange?: (open: boolean) => void
}) {
  const t = useTranslations('conversations')
  const locale = useLocale()
  const fa = locale !== 'en'
  const router = useRouter()
  const [ownOpen, setOwnOpen] = useState(false)
  const showDelete = open ?? ownOpen
  const setShowDelete = (next: boolean) => {
    setOwnOpen(next)
    onOpenChange?.(next)
  }
  const [deleting, setDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)

  async function remove() {
    if (deleting) return
    setDeleting(true)
    setDeleteError(null)
    try {
      const response = await fetch(`/api/conversations/${conversationId}`, { method: 'DELETE' })
      if (response.ok) {
        // Close the dialog in its own commit: it restores the body overflow it
        // found, so it must let go before a surrounding sheet restores its own.
        flushSync(() => setShowDelete(false))
        // Queue the global «بازگردانی» toast BEFORE navigating back to the
        // inbox — the toast lives in the dashboard layout and survives it.
        queueUndo('conversation', [conversationId], fa ? 'گفتگو' : 'conversation')
        if (onDeleted) {
          onDeleted()
        } else if (variant !== 'inbox' && variant !== 'menu') {
          router.replace('/conversations')
        }
        router.refresh()
        return
      }
      setDeleteError(t('deleteFailed'))
    } catch {
      setDeleteError(t('deleteFailed'))
    } finally {
      setDeleting(false)
    }
  }

  function openDialog() {
    setDeleteError(null)
    setShowDelete(true)
  }

  return (
    <>
      {variant === 'menu' ? null : variant === 'sheet' ? (
        <button
          type="button"
          disabled={disabled}
          onClick={openDialog}
          aria-label={t('delete')}
          title={t('delete')}
          className="inline-flex min-h-12 items-center justify-center gap-1.5 rounded-xl border border-red-200 bg-white px-3.5 text-sm font-semibold text-red-700 transition-colors hover:bg-red-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
        >
          <Trash2 className="h-4 w-4" aria-hidden="true" />
          {fa ? 'حذف' : 'Delete'}
        </button>
      ) : (
        <button
          type="button"
          disabled={disabled}
          onClick={openDialog}
          aria-label={t('delete')}
          title={t('delete')}
          className={cn(
            'grid size-10 place-items-center rounded-control text-[var(--text-secondary)] transition-colors hover:bg-red-50 hover:text-red-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] disabled:opacity-50',
            variant === 'icon' && 'border border-[var(--border-default)] bg-white hover:border-red-200',
          )}
        >
          <Trash2 className="h-4 w-4" aria-hidden="true" />
        </button>
      )}

      <ConfirmDialog
        open={showDelete}
        title={t('deleteTitle')}
        description={t('deleteDescription')}
        undoNote={t('deleteUndoNote')}
        confirmLabel={deleting ? t('deleting') : t('deleteConfirm')}
        cancelLabel={t('deleteCancel')}
        tone="danger"
        busy={deleting}
        error={deleteError}
        onConfirm={() => void remove()}
        onClose={() => {
          if (!deleting) setShowDelete(false)
        }}
      />
    </>
  )
}

/**
 * Who answers next (agent or operator), above the side tabs because it is the
 * one control an operator reaches for mid-conversation, and the customer's
 * satisfaction as the AI reads it from the thread (no manual score).
 */
export function ConversationActions({
  conversationId,
  status: initialStatus,
  satisfaction,
}: {
  conversationId: string
  status: Status
  /** Automatic 0–100 read; null until the thread shows evidence either way. */
  satisfaction?: number | null
}) {
  const t = useTranslations('conversations')
  const locale = useLocale() === 'en' ? 'en' : 'fa'
  const router = useRouter()
  const [status, setStatus] = useState<Status>(initialStatus)
  const [aiMode, setAiMode] = useState(initialStatus !== 'HANDED_OFF')
  const [togglingAi, setTogglingAi] = useState(false)
  const [modeError, setModeError] = useState(false)
  // Brief highlight when an operator reply (not this switch) took the chat over.
  const [tookOver, setTookOver] = useState(false)

  useEffect(() => {
    setStatus(initialStatus)
    setAiMode(initialStatus !== 'HANDED_OFF')
  }, [initialStatus])

  useEffect(() => {
    function onTakeover(event: Event) {
      const detail = (event as CustomEvent<OperatorTakeoverDetail>).detail
      if (detail?.conversationId !== conversationId) return
      setStatus('HANDED_OFF')
      setAiMode(false)
      setModeError(false)
      setTookOver(true)
    }
    window.addEventListener(OPERATOR_TAKEOVER_EVENT, onTakeover)
    return () => window.removeEventListener(OPERATOR_TAKEOVER_EVENT, onTakeover)
  }, [conversationId])

  useEffect(() => {
    if (!tookOver) return
    const timer = window.setTimeout(() => setTookOver(false), 2400)
    return () => window.clearTimeout(timer)
  }, [tookOver])

  async function toggleAi(next: boolean) {
    if (togglingAi || status === 'RESOLVED') return
    haptic('impact')
    setTookOver(false)
    setTogglingAi(true)
    setModeError(false)
    const previousMode = aiMode
    setAiMode(next)

    try {
      const response = await fetch(`/api/conversations/${conversationId}/reset`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: next ? 'AI' : 'OPERATOR' }),
      })
      if (response.ok) {
        setStatus(next ? 'OPEN' : 'HANDED_OFF')
        router.refresh()
      } else {
        setAiMode(previousMode)
        setModeError(true)
      }
    } catch {
      setAiMode(previousMode)
      setModeError(true)
    } finally {
      setTogglingAi(false)
    }
  }

  const resolved = status === 'RESOLVED'
  const automaticReplies = !resolved && aiMode

  return (
    <div className="divide-y divide-[var(--border-subtle)] overflow-hidden rounded-card border border-[var(--border-subtle)] bg-white">
      <div className="ai-control p-3.5" data-took-over={tookOver ? 'true' : undefined}>
        <div className="flex items-center gap-3">
          <span className={cn('grid h-9 w-9 shrink-0 place-items-center rounded-xl transition-colors duration-300', automaticReplies ? 'bg-[var(--signal-soft)] text-[var(--signal-strong)]' : 'bg-[var(--bg-muted)] text-[var(--text-secondary)]')}>
            <IconSwap
              active={!automaticReplies}
              idle={<Bot className="h-4 w-4" />}
              done={<Headset className="h-4 w-4" />}
            />
          </span>
          <p className="min-w-0 flex-1 text-[13px] font-bold text-[var(--text-primary)]">{t('aiControlTitle')}</p>
          <Switch
            checked={automaticReplies}
            onChange={toggleAi}
            disabled={resolved || togglingAi}
            aria-label={t('aiControlTitle')}
          />
        </div>
        <p key={tookOver ? 'took-over' : 'steady'} role={tookOver ? 'status' : undefined} className={cn('mt-2 text-[12px] leading-5', tookOver ? 'ai-control-note font-semibold text-[var(--text-primary)]' : 'text-[var(--text-secondary)]')}>
          {resolved
            ? t('aiControlClosed')
            : tookOver
              ? t('aiControlTookOver')
              : automaticReplies
                ? t('aiControlAutomatic')
                : t('aiControlOperatorOnly')}
        </p>
        {modeError && (
          <p role="alert" className="mt-1.5 text-[12px] text-[var(--red)]">
            {t('aiControlError')}
          </p>
        )}
      </div>

      <div className="flex min-h-11 items-center justify-between gap-2 px-3.5 py-1.5">
        <span className="text-[13px] text-[var(--text-secondary)]">{t('csat')}</span>
        {/* SatisfactionText draws nothing for a neutral read, which left this
            row with a label and no value. */}
        {typeof satisfaction === 'number' && satisfactionBucket(satisfaction) !== 'neutral'
          ? <SatisfactionText satisfaction={satisfaction} locale={locale} showScore />
          : <span className="text-[12px] text-[var(--text-muted)]">{typeof satisfaction === 'number' ? t('csatNeutral') : t('csatPending')}</span>}
      </div>
    </div>
  )
}

/** Closes the operator alert once the reason it was raised is handled. */
export function HandoffAlertResolve({ alertId, resolved: initiallyResolved }: { alertId: string; resolved: boolean }) {
  const t = useTranslations('conversations')
  const router = useRouter()
  const [resolving, setResolving] = useState(false)
  const [resolved, setResolved] = useState(initiallyResolved)

  useEffect(() => setResolved(initiallyResolved), [initiallyResolved])

  async function resolveAlert() {
    if (resolving || resolved) return
    setResolving(true)
    try {
      const res = await fetch(`/api/handoff-alerts/${alertId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ state: 'resolved' }),
      })
      if (res.ok) {
        setResolved(true)
        router.refresh()
      }
    } finally {
      setResolving(false)
    }
  }

  if (resolved) {
    return (
      <p className="mt-2 inline-flex items-center gap-1.5 text-[12px] text-[var(--text-muted)]">
        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
        {t('alertResolved')}
      </p>
    )
  }

  return (
    <button
      type="button"
      onClick={() => void resolveAlert()}
      disabled={resolving}
      className="spatial-press mt-2.5 inline-flex min-h-9 items-center gap-1.5 rounded-control border border-amber-500/30 bg-white px-3 text-[12px] font-medium text-amber-900 hover:border-amber-500/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] disabled:opacity-50"
    >
      {resolving ? <Loader2 className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none" aria-hidden="true" /> : <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />}
      {t('resolveAlert')}
    </button>
  )
}
