import { PaymentReviewStrip } from '@/components/payments/payment-review'
import { Suspense } from 'react'
import { getTranslations, getLocale } from 'next-intl/server'
import { Prisma, type ChannelType, type ContentType, type ConvStatus } from '@prisma/client'
import { MessagesSquare } from 'lucide-react'
import { requireUser } from '@/lib/session'
import { prisma } from '@/lib/prisma'
import { ChannelBadge } from '@/components/crm/channel-badge'
import { ConversationFilters } from '@/components/dashboard/conversation-filters'
import { CrmFiltersSkeleton } from '@/components/dashboard/dashboard-skeletons'
import { smartTime, formatDateTime } from '@/lib/format'
import { conversationPreviewText } from '@/lib/conversations/preview'
import {
        contactDisplayName,
        channelHandleFor,
        channelAvatarFor,
} from '@/lib/crm/display'
import { Pagination } from '@/components/ui/pagination'
import { cn } from '@/lib/utils'
import { PageHeader } from '@/components/dashboard/page-header'
import { CampaignLaunchButton } from '@/components/crm/campaign-launch-button'
import { inboundSourceTag, readInboundSource } from '@/lib/conversations/source'
import { isStandaloneInstagramReaction, presentConversationMessages } from '@/lib/conversations/reactions'
import { conversationLiveVersion } from '@/lib/crm/live-version'
import { ContactAvatar } from '@/components/crm/contact-avatar'
import { contactAvatarSrc } from '@/lib/crm/avatar'
import { PaidOrderTag, SalesInsightText, SatisfactionText } from '@/components/crm/sales-insight'
import { conversationsAwaitingHandling } from '@/lib/payments/card/fulfilment'
import { SalesInsightBackfill } from '@/components/crm/sales-insight-backfill'
import { SALES_INTELLIGENCE_VERSION } from '@/lib/ai/sales-intelligence'
import { customerAuthoredText } from '@/lib/ai/handoff'
import { DISSATISFIED_BELOW } from '@/lib/ai/turn-signal'
import { BulkDeleteMenu } from '@/components/ui/bulk-delete-menu'
import {
        LiveArrivalItem,
        LiveArrivalProvider,
        LiveArrivalStatus,
        LiveRefreshProbe,
} from '@/components/crm/live-arrivals'
import { MobileConversationCard } from '@/components/crm/mobile-conversation-card'
import { MobileConversationList } from '@/components/crm/mobile-conversation-list'
import { ConversationLink } from '@/components/crm/conversation-link'
import { InboxConversationActions } from '@/components/crm/inbox-conversation-actions'
import { searchVariants } from '@/lib/search/persian'
import { LiveEmptyState } from '@/components/ui/live-empty-state'
import { ConversationSelectCheckbox, ConversationSelectRow, ConversationSelectionProvider } from '@/components/crm/conversation-selection'
import { InboxRowPending } from '@/components/crm/inbox-row-pending'
import { ConversationStatusDot } from '@/components/crm/conversation-status-dot'
import { dashboardTitle } from '@/lib/dashboard/page-title'

export const generateMetadata = dashboardTitle('گفتگوها', 'Conversations')

const PAGE_SIZE = 20
const PREVIEW_MESSAGE_LIMIT = 12
const VALID_STATUSES = new Set<ConvStatus>(['OPEN', 'RESOLVED', 'HANDED_OFF'])
const VALID_CHANNELS = new Set<ChannelType>([
        'TELEGRAM',
        'WHATSAPP',
        'INSTAGRAM',
        'RUBIKA',
        'BALE',
        'WEB_WIDGET',
        'API',
        'CHAT_LINK',
])
type SalesFilter = 'PAID' | 'HIGH_INTENT' | 'DISSATISFIED' | 'BUYER' | 'INFORMATION_SEEKER' | 'EXISTING_CUSTOMER' | 'SUPPORT_SEEKER'
const VALID_SALES_FILTERS = new Set<SalesFilter>([
        'PAID',
        'HIGH_INTENT',
        'DISSATISFIED',
        'BUYER',
        'INFORMATION_SEEKER',
        'EXISTING_CUSTOMER',
        'SUPPORT_SEEKER',
])

