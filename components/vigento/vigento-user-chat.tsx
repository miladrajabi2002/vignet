'use client'

import { BookOpen, Bot, CircleAlert, Clock3, MessagesSquare, Package, Sparkles, Store, Users, Wallet, type LucideIcon } from 'lucide-react'
import { VigentoChat, type VigentoChatMessage, type VigentoLocale } from '@/components/vigento/vigento-chat'
import { vigentoGreeting } from '@/lib/vigento/greeting'

/** Live counts the page passes in so the first suggestions fit this workspace. */
export interface VigentoSignals {
  openConversations: number
  handedOff: number
  products: number
  knowledgeNotReady: number
  unanswered7d: number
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

/** Questions picked from what is going on right now come first. */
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
  return [...focus, ...generic].slice(0, 4)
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
  return (
    <VigentoChat
      locale={locale}
      apiBase="/api/vigento/assistant"
      defaultTitle={fa ? 'ویجنتو' : 'Vigento'}
      greeting={`${vigentoGreeting(hour, fa)}${first ? (fa ? `، ${first}` : `, ${first}`) : ''}`}
      subtitle={fa ? 'دربارهٔ کسب‌وکارتان بپرسید؛ از دادهٔ زندهٔ همین پنل جواب می‌دهم.' : 'Ask about your business; I answer from this panel’s live data.'}
      suggestions={suggestions}
      note={fa ? 'فقط می‌خوانم و چیزی را تغییر نمی‌دهم. سؤال را بنویسید یا میکروفون را نگه دارید و بگویید.' : 'I only read; I never change anything. Type, or hold the mic and speak.'}
      backHref="/overview"
      initial={initial}
      initialQuestion={initialQuestion}
      placeholder={fa ? 'از ویجنتو بپرسید…' : 'Ask Vigento…'}
    />
  )
}
