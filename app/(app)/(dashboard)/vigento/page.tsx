import { getLocale } from 'next-intl/server'
import { requireUser } from '@/lib/session'
import { prisma } from '@/lib/prisma'
import { dashboardTitle } from '@/lib/dashboard/page-title'
import { VigentoUserChat } from '@/components/vigento/vigento-user-chat'
import { tehranHour } from '@/lib/vigento/greeting'

export const generateMetadata = dashboardTitle('ویجنتو', 'Vigento')

export default async function VigentoPage(props: { searchParams: Promise<{ q?: string }> }) {
  const [user, localeValue, searchParams] = await Promise.all([requireUser(), getLocale(), props.searchParams])
  const locale = localeValue === 'en' ? 'en' : 'fa'
  // `?q=` comes from the overview and the header's «از ویجنتو بپرس».
  const initialQuestion = typeof searchParams.q === 'string' ? searchParams.q.slice(0, 1000) : undefined
  const workspaceId = user.workspaceId
  const weekAgo = new Date(Date.now() - 7 * 86_400_000)
  // The first suggestions follow what is going on in this workspace right now.
  // Every visit opens a fresh chat, so the route's skeleton (the greeting)
  // is always what arrives; earlier chats stay one tap away in the history.
  const [openConversations, handedOff, products, knowledgeNotReady, unanswered7d, agents, instagramChannels] = await Promise.all([
    prisma.conversation.count({ where: { workspaceId, status: 'OPEN' } }),
    prisma.conversation.count({ where: { workspaceId, handedOff: true, status: { not: 'RESOLVED' } } }),
    prisma.product.count({ where: { workspaceId, active: true } }),
    prisma.knowledgeBase.count({ where: { agent: { workspaceId }, status: { not: 'READY' } } }),
    prisma.message.count({ where: { unanswered: true, createdAt: { gte: weekAgo }, conversation: { workspaceId, isPlayground: false } } }),
    prisma.agent.count({ where: { workspaceId } }),
    prisma.agentChannel.count({ where: { type: 'INSTAGRAM', agent: { workspaceId } } }),
  ])

  return (
    <VigentoUserChat
      locale={locale}
      ownerName={user.name}
      hour={tehranHour()}
      initialQuestion={initialQuestion}
      initial={null}
      signals={{ openConversations, handedOff, products, knowledgeNotReady, unanswered7d, agents, instagramConnected: instagramChannels > 0 }}
    />
  )
}
