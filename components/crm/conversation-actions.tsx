'use client'

import { useEffect, useState } from 'react'
import { flushSync } from 'react-dom'
import { useRouter } from 'next/navigation'
import { useLocale, useTranslations } from 'next-intl'
import {
  Bot,
  CheckCircle2,
  Headset,
  Loader2,
  Trash2,
} from '@/components/ui/icons'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { SegmentIndicator } from '@/components/ui/segment-indicator'
import { OPERATOR_TAKEOVER_EVENT, type OperatorTakeoverDetail } from '@/lib/conversations/takeover-event'
import { queueUndo } from '@/lib/undo-queue'
import { haptic } from '@/lib/haptics'
import { cn } from '@/lib/utils'
import { buttonClass, DANGER_ICON_BUTTON } from '@/components/ui/button-styles'

type Status = 'OPEN' | 'RESOLVED' | 'HANDED_OFF'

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
          className={buttonClass('danger-quiet', 'md', 'min-h-12 gap-1.5 px-3.5')}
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
            DANGER_ICON_BUTTON,
            variant === 'icon' && 'border border-[var(--border-default)] bg-white hover:border-[var(--danger-border)]',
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
 * Who answers next: the agent or the owner, as a two-option segmented
 * control near the top of the details column, because it is the one control
 * an owner reaches for mid-conversation. Satisfaction lives in «فروش».
 */
export function ConversationActions({
  conversationId,
  status: initialStatus,
}: {
  conversationId: string
  status: Status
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
  const fa = locale === 'fa'
  const options = [
    { key: 'ai', on: automaticReplies, next: true, icon: Bot, label: fa ? 'ایجنت AI' : 'AI agent' },
    { key: 'me', on: !resolved && !aiMode, next: false, icon: Headset, label: fa ? 'خودم' : 'Me' },
  ] as const

  return (
    <div className="ai-control rounded-control" data-took-over={tookOver ? 'true' : undefined}>
      {/* D1-A: who replies is a two-way choice, said in words, not a bare switch. */}
      <div role="radiogroup" aria-label={t('aiControlTitle')} className="ui-seg grid-cols-2">
        {options.map(({ key, on, next, icon: Icon, label }) => (
          <button
            key={key}
            type="button"
            role="radio"
            aria-checked={on}
            data-active={on}
            disabled={resolved || togglingAi}
            onClick={() => { if (!on) void toggleAi(next) }}
            className="ui-seg-tab min-h-10 text-[13px] aria-checked:font-bold disabled:cursor-not-allowed"
          >
            <Icon className={cn('h-4 w-4', key === 'ai' && on && 'text-[var(--signal)]')} aria-hidden="true" />
            {label}
          </button>
        ))}
        <SegmentIndicator />
      </div>
      <p key={tookOver ? 'took-over' : 'steady'} role={tookOver ? 'status' : undefined} className={cn('mt-2 px-1.5 text-[12px] leading-5', tookOver ? 'ai-control-note font-semibold text-[var(--text-primary)]' : 'text-[var(--text-muted)]')}>
        {resolved
          ? t('aiControlClosed')
          : tookOver
            ? t('aiControlTookOver')
            : automaticReplies
              ? t('aiControlAutomatic')
              : t('aiControlOperatorOnly')}
      </p>
      {modeError && (
        <p role="alert" className="mt-1.5 px-1.5 text-[12px] text-[var(--red)]">
          {t('aiControlError')}
        </p>
      )}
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
      <p className="inline-flex items-center gap-1.5 text-[12px] text-[var(--text-muted)]">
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
      className="spatial-press inline-flex min-h-9 items-center gap-1.5 rounded-full border border-[var(--border-default)] bg-[var(--bg-elevated)] px-3.5 text-[13px] font-medium text-[var(--text-primary)] hover:border-[var(--border-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] disabled:opacity-50"
    >
      {resolving ? <Loader2 className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none" aria-hidden="true" /> : <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />}
      {t('resolveAlert')}
    </button>
  )
}
