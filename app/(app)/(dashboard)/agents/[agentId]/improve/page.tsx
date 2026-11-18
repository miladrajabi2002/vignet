import { redirect } from 'next/navigation'
import { getLocale } from 'next-intl/server'
import { requireUser } from '@/lib/session'
import { prisma } from '@/lib/prisma'
import { ImprovementCenter } from '@/components/agents/improvement-center'
import { PerformanceNav } from '@/components/agents/performance-nav'
import { dashboardTitle } from '@/lib/dashboard/page-title'

export const generateMetadata = dashboardTitle('پیشنهادهای بهبود', 'Improvement suggestions')

/** «عملکرد › پیشنهادهای بهبود». Older links into the improve tabs land where those sections live now. */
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
  const pending = await prisma.improvementSuggestion.count({ where: { workspaceId: user.workspaceId, agentId, status: 'PENDING' } })
  return (
    <div className="space-y-4">
      <PerformanceNav agentId={agentId} active="learning" fa={fa} pending={pending} />
      <ImprovementCenter agentId={agentId} />
    </div>
  )
}
