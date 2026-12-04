'use client'

import { useCallback, useRef, useState } from 'react'
import { BookOpen, Bot, CircleAlert, Clock3, MessagesSquare, Package, ShieldCheck, Sparkles, Store, Users, Wallet, Workflow, type LucideIcon } from '@/components/ui/icons'
import { VigentoChat, type VigentoChatMessage, type VigentoLocale, type VigentoReply } from '@/components/vigento/vigento-chat'
import {
  isVigentoActionProposal,
  VigentoActionCard,
  vigentoActionError,
  type VigentoActionProposal,
  type VigentoActionState,
} from '@/components/vigento/vigento-action-card'
import { vigentoGreeting } from '@/lib/vigento/greeting'

/** Live counts the page passes in so the first suggestions fit this workspace. */
export interface VigentoSignals {
  openConversations: number
  handedOff: number
  products: number
  knowledgeNotReady: number
  unanswered7d: number
  /** Agents in the workspace, and whether any has Instagram connected. */
  agents: number
  instagramConnected: boolean
}

type Suggestion = { fa: string; en: string; icon: LucideIcon }

const GENERIC: Suggestion[] = [
  { fa: 'امروز چه چیزی نیاز به توجه دارد؟', en: 'What needs attention today?', icon: Sparkles },
  { fa: 'فعال‌ترین مشتری‌های این هفته کدام‌اند؟', en: 'Who were this week’s most active customers?', icon: Users },
  { fa: 'کدام محصولات موجودی کمی دارند؟', en: 'Which products are low on stock?', icon: Package },
  { fa: 'ایجنتم این هفته چطور کار کرد؟', en: 'How did my agent do this week?', icon: Bot },
  { fa: 'وضعیت فروشگاه و سفارش‌های اخیر چطور است؟', en: 'How are the store and recent orders doing?', icon: Store },
  { fa: 'هزینهٔ هوش مصنوعی ۷ روز اخیر چقدر بود؟', en: 'What did AI cost over the last 7 days?', icon: Wallet },
]

/** Things Vigento can set up (each behind a confirmation card). */
function actionSuggestions(signals: VigentoSignals | undefined): Suggestion[] {
  if (!signals || signals.agents === 0) return []
  const out: Suggestion[] = []
  if (signals.instagramConnected) {
    out.push({ fa: 'یک سناریو بساز که به کامنت «قیمت» در دایرکت جواب بدهد', en: 'Build a scenario that answers “price” comments in DM', icon: Workflow })
  }
  out.push({ fa: 'پیام خوش‌آمد ایجنتم را گرم‌تر و جذاب‌تر کن', en: 'Make my agent’s welcome message warmer', icon: Bot })
  return out
}

/**
 * Questions picked from what is going on right now come first (at most two),
 * then up to two things Vigento can set up, then general questions.
 */
function pickSuggestions(signals: VigentoSignals | undefined, fa: boolean): Suggestion[] {
  const focus: Suggestion[] = []
  if (signals) {
    const n = (value: number) => (fa ? value.toLocaleString('fa-IR') : String(value))
    if (signals.handedOff > 0) focus.push({ fa: 'کدام گفتگوها منتظر من هستند و هرکدام چه می‌خواهد؟', en: 'Which chats are waiting for me, and what does each want?', icon: Clock3 })
    if (signals.unanswered7d > 0) focus.push({ fa: 'مشتری‌ها این هفته چه پرسیدند که ایجنت نمی‌دانست؟', en: 'What did customers ask this week that the agent did not know?', icon: CircleAlert })
    if (signals.openConversations >= 10) focus.push({ fa: `چرا ${n(signals.openConversations)} گفتگو هنوز باز مانده؟`, en: `Why are ${n(signals.openConversations)} chats still open?`, icon: MessagesSquare })
    if (signals.knowledgeNotReady > 0) focus.push({ fa: 'کدام منبع دانش هنوز آماده نیست؟', en: 'Which knowledge source isn’t ready yet?', icon: BookOpen })
  }
  // A store with no products has nothing to be low on.
  const generic = GENERIC.filter((s) => !(signals?.products === 0 && s.icon === Package))
  return [...focus.slice(0, 2), ...actionSuggestions(signals), ...generic].slice(0, 4)
}

