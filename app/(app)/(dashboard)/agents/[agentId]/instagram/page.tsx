import { notFound, redirect } from 'next/navigation'
import { hasMultipleInstagramAccounts, instagramChannelFilter } from '@/lib/instagram/accounts'
import { InstagramAccountSwitcher } from '@/components/instagram/account-switcher'
import { getFormatter, getLocale, getTranslations } from 'next-intl/server'
import { Camera, AlertCircle, CheckCircle2 } from 'lucide-react'
import { requireUser } from '@/lib/session'
import { prisma } from '@/lib/prisma'
import { InstagramAutomationManager } from '@/components/instagram/automation-manager'
import { getAutomationReports } from '@/lib/instagram/automation-report'
import { InstagramConnectFlow } from '@/components/channels/instagram-connect-wizard'
import { InstagramAccessGate } from '@/components/channels/instagram-access-gate'
import { instagramApprovalRequired, readInstagramAccess } from '@/lib/instagram/access'
import { InstagramStateHint } from '@/components/instagram/instagram-state-hint'
import { InstagramReconnectCard } from '@/components/instagram/reconnect-card'
import { isUnifiedInstagramTarget } from '@/lib/instagram/unified-login'
import {
        DEFAULT_SETTINGS,
        type Automation,
        type AutomationTrigger,
        type AutomationAction,
        type InstagramAutomationSettings,
        type ReplyPolicy,
} from '@/components/instagram/types'
import { dashboardTitle } from '@/lib/dashboard/page-title'

export const generateMetadata = dashboardTitle('اینستاگرام ایجنت', 'Agent Instagram')

export const dynamic = 'force-dynamic'

/** Query params the OAuth callback can append when it lands back here. */
type IgSearchParams = Record<string, string | string[] | undefined>

function readIgFlag(sp: IgSearchParams | undefined, key: string): boolean {
        return sp?.[key] === '1' || sp?.[key] === 'true'
}

function readIgError(sp: IgSearchParams | undefined): string | null {
        const v = sp?.ig_error
        return typeof v === 'string' && v ? v : null
}

/** The family tab to open the manager on (?tab=STORY…), validated. */
function readTab(sp: IgSearchParams | undefined): 'DIRECT_MESSAGE' | 'COMMENT' | 'STORY' | undefined {
        const v = sp?.tab
        const raw = (Array.isArray(v) ? v[0] : v)?.toUpperCase()
        return raw === 'COMMENT' || raw === 'STORY' ? raw : raw === 'DIRECT_MESSAGE' ? raw : undefined
}

export default async function InstagramAutomationPage(
        props: {
                params: Promise<{ agentId: string }>
                searchParams?: Promise<IgSearchParams>
                /** Where to land after a successful connect (workspace page passes "/instagram"). */
                returnTo?: string
                /** Pre-read redirect flags — used when embedded by the workspace /instagram page. */
                igConnected?: boolean
                igError?: string | null
                /** Pre-read ?tab= — the workspace /instagram page forwards it. */
                initialTab?: 'DIRECT_MESSAGE' | 'COMMENT' | 'STORY'
        },
) {
        const params = await props.params
        const sp = props.searchParams ? await props.searchParams : undefined
        return (
                <InstagramAutomationContent
                        agentId={params.agentId}
                        returnTo={props.returnTo ?? `/agents/${params.agentId}/instagram`}
                        igConnected={props.igConnected ?? readIgFlag(sp, 'ig_connected')}
                        igError={props.igError ?? readIgError(sp)}
                        initialTab={props.initialTab ?? readTab(sp)}
                        selectedAccount={typeof sp?.account === 'string' ? sp.account : undefined}
                />
        )
}

/**
 * Per-agent Instagram automation dashboard (v3). Loads the connected IG
 * channel + its automation scenarios + the channel-level
 * `InstagramAutomationSettings`, then mounts the client manager.
 *
 * The form (create/edit) lives on separate routes:
 *   - `/agents/{agentId}/instagram/new?type={tab}` (create)
 *   - `/agents/{agentId}/instagram/{id}/edit`      (edit)
 *
 * v3 settings shape: only `replyPolicy` + `stopWords` + `aiEnabled` are
 * surfaced in the UI (welcomeMessage + followUp* were removed). The backend
 * PATCH treats omitted fields as "skip", so we don't touch them.
 */
