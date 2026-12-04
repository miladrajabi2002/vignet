import { notFound } from 'next/navigation'
import { getTranslations, getLocale } from 'next-intl/server'
import { Bot } from '@/components/ui/icons'
import { requireUser } from '@/lib/session'
import { prisma } from '@/lib/prisma'
import { AgentTabs, type AgentTabItem } from '@/components/agents/agent-tabs'
import { AgentRenameButton } from '@/components/agents/agent-rename-button'
import { BackButton } from '@/components/dashboard/back-button'
import { SectionHead } from '@/components/dashboard/section-head'
import { LearningCountProvider } from '@/components/agents/learning-count'
import { getDashboardModules } from '@/lib/verticals/registry'
import { workspaceCapabilities } from '@/lib/verticals/profile'

export default async function AgentLayout(
  props: {
    children: React.ReactNode
    params: Promise<{ agentId: string }>
  }
) {
  const params = await props.params;

  const {
    children
  } = props;

  const user = await requireUser()
  const t = await getTranslations('agents')
  const isFa = (await getLocale()) !== 'en'

  const agent = await prisma.agent.findFirst({
    where: { id: params.agentId, workspaceId: user.workspaceId },
    select: { id: true, name: true, active: true, workspace: { select: { businessType: true, businessProfile: true } } },
  })
  if (!agent) notFound()

  const [learningCount, agentCount] = await Promise.all([
    prisma.improvementSuggestion.count({ where: { workspaceId: user.workspaceId, agentId: agent.id, status: 'PENDING' } }),
    prisma.agent.count({ where: { workspaceId: user.workspaceId } }),
  ])

  const hasProducts = getDashboardModules(workspaceCapabilities(agent.workspace)).includes('products')

  // Six tabs, named for what the owner wants to do; nothing nests deeper than
  // one more view switch («عملکرد» has numbers and suggestions).
  const tabs: AgentTabItem[] = [
    { key: 'overview', href: `/agents/${agent.id}`, label: isFa ? 'نمای کلی' : 'Overview' },
    { key: 'settings', href: `/agents/${agent.id}/settings`, label: isFa ? 'رفتار و پاسخ' : 'Behavior' },
    { key: 'knowledge', href: `/agents/${agent.id}/knowledge`, label: isFa ? 'دانش' : 'Knowledge' },
    ...(hasProducts ? [{ key: 'catalog', href: `/agents/${agent.id}/catalog`, label: isFa ? 'فروش' : 'Sales' }] : []),
    { key: 'channels', href: `/agents/${agent.id}/channels`, label: isFa ? 'اتصال‌ها' : 'Connections' },
    { key: 'improve', href: `/agents/${agent.id}/improve`, also: [`/agents/${agent.id}/analytics`], label: isFa ? 'عملکرد' : 'Performance', badge: learningCount },
  ]

  return (
    <LearningCountProvider key={agent.id} initialCount={learningCount}>
    <div className="mx-auto max-w-none">
      {/* SH-D2: the section head card. Its tabs are a sibling, not a child,
          so they can stick under the header for the whole page. */}
      <SectionHead
        className="mb-1"
        icon={<Bot />}
        light={agent.active ? 'live' : 'off'}
        lightLabel={agent.active ? t('active') : t('inactive')}
        title={agent.name}
        titleExtra={<AgentRenameButton agentId={agent.id} name={agent.name} />}
        // AG-x2: only workspaces that still have several agents have a list to return to.
        back={agentCount > 1 ? <BackButton href="/agents" label={t('title')} variant="icon" /> : undefined}
      />
      <AgentTabs agentId={agent.id} tabs={tabs} />

      <div className="mt-4 sm:mt-5">{children}</div>
    </div>
    </LearningCountProvider>
  )
}
