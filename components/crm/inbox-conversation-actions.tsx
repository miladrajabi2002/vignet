'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'
import type { ConvStatus } from '@prisma/client'
import { Bot, Check, Headset, Loader2 } from 'lucide-react'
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

export function InboxConversationActions({ conversationId, status, who }: { conversationId: string; status: ConvStatus; who: string }) {
  const t = useTranslations('conversations')
  const { action, feedback } = useInboxReplyAction(conversationId, status)
  const Icon = feedback === 'saved' ? Check : feedback === 'busy' ? Loader2 : action.icon

  return (
    <div className="flex shrink-0 items-center gap-1 pe-3 text-[var(--text-secondary)] transition-opacity duration-150 ease-out [@media(hover:hover)_and_(pointer:fine)]:opacity-0 [@media(hover:hover)_and_(pointer:fine)]:group-hover/inbox-row:opacity-100 [@media(hover:hover)_and_(pointer:fine)]:group-focus-within/inbox-row:opacity-100 motion-reduce:transition-none">
      {feedback === 'error' && <p role="alert" className="max-w-32 text-[11px] leading-4 text-red-700">{t('aiControlError')}</p>}
      <button
        type="button"
        aria-disabled={feedback === 'busy' || feedback === 'saved'}
        onClick={() => void action.onAction()}
        aria-label={`${action.label} — ${who}`}
        title={action.label}
        className="grid size-10 place-items-center rounded-control transition-colors hover:bg-white hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
      >
        <Icon className={feedback === 'busy' ? 'size-4 animate-spin motion-reduce:animate-none' : 'size-4'} aria-hidden="true" />
      </button>
      <ConversationDeleteAction conversationId={conversationId} variant="inbox" disabled={feedback === 'busy'} />
    </div>
  )
}
