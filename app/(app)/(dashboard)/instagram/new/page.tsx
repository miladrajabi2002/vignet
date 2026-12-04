import { dashboardInstagramChannelFilter, hasMultipleInstagramAccounts } from '@/lib/instagram/accounts'
import { redirect } from 'next/navigation'
import { requireUser } from '@/lib/session'
import { prisma } from '@/lib/prisma'
import { AutomationForm } from '@/components/instagram/automation-form'
import { type AutomationType } from '@/components/instagram/types'
import { dashboardTitle } from '@/lib/dashboard/page-title'

export const generateMetadata = dashboardTitle('سناریوی جدید', 'New scenario')

export const dynamic = 'force-dynamic'

export default async function NewInstagramAutomationPage({
  searchParams,
}: {
  searchParams: Promise<{ agentId?: string; type?: string; account?: string }>
}) {
  const query = await searchParams
  const user = await requireUser()
  const multiple = hasMultipleInstagramAccounts(user.workspaceId)
  const agent = await prisma.agent.findFirst({
    where: {
      workspaceId: user.workspaceId,
      ...(query.agentId ? { id: query.agentId } : {}),
      channels: { some: { type: 'INSTAGRAM', active: true } },
    },
    orderBy: [{ active: 'desc' }, { createdAt: 'asc' }],
    select: {
      id: true,
      channels: {
        where: dashboardInstagramChannelFilter(user.workspaceId, query.account),
        select: { id: true, config: true },
      },
    },
  })
  // No agent with Instagram connected: the Instagram page explains how to connect, not a 404.
  if (!agent) redirect('/instagram')

  const igChannel = agent.channels[0]
  if (!igChannel) redirect('/instagram')

  const rawType = (query.type ?? '').toUpperCase()
  const validTypes: AutomationType[] = ['DIRECT_MESSAGE', 'COMMENT', 'STORY']
  if (!validTypes.includes(rawType as AutomationType)) {
    redirect(`/instagram/new?agentId=${agent.id}&type=DIRECT_MESSAGE${multiple ? '&account=' + encodeURIComponent(igChannel.id) : ''}`)
  }

  const config = (igChannel.config ?? {}) as {
    botUsername?: string
  }

  return (
    <AutomationForm
      agentId={agent.id}
      channelId={igChannel.id}
      multiAccount={multiple}
      accountUsername={config.botUsername ?? 'vigent.bot'}
      accountAvatarUrl={`/api/agents/${agent.id}/channels/${igChannel.id}/avatar`}
      type={rawType as AutomationType}
      mode="create"
    />
  )
}
