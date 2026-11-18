import { getLocale } from 'next-intl/server'
import { requireUser } from '@/lib/session'
import { prisma } from '@/lib/prisma'
import { dashboardTitle } from '@/lib/dashboard/page-title'
import { createWorkspaceVigentoContext } from '@/lib/vigento/access'
import { WorkspaceVigentoRepository } from '@/lib/vigento/workspace-repository'
import { VigentoUserChat } from '@/components/vigento/vigento-user-chat'
import { tehranHour } from '@/lib/vigento/greeting'

export const generateMetadata = dashboardTitle('ویجنتو', 'Vigento')

/** A visit within this window continues the last conversation; later ones start fresh. */
const CONTINUE_MS = 6 * 3600_000

export default async function VigentoPage(props: { searchParams: Promise<{ q?: string }> }) {
  const [user, localeValue, searchParams] = await Promise.all([requireUser(), getLocale(), props.searchParams])
  const locale = localeValue === 'en' ? 'en' : 'fa'
  // `?q=` comes from the overview and the header's «از ویجنتو بپرس».
  const initialQuestion = typeof searchParams.q === 'string' ? searchParams.q.slice(0, 1000) : undefined
  const workspaceId = user.workspaceId
  const weekAgo = new Date(Date.now() - 7 * 86_400_000)
  const repository = new WorkspaceVigentoRepository(createWorkspaceVigentoContext(user))
  // The first suggestions follow what is going on in this workspace right now.
  const [openConversations, handedOff, products, knowledgeNotReady, unanswered7d, latest] = await Promise.all([
    prisma.conversation.count({ where: { workspaceId, status: 'OPEN' } }),
    prisma.conversation.count({ where: { workspaceId, handedOff: true, status: { not: 'RESOLVED' } } }),
    prisma.product.count({ where: { workspaceId, active: true } }),
    prisma.knowledgeBase.count({ where: { agent: { workspaceId }, status: { not: 'READY' } } }),
    prisma.message.count({ where: { unanswered: true, createdAt: { gte: weekAgo }, conversation: { workspaceId, isPlayground: false } } }),
    initialQuestion ? Promise.resolve([]) : repository.listConversations(1),
  ])
  const recent = latest[0] && Date.now() - new Date(latest[0].updatedAt).getTime() < CONTINUE_MS ? latest[0] : null
  const initial = recent ? { conversationId: recent.id, messages: await repository.loadMessages(recent.id) } : null

  return (
    <VigentoUserChat
      locale={locale}
      ownerName={user.name}
      hour={tehranHour()}
      initialQuestion={initialQuestion}
      initial={initial?.messages.length ? initial : null}
      signals={{ openConversations, handedOff, products, knowledgeNotReady, unanswered7d }}
    />
  )
}
