import { dashboardInstagramChannelFilter, hasMultipleInstagramAccounts } from '@/lib/instagram/accounts'
import { notFound, redirect } from 'next/navigation'
import { requireUser } from '@/lib/session'
import { prisma } from '@/lib/prisma'
import { AutomationForm } from '@/components/instagram/automation-form'
import { type AutomationType } from '@/components/instagram/types'
import { dashboardTitle } from '@/lib/dashboard/page-title'

export const generateMetadata = dashboardTitle('سناریوی جدید', 'New scenario')

export const dynamic = 'force-dynamic'

/**
 * Full-page create form for an Instagram automation scenario.
 *
 * Reads `searchParams.type` (DIRECT_MESSAGE | COMMENT | STORY) and renders
 * the client `<AutomationForm mode="create" />` with the matching type.
 */
export default async function NewAutomationPage(
        props: {
                params: Promise<{ agentId: string }>
                searchParams: Promise<{ type?: string; account?: string }>
        },
) {
        const params = await props.params
        const searchParams = await props.searchParams
        const user = await requireUser()

        const multiple = hasMultipleInstagramAccounts(user.workspaceId)
        const agent = await prisma.agent.findFirst({
                where: { id: params.agentId, workspaceId: user.workspaceId },
                select: {
                        id: true,
                        name: true,
                        channels: {
                                where: dashboardInstagramChannelFilter(user.workspaceId, searchParams.account),
                                select: { id: true, config: true },
                        },
                },
        })
        if (!agent) notFound()

        const igChannel = agent.channels[0]
        if (!igChannel) redirect(`/agents/${agent.id}/instagram`)

        const rawType = (searchParams.type ?? '').toUpperCase()
        const validTypes: AutomationType[] = ['DIRECT_MESSAGE', 'COMMENT', 'STORY']
        if (!validTypes.includes(rawType as AutomationType)) {
                // Default to DM when the type is missing/invalid.
                redirect(`/agents/${agent.id}/instagram/new?type=DIRECT_MESSAGE${multiple ? '&account=' + encodeURIComponent(igChannel.id) : ''}`)
        }
        const type = rawType as AutomationType

        const cfg = (igChannel.config ?? {}) as {
                botUsername?: string
        }
        const accountUsername = cfg.botUsername ?? 'vigent.bot'
        const accountAvatarUrl = `/api/agents/${agent.id}/channels/${igChannel.id}/avatar`

        return (
                <AutomationForm
                        agentId={agent.id}
                        channelId={igChannel.id}
                        multiAccount={multiple}
                        accountUsername={accountUsername}
                        accountAvatarUrl={accountAvatarUrl}
                        type={type}
                        mode="create"
                />
        )
}
