'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'
import type { ConvStatus } from '@prisma/client'
import { Bot, CheckCheck, Headset, Link2, Loader2, MoreHorizontal, RotateCcw, Trash2 } from '@/components/ui/icons'
import { ActionSheet } from '@/components/ui/action-sheet'
import { notify } from '@/lib/notify'
import { useConversationPin } from '@/components/crm/conversation-pin'
import { ConversationDeleteAction } from '@/components/crm/conversation-actions'
import type { SwipeAction } from '@/components/ui/swipe-row'

export function useInboxReplyAction(conversationId: string, status: ConvStatus) {
  const router = useRouter()
  const t = useTranslations('conversations')
  const [feedback, setFeedback] = useState<'busy' | 'saved' | 'error' | null>(null)
  const inFlight = useRef(false)
  const handedOff = status === 'HANDED_OFF'

  useEffect(() => {
    if (feedback !== 'saved') return
    const timer = window.setTimeout(() => setFeedback(null), 700)
    return () => window.clearTimeout(timer)
  }, [feedback])

  const action: SwipeAction = {
    key: handedOff ? 'resume' : 'handoff',
    label: handedOff ? t('inboxAutoReply') : t('inboxReplyMyself'),
    icon: handedOff ? Bot : Headset,
    tone: handedOff ? 'ok' : 'brand',
    fullSwipe: false,
    async onAction() {
      if (inFlight.current || feedback === 'saved') return false
      inFlight.current = true
      setFeedback('busy')
      try {
        const url = `/api/conversations/${conversationId}`
        const response = await fetch(handedOff ? url : `${url}/handoff`, {
          method: handedOff ? 'PATCH' : 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(handedOff ? { resumeAi: true } : {}),
        })
        if (!response.ok) throw new Error('REPLY_MODE_FAILED')
        setFeedback('saved')
        router.refresh()
        return true
      } catch {
        setFeedback('error')
        return false
      } finally {
        inFlight.current = false
      }
    },
  }

  return { action, feedback }
}

export function InboxConversationActions({ conversationId, status, who, pinned = false }: { conversationId: string; status: ConvStatus; who: string; pinned?: boolean }) {
  const t = useTranslations('conversations')
  const router = useRouter()
  const { action, feedback } = useInboxReplyAction(conversationId, status)
  const [menuOpen, setMenuOpen] = useState(false)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const moreRef = useRef<HTMLButtonElement>(null)
  const fa = typeof document === 'undefined' || document.documentElement.lang !== 'en'
  const resolved = status === 'RESOLVED'
  const pin = useConversationPin(conversationId, pinned, fa)

  async function setResolved() {
    const ok = await fetch(`/api/conversations/${conversationId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: resolved ? 'OPEN' : 'RESOLVED' }),
    }).then((response) => response.ok).catch(() => false)
    if (!ok) {
      notify.error(t('aiControlError'))
      return
    }
    router.refresh()
    notify.success(resolved ? (fa ? 'گفتگو دوباره باز شد' : 'Conversation reopened') : (fa ? 'گفتگو حل‌شده شد' : 'Conversation resolved'))
  }

  // One permanent ⋯ per row; every row action lives in its menu.
  return (
    <div data-select-ignore className="cv-row-acts flex shrink-0 items-center gap-1 pe-3 text-[var(--text-secondary)] lg:pe-0">
      {feedback === 'error' && <p role="alert" className="max-w-32 text-[11px] leading-4 text-red-700">{t('aiControlError')}</p>}
      <button
        ref={moreRef}
        type="button"
        onClick={() => setMenuOpen((open) => !open)}
        aria-haspopup="menu"
        aria-expanded={menuOpen}
        aria-busy={feedback === 'busy' || undefined}
        aria-label={`${fa ? 'کارهای بیشتر' : 'More actions'} — ${who}`}
        className="inbox-row-more grid size-10 place-items-center rounded-full transition-colors hover:bg-white hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] aria-expanded:bg-white aria-expanded:text-[var(--text-primary)]"
      >
        {feedback === 'busy' ? <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" /> : <MoreHorizontal className="size-4" aria-hidden="true" />}
      </button>
      <ActionSheet
        open={menuOpen}
        onClose={() => setMenuOpen(false)}
        anchorRef={moreRef}
        title={who}
        actions={[
          { key: 'reply', label: action.label, icon: <action.icon aria-hidden />, disabled: feedback === 'busy', onSelect: () => void action.onAction() },
          {
            key: 'resolve',
            label: resolved ? (fa ? 'باز کردن دوباره' : 'Reopen') : (fa ? 'علامت حل‌شده' : 'Mark resolved'),
            icon: resolved ? <RotateCcw aria-hidden /> : <CheckCheck aria-hidden />,
            onSelect: () => void setResolved(),
          },
          { key: 'pin', label: pin.label, icon: <pin.Icon aria-hidden />, disabled: pin.busy, onSelect: () => void pin.toggle() },
          {
            key: 'link',
            label: fa ? 'کپی لینک گفتگو' : 'Copy link',
            icon: <Link2 aria-hidden />,
            separated: true,
            onSelect: () => {
              void navigator.clipboard?.writeText(`${window.location.origin}/conversations/${conversationId}`)
                .then(() => notify.success(fa ? 'لینک کپی شد' : 'Link copied'))
                .catch(() => undefined)
            },
          },
          {
            key: 'delete',
            label: fa ? 'حذف گفتگو' : 'Delete conversation',
            icon: <Trash2 aria-hidden />,
            tone: 'danger',
            separated: true,
            disabled: feedback === 'busy',
            onSelect: () => setDeleteOpen(true),
          },
        ]}
      />
      <ConversationDeleteAction conversationId={conversationId} variant="menu" open={deleteOpen} onOpenChange={setDeleteOpen} />
    </div>
  )
}
