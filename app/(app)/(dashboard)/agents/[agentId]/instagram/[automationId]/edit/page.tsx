import { dashboardInstagramChannelFilter, hasMultipleInstagramAccounts } from '@/lib/instagram/accounts'
import { notFound, redirect } from 'next/navigation'
import { requireUser } from '@/lib/session'
import { prisma } from '@/lib/prisma'
import { AutomationForm } from '@/components/instagram/automation-form'
import {
	type Automation,
	type AutomationTrigger,
	type AutomationAction,
} from '@/components/instagram/types'
import { dashboardTitle } from '@/lib/dashboard/page-title'

export const generateMetadata = dashboardTitle('ویرایش سناریو', 'Edit scenario')

export const dynamic = 'force-dynamic'

/**
 * Full-page edit form for a single Instagram automation scenario.
 *
 * Loads the automation row by id (verifying workspace ownership via the
 * agent relation), then renders `<AutomationForm mode="edit" />` with the
 * row prefilled.
 */
export default async function EditAutomationPage(
	props: {
		params: Promise<{ agentId: string; automationId: string }>
	},
) {
	const params = await props.params
	const user = await requireUser()

	const row = await prisma.instagramAutomation.findFirst({
		where: { id: params.automationId, agentId: params.agentId, agent: { workspaceId: user.workspaceId } },
	})
	if (!row) notFound()
	const igChannel = await prisma.agentChannel.findFirst({
		where: { ...dashboardInstagramChannelFilter(user.workspaceId, row.channelId), id: row.channelId, agentId: row.agentId },
		select: { id: true, config: true },
	})
	if (!igChannel) redirect(`/agents/${row.agentId}/instagram`)

	const cfg = (igChannel.config ?? {}) as {
		botUsername?: string
	}
	const accountUsername = cfg.botUsername ?? 'vigent.bot'
	const accountAvatarUrl = `/api/agents/${row.agentId}/channels/${igChannel.id}/avatar`

	const automation: Automation = {
		id: row.id,
		agentId: row.agentId,
		channelId: row.channelId,
		type: row.type,
		name: row.name,
		active: row.active,
		priority: row.priority,
		trigger: row.trigger as unknown as AutomationTrigger,
		action: row.action as unknown as AutomationAction,
		createdAt: row.createdAt.toISOString(),
		updatedAt: row.updatedAt.toISOString(),
	}

	return (
		<AutomationForm
			agentId={row.agentId}
			channelId={igChannel.id}
			multiAccount={hasMultipleInstagramAccounts(user.workspaceId)}
			accountUsername={accountUsername}
			accountAvatarUrl={accountAvatarUrl}
			type={automation.type}
			mode="edit"
			initial={automation}
		/>
	)
}