async function InstagramAutomationContent({
        agentId,
        returnTo,
        igConnected,
        igError,
        initialTab,
        selectedAccount,
}: {
        agentId: string
        returnTo: string
        igConnected: boolean
        igError: string | null
        selectedAccount?: string
        initialTab?: 'DIRECT_MESSAGE' | 'COMMENT' | 'STORY'
}) {
        const user = await requireUser()
        const [tc, locale] = await Promise.all([getTranslations('channels'), getLocale()])
        const fa = locale !== 'en'
        const multiple = hasMultipleInstagramAccounts(user.workspaceId)

        const agent = await prisma.agent.findFirst({
                where: { id: agentId, workspaceId: user.workspaceId },
                select: {
                        id: true,
                        name: true,
                        active: true,
                        workspace: { select: { onboardingCompleted: true } },
                        channels: {
                                where: multiple ? { type: 'INSTAGRAM' } : instagramChannelFilter(),
                                orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
                                select: { id: true, config: true, accountKey: true, active: true, healthStatus: true, healthCheckedAt: true, lastInboundAt: true },
                        },
                },
        })
        if (!agent) notFound()

        const igChannel = (multiple && agent.channels.find((channel) => channel.id === selectedAccount))
                || agent.channels.find((channel) => channel.active) || agent.channels[0]
        const disconnected = igChannel && (!igChannel.active || igChannel.healthStatus === 'down')
        const switcher = multiple && agent.channels.length > 0 && (
                <InstagramAccountSwitcher
                        accounts={agent.channels.map(({ id, active, config, healthStatus }) => {
                                const username = (config as { botUsername?: string } | null)?.botUsername
                                return {
                                        id,
                                        active,
                                        disconnected: !active || healthStatus === 'down',
                                        username: username ? '@' + username : (fa ? 'پیج اینستاگرام' : 'Instagram account'),
                                }
                        })}
                        selectedId={igChannel?.id}
                        agentId={agent.id}
                        returnTo={returnTo}
                        fa={fa}
                        testerApprovalRequired={instagramApprovalRequired()}
                        showReconnect={!disconnected}
                />
        )

        // Setup only connects the account. Scenarios are built from the
        // Instagram tab once the dashboard is open, so a connected account
        // goes straight back to the setup steps instead of the manager.
        if (igChannel && !agent.workspace.onboardingCompleted) redirect('/onboarding')

        // Status banners shown right after the OAuth round-trip lands back
        // here (?ig_connected=1 / ?ig_error=...). Mirrors the channels page.
        const statusBanner = igError ? (
                <div className="flex items-start gap-3 rounded-2xl border border-danger/30 bg-danger/5 p-4">
                        <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-danger" />
                        <div className="min-w-0 flex-1">
                                <p className="text-sm font-medium text-danger">{tc('igFailedTitle')}</p>
                                <p className="mt-0.5 text-xs leading-relaxed text-danger/80">
                                        {tc('igFailedBodyShort')}{' '}
                                        {igError === 'denied' && tc('igErrorDenied')}
                                        {igError === 'exchange' && tc('igErrorExchange')}
                                        {igError === 'state' && tc('igErrorState')}
                                        {igError === 'primary_reconnect_required' && (fa ? 'قبل از افزودن پیج جدید، پیج فعلی را یک بار دوباره وصل کنید.' : 'Reconnect the existing account once before adding another one.')}
                                        {igError === 'account_mismatch' && tc('igErrorAccountMismatch')}
                                        {igError === 'webhook_subscription' && tc('igErrorWebhookSubscription')}
                                        {igError === 'account_in_use' && (fa ? 'این پیج از قبل متصل است.' : 'This Instagram account is already connected.')}
                                        {igError === 'instagram_account_limit' && tc('igErrorAccountLimit')}
                                        {igError === 'channel_limit' && tc('igErrorChannelLimit')}
                                        {igError === 'audience_limit' && tc('igErrorAudienceLimit')}
                                </p>
                                {igError === 'audience_limit' && (
                                        <a href="/billing#vigent-plans" className="mt-2 inline-flex text-xs font-bold text-danger hover:underline">
                                                {tc('igUpgradePlan')}
                                        </a>
                                )}
                        </div>
                </div>
        ) : igConnected ? (
                <div className="flex items-start gap-3 rounded-2xl border border-success/30 bg-success/5 p-4">
                        <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-success" />
                        <div className="min-w-0 flex-1">
                                <p className="text-sm font-medium text-success">
                                        {tc('igConnectedTitle')}
                                </p>
                                <p className="mt-0.5 text-xs leading-relaxed text-success/80">
                                        {tc('igConnectedBodyShort')}
                                </p>
                        </div>
                </div>
        ) : null

        // Not connected — the connect flow lives HERE now. The operator starts
        // Instagram OAuth directly from this page (no detour through agent
        // settings → channels) and lands back on `returnTo` after connecting.
        if (!igChannel) {
                return (
                        <div className="space-y-5">
                                <InstagramStateHint connected={false} />
                                {statusBanner}
                                <div className="flex items-center gap-2.5">
                                        <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-gradient-to-br from-[#f58529] via-[#dd2a7b] to-[#8134af] text-white">
                                                <Camera className="h-5 w-5" />
                                        </div>
                                        <div>
                                                <h1 className="text-base font-bold text-[var(--text-primary)]">
                                                        {tc('igConnectTitle')}
                                                </h1>
                                                <p className="text-xs text-[var(--text-secondary)]">
                                                        {tc('igConnectHint')}
                                                </p>
                                        </div>
                                </div>
                                {/* Until Meta's review is through: the page's username goes to
                                    support first and the connect flow opens once it is approved. */}
                                <InstagramAccessGate
                                        initialAccess={await readInstagramAccess(user.workspaceId)}
                                        connectionGuide={instagramApprovalRequired() ? 'tester' : 'standard'}
                                >
                                        <InstagramConnectFlow
                                                agentId={agent.id}
                                                returnTo={returnTo}
                                                inlineActions
                                        />
                                </InstagramAccessGate>
                        </div>
                )
        }

        const { botUsername } = (igChannel.config ?? {}) as { botUsername?: string }
        const formatter = disconnected ? await getFormatter() : null
        const now = new Date()
        function relativeTimestamp(value: Date | null) {
                if (!value || !formatter) return undefined
                return { dateTime: value.toISOString(), label: formatter.relativeTime(value, now) }
        }
        const reconnectNotice = disconnected && (
                <InstagramReconnectCard
                        key={igChannel.id}
                        agentId={agent.id}
                        channelId={igChannel.id}
                        username={botUsername}
                        returnTo={`${returnTo}?${new URLSearchParams({ account: igChannel.id })}`}
                        checked={relativeTimestamp(igChannel.healthCheckedAt)}
                        lastMessage={relativeTimestamp(igChannel.lastInboundAt)}
                        canDisconnect={igChannel.active || igChannel.healthStatus === 'down'}
                        unifiedLogin={isUnifiedInstagramTarget(user, { mode: 'reconnect', channelId: igChannel.id })}
                        fa={fa}
                />
        )

        if (!igChannel.active) {
                return (
                        <div className="space-y-5">
                                <h1 className="flex items-center gap-2.5 text-base font-bold text-[var(--text-primary)]">
                                        <span className="grid size-10 place-items-center rounded-2xl bg-gradient-to-br from-[#f58529] via-[#dd2a7b] to-[#8134af] text-white">
                                                <Camera className="size-5" aria-hidden />
                                        </span>
                                        {tc('instagram')}
                                </h1>
                                {statusBanner}
                                {switcher}
                                {reconnectNotice}
                        </div>
                )
        }

        // Pull the connected IG account's display info from the channel config.
        const accountUsername = botUsername ?? 'vigent.bot'
        const accountAvatarUrl = `/api/agents/${agent.id}/channels/${igChannel.id}/avatar`

        const [rows, settingsRow] = await Promise.all([
                prisma.instagramAutomation.findMany({
                        where: { agentId: agent.id, channelId: igChannel.id },
                        orderBy: [{ type: 'asc' }, { priority: 'desc' }, { createdAt: 'desc' }],
                }),
                prisma.instagramAutomationSettings.findUnique({
                        where: { agentId_accountKey: { agentId: agent.id, accountKey: igChannel.accountKey } },
                }),
        ])

        const automations: Automation[] = rows.map((r) => ({
                id: r.id,
                agentId: r.agentId,
                channelId: r.channelId,
                type: r.type,
                name: r.name,
                active: r.active,
                priority: r.priority,
                trigger: r.trigger as unknown as AutomationTrigger,
                action: r.action as unknown as AutomationAction,
                createdAt: r.createdAt.toISOString(),
                updatedAt: r.updatedAt.toISOString(),
        }))

        const settings = normalizeSettings(settingsRow)
        const reports = await getAutomationReports({ workspaceId: user.workspaceId, automationIds: rows.map((row) => row.id) })

        return (
                <div className="mx-auto max-w-none space-y-5">
                        <InstagramStateHint connected />
                        {statusBanner}
                        {switcher}
                        <InstagramAutomationManager
                                key={igChannel.id}
                                multiAccount={multiple}
                                agentId={agent.id}
                                channelId={igChannel.id}
                                agentActive={agent.active}
                                accountUsername={accountUsername}
                                accountAvatarUrl={accountAvatarUrl}
                                connectionNotice={reconnectNotice}
                                initialAutomations={automations}
                                initialSettings={settings}
                                initialTab={initialTab}
                                reports={reports}
                        />
                </div>
        )
}

/** Coerce an unknown settings blob into a fully-typed InstagramAutomationSettings (v3). */
function normalizeSettings(raw: unknown): InstagramAutomationSettings {
        if (!raw || typeof raw !== 'object') return DEFAULT_SETTINGS
        const s = raw as Record<string, unknown>
        const replyPolicy = (
                ['ALL_AGENT', 'AGENT_EXCEPT_SCENARIOS', 'AUTOMATION_ONLY'].includes(
                        String(s.replyPolicy ?? ''),
                )
                        ? s.replyPolicy
                        : 'AGENT_EXCEPT_SCENARIOS'
        ) as ReplyPolicy
        const policy = (key: string): ReplyPolicy =>
                (['ALL_AGENT', 'AGENT_EXCEPT_SCENARIOS', 'AUTOMATION_ONLY'].includes(String(s[key] ?? ''))
                        ? s[key]
                        : replyPolicy) as ReplyPolicy
        return {
                replyPolicy,
                dmReplyPolicy: policy('dmReplyPolicy'),
                storyReplyPolicy: policy('storyReplyPolicy'),
                commentReplyPolicy: policy('commentReplyPolicy'),
                stopWords: Array.isArray(s.stopWords)
                        ? s.stopWords.filter((x): x is string => typeof x === 'string')
                        : [],
                aiEnabled: typeof s.aiEnabled === 'boolean' ? s.aiEnabled : true,
                storyReactionReplyEnabled: s.storyReactionReplyEnabled === true,
                storyReactionReplyText: typeof s.storyReactionReplyText === 'string' ? s.storyReactionReplyText : null,
                commentEmojiReplyEnabled: s.commentEmojiReplyEnabled === true,
                commentEmojiReplyText: typeof s.commentEmojiReplyText === 'string' ? s.commentEmojiReplyText : null,
                likeDmAfterReply: s.likeDmAfterReply === true,
                likeStoryReplyAfterReply: s.likeStoryReplyAfterReply === true,
                likeStoryReactionAfterReply: s.likeStoryReactionAfterReply === true,
                // Comment likes are not supported by the current Meta adapter/connection.
                likeCommentAfterReply: false,
        }
}