export function VigentoUserChat({
  locale,
  ownerName,
  hour,
  initialQuestion,
  initial,
  signals,
}: {
  locale: VigentoLocale
  ownerName?: string | null
  /** The hour in Tehran, for the greeting. */
  hour: number
  initialQuestion?: string
  initial: { conversationId: string; messages: Array<Pick<VigentoChatMessage, 'id' | 'role' | 'content'>> } | null
  signals?: VigentoSignals
}) {
  const fa = locale === 'fa'
  const first = ownerName?.trim().split(/\s+/)[0]
  const suggestions = pickSuggestions(signals, fa).map((s) => ({ text: fa ? s.fa : s.en, icon: s.icon }))
  const [proposals, setProposals] = useState<VigentoActionProposal[]>([])
  const [states, setStates] = useState<Record<string, VigentoActionState>>({})
  const conversationRef = useRef<string | null>(initial?.conversationId ?? null)

  const setState = useCallback((token: string, state: VigentoActionState) => {
    setStates((current) => ({ ...current, [token]: state }))
  }, [])

  const statesRef = useRef(states)
  statesRef.current = states

  // New cards replace the old ones. Without new cards, a card still waiting
  // stays (so «تأیید» typed in the chat can be answered with "press the
  // button"); finished or cancelled ones go, their receipt is in the chat.
  const onReply = useCallback((reply: VigentoReply) => {
    conversationRef.current = reply.conversationId
    const next = Array.isArray(reply.proposals) ? reply.proposals.filter(isVigentoActionProposal) : []
    if (next.length) {
      setProposals(next)
      setStates({})
      return
    }
    setProposals((current) => current.filter((p) => {
      const state = statesRef.current[p.token]
      return !state || state.status === 'idle' || (state.status === 'error' && !state.final)
    }))
  }, [])
  // Cards belong to the conversation they were drafted in.
  const onConversationChange = useCallback((id: string | null) => {
    conversationRef.current = id
    setProposals([])
    setStates({})
  }, [])

  return (
    <VigentoChat
      locale={locale}
      apiBase="/api/vigento/assistant"
      defaultTitle={fa ? 'ویجنتو' : 'Vigento'}
      greeting={`${vigentoGreeting(hour, fa)}${first ? (fa ? `، ${first}` : `, ${first}`) : ''}`}
      subtitle={fa ? 'دربارهٔ کسب‌وکارتان بپرسید یا بگویید چه چیزی را برایتان تنظیم کنم.' : 'Ask about your business, or tell me what to set up for you.'}
      suggestions={suggestions}
      note={
        <span className="inline-flex items-start gap-1.5">
          <ShieldCheck className="mt-1 size-3.5 shrink-0" aria-hidden="true" />
          <span>
            {fa
              ? 'سناریو و تنظیمات ایجنت را فقط بعد از تأیید شما روی کارت تغییر می‌دهم. بنویسید یا میکروفون را نگه دارید و بگویید.'
              : 'I change scenarios and agent settings only after you confirm on a card. Type, or hold the mic and speak.'}
          </span>
        </span>
      }
      backHref="/overview"
      initial={initial}
      initialQuestion={initialQuestion}
      placeholder={fa ? 'بپرسید یا بگویید چه کار کنم…' : 'Ask, or tell me what to do…'}
      onReply={onReply}
      onConversationChange={onConversationChange}
      renderAfterMessages={({ append, busy }) =>
        proposals.length ? (
          <div className="space-y-3">
            {proposals.map((proposal) => {
              const state = states[proposal.token] ?? { status: 'idle' as const }
              return (
                <VigentoActionCard
                  key={proposal.token}
                  proposal={proposal}
                  state={state}
                  locale={locale}
                  disabled={busy}
                  onCancel={() => setState(proposal.token, { status: 'cancelled' })}
                  onConfirm={async () => {
                    if (state.status === 'running' || state.status === 'done') return
                    setState(proposal.token, { status: 'running' })
                    try {
                      const response = await fetch('/api/vigento/assistant/actions', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ token: proposal.token, conversationId: conversationRef.current }),
                      })
                      const payload = (await response.json().catch(() => ({}))) as { ok?: boolean; error?: string; message?: string; href?: string | null }
                      if (!response.ok || !payload.ok) {
                        const code = payload.error || 'ACTION_FAILED'
                        setState(proposal.token, { status: 'error', code, final: vigentoActionError(code, fa).final })
                        return
                      }
                      setState(proposal.token, { status: 'done', href: payload.href ?? null })
                      if (payload.message) append(payload.message)
                    } catch {
                      setState(proposal.token, { status: 'error', code: 'NETWORK', final: false })
                    }
                  }}
                />
              )
            })}
          </div>
        ) : null
      }
    />
  )
}
