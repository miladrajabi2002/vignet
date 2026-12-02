import { redirect } from 'next/navigation'
import { getLocale } from 'next-intl/server'
import { requireUser } from '@/lib/session'
import { prisma } from '@/lib/prisma'
import { ImprovementCenter } from '@/components/agents/improvement-center'
import { PerformanceSummary } from '@/components/agents/performance-nav'
import { dashboardTitle } from '@/lib/dashboard/page-title'

export const generateMetadata = dashboardTitle('عملکرد', 'Performance')

const DAYS = 14

/** «عملکرد»: two headline numbers, then the suggestions (AG-B2). Older links into the improve tabs land where those sections live now. */
export default async function ImproveAgentPage({ params, searchParams }: {
  params: Promise<{ agentId: string }>
  searchParams: Promise<{ tab?: string }>
}) {
  const { agentId } = await params
  const { tab } = await searchParams
  if (tab === 'knowledge') redirect(`/agents/${agentId}/knowledge`)
  if (tab === 'behavior') redirect(`/agents/${agentId}/settings`)
  const fa = (await getLocale()) !== 'en'
  const user = await requireUser()
  const since = new Date()
  since.setHours(0, 0, 0, 0)
  since.setDate(since.getDate() - (DAYS - 1))
  const where = { workspaceId: user.workspaceId, agentId, isPlayground: false, createdAt: { gte: since } }
  const [conversations, resolved] = await Promise.all([
    prisma.conversation.count({ where }),
    prisma.conversation.count({ where: { ...where, status: 'RESOLVED' } }),
  ])
  return (
    <div className="space-y-4">
      <PerformanceSummary
        agentId={agentId}
        fa={fa}
        days={DAYS}
        conversations={conversations}
        resolveRate={conversations ? Math.round((resolved / conversations) * 100) : null}
      />
      <ImprovementCenter agentId={agentId} />
    </div>
  )
}