const CHANNEL_LABELS_FA: Record<string, string> = {
        TELEGRAM: 'تلگرام',
        WHATSAPP: 'واتساپ',
        INSTAGRAM: 'اینستاگرام',
        RUBIKA: 'روبیکا',
        BALE: 'بله',
        WEB_WIDGET: 'ویجت سایت',
        API: 'API',
        CHAT_LINK: 'چت لینک',
}

export default async function ConversationsPage(props: {
        searchParams: Promise<{
                page?: string
                channel?: string
                status?: string
                agent?: string
                sales?: string
                q?: string
        }>
}) {
        const searchParams = await props.searchParams
        const user = await requireUser()
        const t = await getTranslations('conversations')
        const locale = (await getLocale()) === 'en' ? 'en' : 'fa'
        const isFa = locale === 'fa'

        const page = Math.max(1, Number(searchParams.page) || 1)

        // ── Filters from query string ──
        const channelFilter = VALID_CHANNELS.has(searchParams.channel as ChannelType)
                ? (searchParams.channel as ChannelType)
                : undefined
        const statusFilter = VALID_STATUSES.has(searchParams.status as ConvStatus)
                ? (searchParams.status as ConvStatus)
                : undefined
        const agentFilter = searchParams.agent?.trim().slice(0, 64) || undefined
        const salesFilter = VALID_SALES_FILTERS.has(searchParams.sales as SalesFilter)
                ? (searchParams.sales as SalesFilter)
                : undefined
        const query = searchParams.q?.trim().slice(0, 120) || undefined

        // Conversations whose paid order the owner has not delivered yet.
        const paidWaitingIds = await conversationsAwaitingHandling(user.workspaceId)
        const paidWaiting = new Set(paidWaitingIds)

        const where: Prisma.ConversationWhereInput = { workspaceId: user.workspaceId }
        if (channelFilter) where.channel = channelFilter
        if (statusFilter) where.status = statusFilter
        if (agentFilter) where.agentId = agentFilter
        if (salesFilter === 'PAID') {
                where.id = { in: paidWaitingIds }
        } else if (salesFilter === 'HIGH_INTENT') {
                where.salesInsight = { is: { buyerProbability: { gte: 50 }, leadType: 'BUYER' } }
        } else if (salesFilter === 'DISSATISFIED') {
                where.salesInsight = { is: { satisfaction: { lt: DISSATISFIED_BELOW } } }
        } else if (salesFilter) {
                where.salesInsight = { is: { leadType: salesFilter } }
        }
        if (query) {
                where.OR = searchVariants(query).flatMap((term): Prisma.ConversationWhereInput[] => [
                        { summary: { contains: term, mode: 'insensitive' } },
                        { contact: { name: { contains: term, mode: 'insensitive' } } },
                        { contact: { phone: { contains: term } } },
                        { contact: { telegramUsername: { contains: term, mode: 'insensitive' } } },
                        { contact: { baleUsername: { contains: term, mode: 'insensitive' } } },
                        { contact: { rubikaUsername: { contains: term, mode: 'insensitive' } } },
                        { contact: { instagramUsername: { contains: term, mode: 'insensitive' } } },
                        { messages: { some: { content: { contains: term, mode: 'insensitive' } } } },
                ])
        }

        const [
                conversations,
                totalCount,
                matchedCount,
                openCount,
                resolvedCount,
                handedOffCount,
                channelGroups,
                agents,
                audienceContacts,
                latestConversation,
                latestContactVersion,
                salesGroups,
                highIntentCount,
                dissatisfiedCount,
                missingSalesInsightCount,
        ] = await Promise.all([
                prisma.conversation.findMany({
                        where,
                        orderBy: [
                                // The inbox is chronological. Operator handoffs remain available
                                // through the dedicated status filter instead of pinning old threads.
                                { lastMessageAt: { sort: 'desc', nulls: 'last' } },
                                { createdAt: 'desc' },
                                { id: 'desc' },
                        ],
                        skip: (page - 1) * PAGE_SIZE,
                        take: PAGE_SIZE + 1,
                        select: {
                                id: true,
                                channel: true,
                                externalId: true,
                                status: true,
                                handedOff: true,
                                messageCount: true,
                                lastMessageAt: true,
                                createdAt: true,
                                agent: { select: { name: true } },
                                contact: {
                                        select: {
                                                id: true,
                                                name: true,
                                                phone: true,
                                                telegramUsername: true,
                                                baleUsername: true,
                                                rubikaUsername: true,
                                                whatsappName: true,
                                                instagramUsername: true,
                                                instagramAvatarUrl: true,
                                                telegramAvatarUrl: true,
                                                baleAvatarUrl: true,
                                                rubikaAvatarUrl: true,
                                                whatsappAvatarUrl: true,
                                        },
                                },
                                messages: {
                                        // Timeline rows (handoff, notes) are not messages to preview.
                                        where: { role: { in: ['USER', 'ASSISTANT'] } },
                                        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
                                        // Keep enough history to fold a short run of legacy
                                        // standalone reactions into the message they belong to.
                                        take: PREVIEW_MESSAGE_LIMIT,
                                        select: { id: true, content: true, contentType: true, role: true, metadata: true, createdAt: true },
                                },
                                handoffAlerts: {
                                        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
                                        take: 1,
                                        select: { reason: true },
                                },
                                salesInsight: {
                                        select: { leadType: true, buyerProbability: true, satisfaction: true },
                                },
                        },
                }),
                prisma.conversation.count({ where: { workspaceId: user.workspaceId } }),
                prisma.conversation.count({ where }),
                prisma.conversation.count({
                        where: { workspaceId: user.workspaceId, status: 'OPEN' },
                }),
                prisma.conversation.count({
                        where: { workspaceId: user.workspaceId, status: 'RESOLVED' },
                }),
                prisma.conversation.count({
                        where: { workspaceId: user.workspaceId, status: 'HANDED_OFF', handedOff: true },
                }),
                // Available channels for the filter pills.
                prisma.conversation.groupBy({
                        by: ['channel'],
                        where: { workspaceId: user.workspaceId },
                        _count: { _all: true },
                }),
                prisma.agent.findMany({
                        where: { workspaceId: user.workspaceId, conversations: { some: { deletedAt: null } } },
                        orderBy: { name: 'asc' },
                        select: {
                                id: true,
                                name: true,
                                _count: { select: { conversations: { where: { deletedAt: null } } } },
                        },
                }),
                prisma.conversation.findMany({
                        where: { ...where, contactId: { not: null } },
                        distinct: ['contactId'],
                        orderBy: { lastMessageAt: 'desc' },
                        take: 500,
                        select: { contactId: true },
                }),
                prisma.conversation.findFirst({
                        where: { workspaceId: user.workspaceId },
                        orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
                        select: {
                                id: true,
                                updatedAt: true,
                        },
                }),
                prisma.contact.findFirst({
                        where: { workspaceId: user.workspaceId },
                        orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
                        select: { id: true, updatedAt: true },
                }),
                prisma.conversationSalesInsight.groupBy({
                        by: ['leadType'],
                        where: { workspaceId: user.workspaceId },
                        _count: { _all: true },
                }),
                prisma.conversationSalesInsight.count({
                        where: { workspaceId: user.workspaceId, leadType: 'BUYER', buyerProbability: { gte: 50 } },
                }),
                prisma.conversationSalesInsight.count({
                        where: { workspaceId: user.workspaceId, satisfaction: { lt: DISSATISFIED_BELOW } },
                        // Zero until the satisfaction migration is applied.
                }).catch(() => 0),
                prisma.conversation.count({
                        where: {
                                workspaceId: user.workspaceId,
                                messages: { some: { role: 'USER' } },
                                OR: [
                                        { salesInsight: { is: null } },
                                        { salesInsight: { is: { modelVersion: { not: SALES_INTELLIGENCE_VERSION } } } },
                                ],
                        },
                }),
        ])

        const hasNext = conversations.length > PAGE_SIZE
        const pageItems = hasNext ? conversations.slice(0, PAGE_SIZE) : conversations

        // Agent replies and legacy reactions can push the latest customer message out of the preview.
        const olderInboundIds = pageItems
                .filter(({ messages }) => messages.length === PREVIEW_MESSAGE_LIMIT &&
                        !messages.some((message) => message.role === 'USER' && !isStandaloneInstagramReaction(message)))
                .map(({ id }) => id)
        const olderInbound = olderInboundIds.length === 0 ? [] : await prisma.$queryRaw<Array<{
                conversationId: string
                content: string
                contentType: ContentType
        }>>`
                SELECT c.id AS "conversationId", m.content, m."contentType"
                FROM "Conversation" c
                CROSS JOIN LATERAL (
                        SELECT content, "contentType"
                        FROM "Message"
                        WHERE "conversationId" = c.id AND role = 'USER'
                          AND (metadata #>> '{vigentoInbound,channel}' IS DISTINCT FROM 'INSTAGRAM'
                            OR metadata #>> '{vigentoInbound,kind}' IS DISTINCT FROM 'REACTION')
                        ORDER BY "createdAt" DESC, id DESC
                        LIMIT 1
                ) m
                WHERE c."workspaceId" = ${user.workspaceId} AND c."deletedAt" IS NULL AND NOT c."isPlayground"
                  AND c.id IN (${Prisma.join(olderInboundIds)})
        `
        const olderInboundById = new Map(olderInbound.map((message) => [message.conversationId, message]))

        const liveVersion = conversationLiveVersion({
                count: totalCount,
                latestConversation,
                latestContact: latestContactVersion,
        })
        const liveScope = [
                page,
                channelFilter ?? '',
                statusFilter ?? '',
                agentFilter ?? '',
                salesFilter ?? '',
                query ?? '',
        ].join(':')

        // Build filter pill hrefs (resets to page 1).
        const channelLabels = isFa ? CHANNEL_LABELS_FA : null
        const availableChannels = channelGroups
                .map((g) => ({ channel: g.channel, count: g._count._all }))
                .sort((a, b) => b.count - a.count)
        const salesCounts = new Map(salesGroups.map((group) => [group.leadType, group._count._all]))
        const statusLabels: Record<ConvStatus, string> = {
                OPEN: isFa ? 'باز' : 'Open',
                RESOLVED: isFa ? 'حل‌شده' : 'Resolved',
                HANDED_OFF: isFa ? 'منتظر شما' : 'Waiting for you',
        }
        const inboxItems = pageItems.map((conversation) => {
                const presentation = presentConversationMessages([...conversation.messages].reverse())
                const last = presentation.messages.at(-1)
                const lastInbound = presentation.messages.findLast((message) => message.role === 'USER')
                const customerMessage = lastInbound ?? olderInboundById.get(conversation.id)
                const lastReactions = last ? presentation.reactionsByMessageId.get(last.id) ?? [] : []
                const reactionEmoji = lastReactions.at(-1)?.emoji ?? null
                const sourceTag = lastInbound
                        ? inboundSourceTag(readInboundSource(lastInbound.metadata), conversation.externalId)
                        : null
                const channelHandle = channelHandleFor({
                        channel: conversation.channel,
                        telegramUsername: conversation.contact?.telegramUsername,
                        baleUsername: conversation.contact?.baleUsername,
                        rubikaUsername: conversation.contact?.rubikaUsername,
                        whatsappName: conversation.contact?.whatsappName,
                        instagramUsername: conversation.contact?.instagramUsername,
                })
                const channelAvatar = channelAvatarFor({
                        channel: conversation.channel,
                        telegramAvatarUrl: conversation.contact?.telegramAvatarUrl,
                        baleAvatarUrl: conversation.contact?.baleAvatarUrl,
                        rubikaAvatarUrl: conversation.contact?.rubikaAvatarUrl,
                        whatsappAvatarUrl: conversation.contact?.whatsappAvatarUrl,
                        instagramAvatarUrl: conversation.contact?.instagramAvatarUrl,
                })
                const channelAvatarSrc = contactAvatarSrc({
                        contactId: conversation.contact?.id,
                        channel: conversation.channel,
                        rawUrl: channelAvatar,
                })
                const who = contactDisplayName({
                        name: conversation.contact?.name,
                        phone: conversation.contact?.phone,
                        handle: channelHandle,
                        channel: conversation.channel,
                        channelId: conversation.contact ? conversation.channel : null,
                        anonymousLabel: t('anonymous'),
                })
                const attention = conversation.handedOff && conversation.status !== 'RESOLVED'
                const displayStatus: ConvStatus = attention ? 'HANDED_OFF' : conversation.status

                return {
                        conversation,
                        last,
                        lastCustomerMessage: customerMessage ? {
                                text: customerAuthoredText(customerMessage.content),
                                type: customerMessage.contentType,
                        } : null,
                        reactionEmoji,
                        sourceTag,
                        channelHandle,
                        channelAvatarSrc,
                        who,
                        when: conversation.lastMessageAt ?? conversation.createdAt,
                        attention,
                        displayStatus,
                        statusLabel: statusLabels[displayStatus],
                }
        })

        const fmt = (value: number) => value.toLocaleString(isFa ? 'fa-IR' : 'en-US')
        // Every link on this page keeps the active filters.
        const hrefWith = (patch: Record<string, string | undefined>) => {
                const sp = new URLSearchParams()
                const values: Record<string, string | undefined> = {
                        channel: channelFilter,
                        status: statusFilter,
                        agent: agentFilter,
                        sales: salesFilter,
                        q: query,
                        page: page > 1 ? String(page) : undefined,
                        ...patch,
                }
                for (const [key, value] of Object.entries(values)) if (value) sp.set(key, value)
                const qs = sp.toString()
                return qs ? `/conversations?${qs}` : '/conversations'
        }
        const totalPages = Math.max(1, Math.ceil(matchedCount / PAGE_SIZE))
        const filtered = Boolean(channelFilter || statusFilter || agentFilter || salesFilter || query)

        const emptyInbox = filtered ? (
                <LiveEmptyState
                        icon={MessagesSquare}
                        title={isFa ? 'گفتگویی با این فیلتر پیدا نشد' : 'No conversations match these filters'}
                        description={isFa ? 'فیلترها را کمتر کنید یا عبارت دیگری جستجو کنید.' : 'Loosen the filters or try another search.'}
                />
        ) : (
                <LiveEmptyState
                        icon={MessagesSquare}
                        preview="chat"
                        title={t('empty')}
                        description={isFa ? 'اولین اتصال را اضافه کنید؛ پیام مشتری‌ها از همه‌جا همین‌جا کنار هم می‌آید.' : 'Connect your first app — customer messages will land here side by side.'}
                        action={{ href: '/integrations', label: t('emptyCta') }}
                />
        )

        return (
                <div className="mx-auto flex min-w-0 max-w-none flex-col gap-3">
                        <PageHeader
                                collapse
                                icon={MessagesSquare}
                                title={t('title')}
                                subtitle={t('subtitle')}
                                actions={
                                        <>
                                                <CampaignLaunchButton
                                                        audience={{ selectedContactIds: audienceContacts.flatMap((row) => row.contactId ? [row.contactId] : []) }}
                                                        locale={locale}
                                                        disabled={audienceContacts.length === 0}
                                                        compactOnMobile
                                                />

                                                <BulkDeleteMenu
                                                        endpoint="/api/conversations/bulk"
                                                        undoKind="conversation"
                                                        entityLabel={isFa ? 'گفتگو' : 'conversations'}
                                                        compactOnMobile
                                                        options={[
                                                                { scope: 'resolved', label: isFa ? 'حذف گفتگوهای حل‌شده' : 'Delete resolved conversations', hint: isFa ? 'گفتگوهایی که بسته شده‌اند' : 'Conversations marked resolved' },
                                                                { scope: 'idle_30d', label: isFa ? 'حذف گفتگوهای بیش از یک ماه پیش' : 'Delete conversations older than a month', hint: isFa ? 'آخرین پیامشان بیش از ۳۰ روز پیش بوده' : 'Last message more than 30 days ago' },
                                                                { scope: 'idle_90d', label: isFa ? 'حذف گفتگوهای بیش از سه ماه پیش' : 'Delete conversations older than 3 months', hint: isFa ? 'آخرین پیامشان بیش از ۹۰ روز پیش بوده' : 'Last message more than 90 days ago' },
                                                                { scope: 'empty', label: isFa ? 'حذف گفتگوهای خالی' : 'Delete empty conversations', hint: isFa ? 'باز شده‌اند ولی هیچ پیامی ندارند' : 'Opened but never got a message' },
                                                                { scope: 'all', label: t('deleteAll'), hint: isFa ? 'همهٔ گفتگوها در همهٔ کانال‌ها' : 'Every conversation on every channel' },
                                                        ]}
                                                        extraWarning={isFa
                                                                ? 'تاریخچهٔ پیام‌ها هم حذف می‌شود؛ اطلاعات مشتریان حفظ می‌شود'
                                                                : 'Their message history goes too; customer info is preserved'}
                                                />
                                        </>
                                }
                        />
                        <PaymentReviewStrip workspaceId={user.workspaceId} locale={locale} />

                        <LiveArrivalProvider key={liveScope} ids={pageItems.map((item) => item.id)}>
                        <LiveRefreshProbe
                                resource="conversations"
                                initialVersion={liveVersion}
                                enabled={page === 1}
                                deferLabel={isFa ? 'گفتگوی تازه' : 'New conversations'}
                        />
                        <ConversationSelectionProvider
                                ids={inboxItems.map((item) => item.conversation.id)}
                                statuses={Object.fromEntries(inboxItems.map((item) => [item.conversation.id, item.conversation.status]))}
                                isFa={isFa}
                        >

                        <div className="spatial-surface min-w-0 rounded-card md:overflow-hidden">
                                        <Suspense fallback={<CrmFiltersSkeleton />}>
                                        <div className="sticky-under-header z-20 rounded-t-card border-b border-[var(--border-subtle)] bg-white p-2.5 md:static md:z-auto md:rounded-none md:p-3">
                                        <ConversationFilters
                                                isFa={isFa}
                                                activeStatus={statusFilter}
                                                activeChannel={channelFilter}
                                                activeAgent={agentFilter}
                                                activeSales={salesFilter}
                                                query={query}
                                                resultCount={matchedCount}
                                                basePath="/conversations"
                                                statusOptions={[
                                                        { key: 'ALL', label: isFa ? 'همه' : 'All', count: totalCount },
                                                        {
                                                                key: 'HANDED_OFF',
                                                                label: isFa ? 'سپرده به شما' : 'Handed off',
                                                                count: handedOffCount,
                                                        },
                                                        { key: 'OPEN', label: isFa ? 'باز' : 'Open', count: openCount },
                                                        {
                                                                key: 'RESOLVED',
                                                                label: isFa ? 'بسته‌شده' : 'Resolved',
                                                                count: resolvedCount,
                                                        },
                                                ]}
                                                channelOptions={[
                                                        { key: 'ALL', label: isFa ? 'همه' : 'All', count: 0 },
                                                        ...availableChannels.map((c) => ({
                                                                key: c.channel,
                                                                label: channelLabels?.[c.channel] ?? c.channel,
                                                                count: c.count,
                                                        })),
                                                ]}
                                                agentOptions={agents.map((agent) => ({
                                                        key: agent.id,
                                                        label: agent.name,
                                                        count: agent._count.conversations,
                                                }))}
                                                salesOptions={[
                                                        { key: 'ALL', label: isFa ? 'همه دسته‌های فروش' : 'All sales categories', count: totalCount },
                                                        { key: 'PAID', label: isFa ? 'خرید موفق (منتظر رسیدگی)' : 'Paid, waiting for delivery', count: paidWaitingIds.length },
                                                        { key: 'HIGH_INTENT', label: isFa ? 'فرصت‌های گرم (۵۰٪+)' : 'Warm opportunities (50%+)', count: highIntentCount },
                                                        { key: 'DISSATISFIED', label: isFa ? 'مشتری ناراضی' : 'Dissatisfied customer', count: dissatisfiedCount },
                                                        { key: 'BUYER', label: isFa ? 'خریدار احتمالی' : 'Potential buyer', count: salesCounts.get('BUYER') ?? 0 },
                                                        { key: 'INFORMATION_SEEKER', label: isFa ? 'در حال پرس‌وجو' : 'Information seeker', count: salesCounts.get('INFORMATION_SEEKER') ?? 0 },
                                                        { key: 'EXISTING_CUSTOMER', label: isFa ? 'مشتری فعلی' : 'Existing customer', count: salesCounts.get('EXISTING_CUSTOMER') ?? 0 },
                                                        { key: 'SUPPORT_SEEKER', label: isFa ? 'درخواست پشتیبانی' : 'Support request', count: salesCounts.get('SUPPORT_SEEKER') ?? 0 },
                                                ]}
                                        />
                                        </div>
                                        </Suspense>

                                        {pageItems.length > 0 && (
                                                <div className="flex min-h-11 flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-3 py-1.5 md:min-h-0 md:gap-3">
                                                        <p className="text-[12px] text-[var(--text-muted)]">{isFa ? `${fmt(matchedCount)} گفتگو` : `${matchedCount} conversations`}</p>
                                                        <div className="flex flex-wrap items-center gap-2">
                                                                <LiveArrivalStatus resource="conversations" locale={locale} />
                                                                <SalesInsightBackfill key={missingSalesInsightCount} missingCount={missingSalesInsightCount} locale={locale} />
                                                        </div>
                                                </div>
                                        )}

                                        <MobileConversationList
                                                empty={emptyInbox}
                                                rows={inboxItems.map(({ conversation: c, lastCustomerMessage, sourceTag, channelHandle, channelAvatarSrc, who, when, attention, displayStatus, statusLabel }) => ({
                                                        id: c.id,
                                                        content: (
                                                                <ConversationSelectRow id={c.id} className="ui-select-card">
                                                                <ConversationSelectCheckbox id={c.id} label={isFa ? `انتخاب ${who}` : `Select ${who}`} className="absolute start-2 top-2 z-10 shadow-[0_0_0_2px_#fff]" />
                                                                <MobileConversationCard
                                                                        key={`mobile-${c.id}`}
                                                                        conversationId={c.id}
                                                                        who={who}
                                                                        avatarSrc={channelAvatarSrc}
                                                                        channelHandle={channelHandle}
                                                                        sourceTag={sourceTag}
                                                                        handoff={c.handoffAlerts[0]}
                                                                        lastCustomerMessage={lastCustomerMessage}
                                                                        buyerProbability={c.salesInsight && c.salesInsight.leadType !== 'UNCLEAR' ? c.salesInsight : null}
                                                                        relativeTimeLabel={smartTime(when, locale)}
                                                                        channel={c.channel}
                                                                        status={displayStatus}
                                                                        statusLabel={statusLabel}
                                                                        attention={attention}
                                                                        satisfaction={c.salesInsight?.satisfaction ?? null}
                                                                        locale={locale}
                                                                        paidWaiting={paidWaiting.has(c.id)}
                                                                />
                                                                </ConversationSelectRow>
                                                        ),
                                                }))}
                                        />

                                        {pageItems.length > 0 ? (
                                                        <div className="hidden divide-y divide-[var(--border-subtle)] md:block md:[@media(hover:none)_and_(pointer:coarse)]:hidden">
                                                                {inboxItems.map(({ conversation: c, last, reactionEmoji, sourceTag, channelHandle, channelAvatarSrc, who, when, attention, displayStatus, statusLabel }) => {
                                                                        const preview = last ? `${conversationPreviewText(last.content)}${last.role === 'ASSISTANT' ? ' ↩' : ''}` : c.agent.name
                                                                        return (
                                                                        <LiveArrivalItem key={`desktop-${c.id}`} itemId={c.id} className="group/inbox-row flex items-center transition-colors hover:bg-[var(--bg-hover)] focus-within:bg-[var(--bg-hover)] motion-reduce:transition-none">
                                                                                <ConversationSelectRow id={c.id} className="flex min-w-0 flex-1 items-center">
                                                                                <ConversationSelectCheckbox id={c.id} label={isFa ? `انتخاب ${who}` : `Select ${who}`} className="ms-4 sm:ms-5" />
                                                                                <ConversationLink
                                                                                        href={`/conversations/${c.id}`}
                                                                                        morph
                                                                                        dir={isFa ? 'rtl' : 'ltr'}
                                                                                        className="grid min-w-0 flex-1 grid-cols-[auto_auto_minmax(0,1fr)] items-center gap-3 px-3 py-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--focus-ring)] sm:px-5"
                                                                                >
                                                                                        <ConversationStatusDot attention={attention} open={displayStatus === 'OPEN'} label={statusLabel} />
                                                                                        <ContactAvatar src={channelAvatarSrc} alt={who} />
                                                                                        <div className="min-w-0">
                                                                                                <div className="flex min-w-0 items-center gap-1.5">
                                                                                                        <span dir="auto" className={cn('min-w-0 truncate text-sm text-[var(--text-primary)]', displayStatus === 'RESOLVED' ? 'font-medium' : 'font-bold')} title={who}>{who}</span>
                                                                                                        {channelHandle && who !== channelHandle && <span dir="ltr" className="max-w-32 shrink truncate rounded-full bg-[var(--bg-base)] px-1.5 py-0.5 text-[12px] text-[var(--text-secondary)]" title={`@${channelHandle}`}>{`@${channelHandle}`}</span>}
                                                                                                        {/* The app, and for Instagram the entry the customer used: "Instagram Direct", "Instagram Comment"… */}
                                                                                                        <ChannelBadge type={c.channel} label={sourceTag} />
                                                                                                        {/* How they feel and how likely they buy, as tags beside the app; a paid order outranks the guess. */}
                                                                                                        <SatisfactionText satisfaction={c.salesInsight?.satisfaction} locale={locale} variant="tag" />
                                                                                                        {paidWaiting.has(c.id)
                                                                                                                ? <PaidOrderTag locale={locale} />
                                                                                                                : c.salesInsight && c.salesInsight.leadType !== 'UNCLEAR' && <SalesInsightText insight={c.salesInsight} locale={locale} variant="tag" className="hidden lg:inline-flex" />}
                                                                                                        <InboxRowPending />
                                                                                                        <span
                                                                                                                className={cn('ms-auto shrink-0 whitespace-nowrap ps-1 text-[12px] tabular-nums text-[var(--text-muted)]', attention && 'font-medium text-[var(--text-primary)]')}
                                                                                                                title={`${formatDateTime(when, locale)} · ${fmt(c.messageCount)} ${isFa ? 'پیام' : 'messages'}`}
                                                                                                        >
                                                                                                                {smartTime(when, locale)}
                                                                                                        </span>
                                                                                                </div>
                                                                                                <div className="mt-0.5 flex min-w-0 items-center gap-1.5">
                                                                                                        {reactionEmoji && (
                                                                                                                <span dir="ltr" className="emoji-glyph shrink-0 text-[13px] leading-none" aria-label={isFa ? 'واکنش مشتری' : 'Customer reaction'}>{reactionEmoji}</span>
                                                                                                        )}
                                                                                                        <p dir={isFa ? 'rtl' : 'ltr'} className={cn('min-w-0 flex-1 truncate text-start text-[13px] leading-5', attention ? 'font-medium text-[var(--text-primary)]' : 'text-[var(--text-secondary)]')} title={preview}>{preview}</p>
                                                                                                </div>
                                                                                        </div>
                                                                                </ConversationLink>
                                                                                <InboxConversationActions conversationId={c.id} status={displayStatus} who={who} />
                                                                                </ConversationSelectRow>
                                                                        </LiveArrivalItem>
                                                                        )
                                                                })}
                                                        </div>
                                        ) : (
                                                <div className="hidden md:grid md:place-items-center md:p-6 md:[@media(hover:none)_and_(pointer:coarse)]:hidden">
                                                        {emptyInbox}
                                                </div>
                                        )}
                        </div>
                        </ConversationSelectionProvider>
                        {pageItems.length > 0 && (
                                <Pagination
                                        page={page}
                                        totalPages={totalPages}
                                        hasNext={hasNext}
                                        makeHref={(p) => hrefWith({ page: p > 1 ? String(p) : undefined })}
                                />
                        )}
                        </LiveArrivalProvider>
                </div>
        )
}
