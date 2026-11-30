import { readUnifiedInstagramAccountId } from '@/lib/instagram/unified-account'
import { NextResponse, after } from 'next/server'
import { z } from 'zod'
import type { Prisma } from '@prisma/client'
import { getCurrentUser } from '@/lib/session'
import { prisma } from '@/lib/prisma'
import { syncOnboarding } from '@/lib/onboarding'
import { invalidateWidgetConfig } from '@/lib/widget/cache'
import { normalizeMessengerSettings } from '@/lib/channels/config'
import { isMessengerType } from '@/lib/channels/registry'
import { disconnectedInstagramConfig, hasMultipleInstagramAccounts } from '@/lib/instagram/accounts'
import { readIgUserId, readPageToken, readUserToken } from '@/lib/instagram/config'
import { unsubscribeUnifiedInstagram } from '@/lib/instagram/unified-login'
import { unsubscribeIgUserFromWebhook } from '@/lib/instagram/oauth'
import { captureError } from '@/lib/errors/capture'

type Params = { params: Promise<{ agentId: string; channelId: string }> }

const settingsSchema = z.object({
        quickReplies: z.array(z.string().max(40)).max(4),
})

/**
 * Update a messenger channel's behavior settings (config.settings), preserving
 * the credential fields (botTokenEnc / webhookToken) untouched.
 */
export async function PATCH(req: Request, props: Params) {
        const params = await props.params
        const user = await getCurrentUser()
        if (!user) return NextResponse.json({ error: 'UNAUTHORIZED' }, { status: 401 })

        const channel = await prisma.agentChannel.findFirst({
                where: {
                        id: params.channelId,
                        agentId: params.agentId,
                        agent: { workspaceId: user.workspaceId },
                },
                select: { id: true, type: true, config: true },
        })
        if (!channel) return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 })
        if (!isMessengerType(channel.type)) {
                return NextResponse.json({ error: 'UNSUPPORTED' }, { status: 400 })
        }

        const json = await req.json().catch(() => null)
        const parsed = settingsSchema.safeParse(json)
        if (!parsed.success) return NextResponse.json({ error: 'INVALID' }, { status: 400 })

        const existing =
                channel.config && typeof channel.config === 'object'
                        ? (channel.config as Record<string, unknown>)
                        : {}
        const merged = { ...existing, settings: parsed.data }
        // Re-normalize so only known keys with sane bounds are persisted.
        const settings = normalizeMessengerSettings(merged as Prisma.JsonValue)

        await prisma.agentChannel.update({
                where: { id: channel.id },
                data: { config: { ...existing, settings } as unknown as Prisma.InputJsonValue },
        })

        return NextResponse.json({ ok: true, settings })
}

export async function DELETE(_req: Request, props: Params) {
    const params = await props.params;
    const user = await getCurrentUser()
    if (!user) return NextResponse.json({ error: 'UNAUTHORIZED' }, { status: 401 })

    const channel = await prisma.agentChannel.findFirst({
                where: {
                        id: params.channelId,
                        agentId: params.agentId,
                        agent: { workspaceId: user.workspaceId },
                },
                select: {
                        id: true,
                        type: true,
                        config: true,
                        active: true,
                        agent: { select: { workspaceId: true } },
                },
        })
    if (!channel) return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 })

    // The local channel row is the source of truth for «connected». It is
    // deleted FIRST: the owner asked to disconnect, so a slow or unreachable
    // Meta API must never keep the connection alive locally. The previous
    // order awaited an untimed fetch to graph.instagram.com before the delete;
    // when that call hung, the row stayed and the account still showed as
    // connected («قطع اتصال می‌کنیم، بازم وصله»).
    if (channel.type === 'INSTAGRAM' && hasMultipleInstagramAccounts(user.workspaceId)) {
        const disconnected = await prisma.agentChannel.updateMany({
            where: { id: channel.id, active: channel.active, config: { equals: channel.config as Prisma.InputJsonValue } },
            data: {
                active: false,
                config: disconnectedInstagramConfig(channel.config) as Prisma.InputJsonObject,
                healthStatus: 'unknown',
                healthError: null,
                healthCheckedAt: null,
            },
        })
        if (!disconnected.count) {
            const current = await prisma.agentChannel.findUnique({ where: { id: channel.id }, select: { active: true } })
            if (current) return NextResponse.json({ error: 'CONNECTION_CHANGED' }, { status: 409 })
            return NextResponse.json({ ok: true })
        }
    } else {
        await prisma.agentChannel.delete({ where: { id: channel.id } })
    }
    await syncOnboarding(user.workspaceId)

    // Bust widget cache if we just removed a WEB_WIDGET channel.
    if (channel.type === 'WEB_WIDGET') {
                void invalidateWidgetConfig(params.agentId).catch(() => {})
        }

    // Best-effort Meta-side unsubscribe AFTER the row is gone, bounded by a
    // timeout inside the helper so a hanging call can never delay anything.
    // Direct Instagram Login stores igUserId + userTokenEnc. Legacy Facebook
    // Login connections use a different subscription edge and are left alone.
    if (channel.type === 'INSTAGRAM') {
                const unifiedId = readUnifiedInstagramAccountId(channel.config)
                const config = channel.config as Record<string, unknown> | null
                if (unifiedId || (config?.igUserId && config.userTokenEnc)) {
                        const igUserId = unifiedId ?? readIgUserId(channel.config)
                        const token = unifiedId ? readPageToken(channel.config) : readUserToken(channel.config)
                        if (igUserId && token) {
                                after(async () => {
                                        const current = await prisma.agentChannel.findUnique({ where: { id: channel.id }, select: { active: true } })
                                        if (current?.active) return
                                        const removed = await (unifiedId ? unsubscribeUnifiedInstagram : unsubscribeIgUserFromWebhook)(igUserId, token)
                                        if (!removed) {
                                                captureError(
                                                        'instagram:webhook-unsubscribe',
                                                        new Error(`Failed to unsubscribe Instagram webhook for ${igUserId}`),
                                                        { level: 'warn', workspaceId: channel.agent.workspaceId, metadata: { channelId: channel.id } },
                                                )
                                        }
                                })
                        }
                }
        }

    return NextResponse.json({ ok: true })
}
