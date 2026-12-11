import { Prisma, type ChannelType, type ContentType, type ConvStatus } from '@prisma/client'
import { Suspense } from 'react'
import { getTranslations } from 'next-intl/server'
import { MessagesSquare, Pin } from '@/components/ui/icons'
import { prisma } from '@/lib/prisma'
import { ConversationFilters } from '@/components/dashboard/conversation-filters'
import { CrmFiltersSkeleton } from '@/components/dashboard/dashboard-skeletons'
import { smartTime, formatDateTime } from '@/lib/format'
import { conversationPreviewText } from '@/lib/conversations/preview'
import { contactDisplayName, channelHandleFor, channelAvatarFor, visitorIdentity } from '@/lib/crm/display'
import { Pagination } from '@/components/ui/pagination'
import { inboundSourceTag, readInboundSource } from '@/lib/conversations/source'
import { isStandaloneInstagramReaction, presentConversationMessages } from '@/lib/conversations/reactions'
import { conversationLiveVersion, LATEST_INSIGHT_ORDER } from '@/lib/crm/live-version'
import { contactAvatarSrc } from '@/lib/crm/avatar'
import { conversationsAwaitingHandling } from '@/lib/payments/card/fulfilment'
import { SalesInsightBackfill } from '@/components/crm/sales-insight-backfill'
import { SALES_INTELLIGENCE_VERSION } from '@/lib/ai/sales-intelligence'
import { customerAuthoredText } from '@/lib/ai/handoff'
import { DISSATISFIED_BELOW } from '@/lib/ai/turn-signal'
import { BulkDeleteMenu } from '@/components/ui/bulk-delete-menu'
import { LiveArrivalItem, LiveArrivalProvider, LiveArrivalStatus, LiveRefreshProbe } from '@/components/crm/live-arrivals'
import { ConversationRowBody } from '@/components/crm/conversation-row-body'
import { MobileConversationCard } from '@/components/crm/mobile-conversation-card'
import { MobileConversationList } from '@/components/crm/mobile-conversation-list'
import { ConversationLink } from '@/components/crm/conversation-link'
import { InboxConversationActions } from '@/components/crm/inbox-conversation-actions'
import { searchVariants } from '@/lib/search/persian'
import { LiveEmptyState } from '@/components/ui/live-empty-state'
import { InboxListEmpty } from '@/components/crm/inbox-first-run'
import { ConversationSelectCheckbox, ConversationSelectRow, ConversationSelectionProvider } from '@/components/crm/conversation-selection'
import { InboxRowPending } from '@/components/crm/inbox-row-pending'
import { readCustomerSeenAt } from '@/lib/conversations/seen'
import { pinnedConversationIds } from '@/lib/conversations/pins'
import { conversationsAwaitingOwner } from '@/lib/conversations/awaiting-owner'
import { cn } from '@/lib/utils'
import { StaggerOnce } from '@/components/ui/stagger-once'

/*
 * The conversation inbox (artifact «پنل طلایی» · note 2), one server component
 * for every place it shows:
 *
 *   mode 'page'  /conversations: the phone list, the tablet list, and on
 *                desktop the first pane of the three-pane surface;
 *   mode 'pane'  /conversations/[id] on desktop: the same first pane beside
 *                the open conversation, the current row marked.
 *
 * Filters live in the URL and every row link keeps them, so moving between
 * conversations never loses the filtered inbox. Pinned conversations
 * («سنجاق‌شده») sit above the rest on the first page.
 */

export type InboxSearchParams = {
	page?: string
	channel?: string
	status?: string
	agent?: string
	sales?: string
	q?: string
}

const PAGE_SIZE = 20
const PREVIEW_MESSAGE_LIMIT = 12
const VALID_STATUSES = new Set<ConvStatus>(['OPEN', 'RESOLVED', 'HANDED_OFF'])
const VALID_CHANNELS = new Set<ChannelType>(['TELEGRAM', 'WHATSAPP', 'INSTAGRAM', 'RUBIKA', 'BALE', 'WEB_WIDGET', 'API', 'CHAT_LINK'])
type SalesFilter = 'PAID' | 'HIGH_INTENT' | 'DISSATISFIED' | 'BUYER' | 'INFORMATION_SEEKER' | 'EXISTING_CUSTOMER' | 'SUPPORT_SEEKER'
const VALID_SALES_FILTERS = new Set<SalesFilter>(['PAID', 'HIGH_INTENT', 'DISSATISFIED', 'BUYER', 'INFORMATION_SEEKER', 'EXISTING_CUSTOMER', 'SUPPORT_SEEKER'])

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

/** The query string that keeps the inbox's filters (no page). */
export function inboxQuery(searchParams: InboxSearchParams) {
	const sp = new URLSearchParams()
	for (const key of ['channel', 'status', 'agent', 'sales', 'q', 'page'] as const) {
		const value = searchParams[key]
		if (value) sp.set(key, value)
	}
	const qs = sp.toString()
	return qs ? `?${qs}` : ''
}

export async function ConversationInbox({
	workspaceId,
	searchParams,
	locale,
	mode,
	currentId,
	bulkMenu,
}: {
	workspaceId: string
	searchParams: InboxSearchParams
	locale: 'fa' | 'en'
	mode: 'page' | 'pane'
	currentId?: string
	/** The «delete in bulk» menu, a quiet trash icon in the pane head. */
	bulkMenu?: React.ReactNode
}) {
	const t = await getTranslations('conversations')
	const isFa = locale === 'fa'
	const page = Math.max(1, Number(searchParams.page) || 1)

	const channelFilter = VALID_CHANNELS.has(searchParams.channel as ChannelType) ? (searchParams.channel as ChannelType) : undefined
	const statusFilter = VALID_STATUSES.has(searchParams.status as ConvStatus) ? (searchParams.status as ConvStatus) : undefined
	const agentFilter = searchParams.agent?.trim().slice(0, 64) || undefined
	const salesFilter = VALID_SALES_FILTERS.has(searchParams.sales as SalesFilter) ? (searchParams.sales as SalesFilter) : undefined
	const query = searchParams.q?.trim().slice(0, 120) || undefined

	const [paidWaitingIds, pinnedIds, awaitingIds] = await Promise.all([
		conversationsAwaitingHandling(workspaceId),
		pinnedConversationIds(workspaceId),
		conversationsAwaitingOwner(workspaceId),
	])
	const paidWaiting = new Set(paidWaitingIds)
	const pinnedSet = new Set(pinnedIds)
	const awaitingOwner = new Set(awaitingIds)
	// S-HOFF-02: «منتظر شما» is a handed-off chat where the customer spoke last.
	// Once the owner answers it waits for the customer, so it is listed as «باز».
	const answeredByOwner: Prisma.ConversationWhereInput = { status: 'HANDED_OFF', id: { notIn: awaitingIds } }
	const statusWhere: Prisma.ConversationWhereInput | undefined = statusFilter === 'HANDED_OFF'
		? { id: { in: awaitingIds } }
		: statusFilter === 'OPEN'
			? { OR: [{ status: 'OPEN' }, answeredByOwner] }
			: statusFilter ? { status: statusFilter } : undefined

	const where: Prisma.ConversationWhereInput = { workspaceId }
	if (channelFilter) where.channel = channelFilter
	if (statusWhere) where.AND = [statusWhere]
	if (agentFilter) where.agentId = agentFilter
	if (salesFilter === 'PAID') where.id = { in: paidWaitingIds }
	else if (salesFilter === 'HIGH_INTENT') where.salesInsight = { is: { buyerProbability: { gte: 50 }, leadType: 'BUYER' } }
	else if (salesFilter === 'DISSATISFIED') where.salesInsight = { is: { satisfaction: { lt: DISSATISFIED_BELOW } } }
	else if (salesFilter) where.salesInsight = { is: { leadType: salesFilter } }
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
	// The first page leads with the pinned conversations that match; the rest never repeat them.
	const showPinned = page === 1 && pinnedIds.length > 0
	const mainWhere: Prisma.ConversationWhereInput = pinnedIds.length ? { AND: [where, { id: { notIn: pinnedIds } }] } : where

	const rowSelect = {
		id: true,
		channel: true,
		externalId: true,
		status: true,
		handedOff: true,
		messageCount: true,
		lastMessageAt: true,
		createdAt: true,
		metadata: true,
		agent: { select: { name: true } },
		contact: {
			select: {
				id: true, name: true, phone: true, telegramUsername: true, baleUsername: true, rubikaUsername: true, whatsappName: true,
				instagramUsername: true, instagramAvatarUrl: true, instagramFollowers: true, telegramAvatarUrl: true, baleAvatarUrl: true, rubikaAvatarUrl: true, whatsappAvatarUrl: true,
			},
		},
		messages: {
			// Timeline rows (handoff, notes) are not messages to preview.
			where: { role: { in: ['USER', 'ASSISTANT'] } },
			orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
			// Keep enough history to fold a short run of legacy standalone reactions into the message they belong to.
			take: PREVIEW_MESSAGE_LIMIT,
			select: { id: true, content: true, contentType: true, role: true, metadata: true, createdAt: true },
		},
		handoffAlerts: { orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: 1, select: { reason: true } },
		salesInsight: { select: { leadType: true, buyerProbability: true, satisfaction: true } },
	} satisfies Prisma.ConversationSelect

	const [
		conversations,
		pinnedRows,
		totalCount,
		matchedCount,
		openCount,
		resolvedCount,
		handedOffCount,
		channelGroups,
		agents,
		latestConversation,
		latestContactVersion,
		latestInsightVersion,
		salesGroups,
		highIntentCount,
		dissatisfiedCount,
		missingSalesInsightCount,
	] = await Promise.all([
		prisma.conversation.findMany({
			where: mainWhere,
			orderBy: [{ lastMessageAt: { sort: 'desc', nulls: 'last' } }, { createdAt: 'desc' }, { id: 'desc' }],
			skip: (page - 1) * PAGE_SIZE,
			take: PAGE_SIZE + 1,
			select: rowSelect,
		}),
		showPinned ? prisma.conversation.findMany({ where: { AND: [where, { id: { in: pinnedIds } }] }, select: rowSelect }) : Promise.resolve([]),
		prisma.conversation.count({ where: { workspaceId } }),
		prisma.conversation.count({ where: mainWhere }),
		prisma.conversation.count({ where: { workspaceId, OR: [{ status: 'OPEN' }, answeredByOwner] } }),
		prisma.conversation.count({ where: { workspaceId, status: 'RESOLVED' } }),
		Promise.resolve(awaitingIds.length),
		prisma.conversation.groupBy({ by: ['channel'], where: { workspaceId }, _count: { _all: true } }),
		prisma.agent.findMany({
			where: { workspaceId, conversations: { some: { deletedAt: null } } },
			orderBy: { name: 'asc' },
			select: { id: true, name: true, _count: { select: { conversations: { where: { deletedAt: null } } } } },
		}),
		prisma.conversation.findFirst({ where: { workspaceId }, orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }], select: { id: true, updatedAt: true } }),
		prisma.contact.findFirst({ where: { workspaceId }, orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }], select: { id: true, updatedAt: true } }),
		prisma.conversationSalesInsight.findFirst({ where: { workspaceId }, orderBy: LATEST_INSIGHT_ORDER, select: { id: true, updatedAt: true } }),
		prisma.conversationSalesInsight.groupBy({ by: ['leadType'], where: { workspaceId }, _count: { _all: true } }),
		prisma.conversationSalesInsight.count({ where: { workspaceId, leadType: 'BUYER', buyerProbability: { gte: 50 } } }),
		// Zero until the satisfaction migration is applied.
		prisma.conversationSalesInsight.count({ where: { workspaceId, satisfaction: { lt: DISSATISFIED_BELOW } } }).catch(() => 0),
		mode === 'page'
			? prisma.conversation.count({
				where: {
					workspaceId,
					messages: { some: { role: 'USER' } },
					OR: [{ salesInsight: { is: null } }, { salesInsight: { is: { modelVersion: { not: SALES_INTELLIGENCE_VERSION } } } }],
				},
			})
			: Promise.resolve(0),
	])

	const hasNext = conversations.length > PAGE_SIZE
	const mainItems = hasNext ? conversations.slice(0, PAGE_SIZE) : conversations
	const pinnedOrdered = pinnedIds.flatMap((id) => pinnedRows.filter((row) => row.id === id))
	const pageItems = [...pinnedOrdered, ...mainItems]

	// Agent replies and legacy reactions can push the latest customer message out of the preview.
	const olderInboundIds = pageItems
		.filter(({ messages }) => messages.length === PREVIEW_MESSAGE_LIMIT &&
			!messages.some((message) => message.role === 'USER' && !isStandaloneInstagramReaction(message)))
		.map(({ id }) => id)
	const olderInbound = olderInboundIds.length === 0 ? [] : await prisma.$queryRaw<Array<{ conversationId: string; content: string; contentType: ContentType }>>`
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
		WHERE c."workspaceId" = ${workspaceId} AND c."deletedAt" IS NULL AND NOT c."isPlayground"
		  AND c.id IN (${Prisma.join(olderInboundIds)})
	`
	const olderInboundById = new Map(olderInbound.map((message) => [message.conversationId, message]))

	const liveVersion = conversationLiveVersion({ count: totalCount, latestConversation, latestContact: latestContactVersion, latestInsight: latestInsightVersion })
	const liveScope = [page, channelFilter ?? '', statusFilter ?? '', agentFilter ?? '', salesFilter ?? '', query ?? '', pinnedIds.join(',')].join(':')

	const channelLabels = isFa ? CHANNEL_LABELS_FA : null
	const availableChannels = channelGroups.map((g) => ({ channel: g.channel, count: g._count._all })).sort((a, b) => b.count - a.count)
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
		const sourceTag = lastInbound ? inboundSourceTag(readInboundSource(lastInbound.metadata), conversation.externalId) : null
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
		const channelAvatarSrc = contactAvatarSrc({ contactId: conversation.contact?.id, channel: conversation.channel, rawUrl: channelAvatar })
		// D-8: a site or chat-link visitor with no name gets a stable label and letter avatar.
		const visitorSeed = conversation.contact?.id ?? conversation.externalId ?? conversation.id
		const visitor = visitorIdentity({ channel: conversation.channel, name: conversation.contact?.name, phone: conversation.contact?.phone, seed: visitorSeed, locale })
		const who = contactDisplayName({
			name: conversation.contact?.name,
			phone: conversation.contact?.phone,
			handle: channelHandle,
			channel: conversation.channel,
			channelId: conversation.contact ? conversation.channel : null,
			anonymousLabel: t('anonymous'),
			visitorSeed,
			locale,
		})
		const attention = awaitingOwner.has(conversation.id)
		// A handed-off chat the owner already answered reads as «باز»; its actions still follow the real status.
		const displayStatus: ConvStatus = attention ? 'HANDED_OFF' : conversation.status === 'HANDED_OFF' ? 'OPEN' : conversation.status
		// Our last message: two ticks, blue once the customer has seen it (lib/conversations/seen.ts).
		const seenAt = readCustomerSeenAt(conversation.metadata)
		const ticks: 'sent' | 'seen' | null = last?.role === 'ASSISTANT'
			? (seenAt && new Date(seenAt).getTime() >= new Date(last.createdAt).getTime() ? 'seen' : 'sent')
			: null
		return {
			conversation,
			last,
			lastCustomerMessage: customerMessage ? { text: customerAuthoredText(customerMessage.content), type: customerMessage.contentType } : null,
			reactionEmoji,
			sourceTag,
			channelHandle,
			channelAvatarSrc,
			letter: visitor && !channelAvatarSrc ? { initial: visitor.initial, tone: visitor.tone } : null,
			followers: conversation.channel === 'INSTAGRAM' ? conversation.contact?.instagramFollowers ?? null : null,
			who,
			when: conversation.lastMessageAt ?? conversation.createdAt,
			attention,
			displayStatus,
			statusLabel: statusLabels[displayStatus],
			pinned: pinnedSet.has(conversation.id),
			ticks,
		}
	})

	const fmt = (value: number) => value.toLocaleString(isFa ? 'fa-IR' : 'en-US')
	const filterQs = inboxQuery({ ...searchParams, page: page > 1 ? String(page) : undefined })
	const hrefWith = (patch: Record<string, string | undefined>) => {
		const sp = new URLSearchParams()
		const values: Record<string, string | undefined> = {
			channel: channelFilter, status: statusFilter, agent: agentFilter, sales: salesFilter, q: query,
			page: page > 1 ? String(page) : undefined,
			...patch,
		}
		for (const [key, value] of Object.entries(values)) if (value) sp.set(key, value)
		const qs = sp.toString()
		return qs ? `/conversations?${qs}` : '/conversations'
	}
	const totalPages = Math.max(1, Math.ceil(matchedCount / PAGE_SIZE))
	const filtered = Boolean(channelFilter || statusFilter || agentFilter || salesFilter || query)
	const pinnedCount = inboxItems.filter((item) => item.pinned).length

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

	const groupLabel = (kind: 'pinned' | 'all') => (
		<div className="cv-glab">
			{kind === 'pinned' && <Pin className="h-[13px] w-[13px]" aria-hidden="true" />}
			{kind === 'pinned' ? (isFa ? 'سنجاق‌شده' : 'Pinned') : (isFa ? 'همهٔ گفتگوها' : 'All conversations')}
		</div>
	)

	const mobileRows = inboxItems.flatMap((item, index) => {
		const c = item.conversation
		const rows: Array<{ id: string; content: React.ReactNode }> = []
		if (pinnedCount > 0 && index === 0) rows.push({ id: '__pinned', content: groupLabel('pinned') })
		if (pinnedCount > 0 && index === pinnedCount) rows.push({ id: '__all', content: groupLabel('all') })
		rows.push({
			id: c.id,
			content: (
				<ConversationSelectRow id={c.id} className="ui-select-card">
					<ConversationSelectCheckbox id={c.id} label={isFa ? `انتخاب ${item.who}` : `Select ${item.who}`} className="absolute start-2 top-2 z-10 shadow-[0_0_0_2px_var(--bg-elevated)]" />
					<MobileConversationCard
						key={`mobile-${c.id}`}
						conversationId={c.id}
						who={item.who}
						avatarSrc={item.channelAvatarSrc}
						letter={item.letter}
						channelHandle={item.channelHandle}
						followers={item.followers}
						sourceTag={item.sourceTag}
						handoff={c.handoffAlerts[0]}
						lastCustomerMessage={item.lastCustomerMessage}
						preview={rowPreview(item.last, c.agent.name, isFa)}
						buyerProbability={c.salesInsight && c.salesInsight.leadType !== 'UNCLEAR' ? c.salesInsight : null}
						relativeTimeLabel={smartTime(item.when, locale)}
						channel={c.channel}
						status={c.status}
						displayStatus={item.displayStatus}
						statusLabel={item.statusLabel}
						attention={item.attention}
						satisfaction={c.salesInsight?.satisfaction ?? null}
						locale={locale}
						paidWaiting={paidWaiting.has(c.id)}
						pinned={item.pinned}
						ticks={item.ticks}
					/>
				</ConversationSelectRow>
			),
		})
		return rows
	})

	const desktopRows = inboxItems.map((item, index) => {
		const c = item.conversation
		const current = c.id === currentId
		return (
			<div key={`desktop-${c.id}`}>
				{pinnedCount > 0 && index === 0 && groupLabel('pinned')}
				{pinnedCount > 0 && index === pinnedCount && groupLabel('all')}
				<LiveArrivalItem itemId={c.id} className={cn('cv-row group/inbox-row flex items-center transition-colors motion-reduce:transition-none', current && 'cv-row-on')}>
					{/* No selection here: a row opens its conversation; bulk delete is the head's trash. */}
					<div className="flex min-w-0 flex-1 items-center">
						{/* CV-F1 / CV-x1: the same row as the phone. */}
						<ConversationLink
							href={`/conversations/${c.id}${filterQs}`}
							morph
							aria-current={current ? 'page' : undefined}
							dir={isFa ? 'rtl' : 'ltr'}
							className="cv-row-link flex min-w-0 flex-1 items-center px-3 py-2.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--focus-ring)]"
						>
							<ConversationRowBody
								conversationId={c.id}
								who={item.who}
								avatarSrc={item.channelAvatarSrc}
								letter={item.letter}
								channel={c.channel}
								handle={mode === 'page' ? item.channelHandle : null}
								followers={item.followers}
								time={smartTime(item.when, locale)}
								timeTitle={`${formatDateTime(item.when, locale)} · ${fmt(c.messageCount)} ${isFa ? 'پیام' : 'messages'}`}
								preview={rowPreview(item.last, c.agent.name, isFa)}
								reaction={item.reactionEmoji}
								attention={item.attention}
								open={item.displayStatus === 'OPEN'}
								statusLabel={item.statusLabel}
								paid={paidWaiting.has(c.id)}
								locale={locale}
								ticks={item.ticks}
								trailing={<InboxRowPending />}
							/>
						</ConversationLink>
						<InboxConversationActions conversationId={c.id} status={c.status} who={item.who} pinned={item.pinned} />
					</div>
				</LiveArrivalItem>
			</div>
		)
	})

	return (
		<section className={cn('cv-inbox', mode === 'pane' && 'cv-inbox-pane')} aria-label={t('title')}>
			<LiveArrivalProvider
				key={liveScope}
				ids={pageItems.map((item) => item.id)}
				// The customer's latest message: a row they just wrote in glows once as it moves up.
				stamps={pageItems.map((item) => item.messages.find((message) => message.role === 'USER')?.id ?? '')}
			>
				<LiveRefreshProbe
					resource="conversations"
					initialVersion={liveVersion}
					enabled={page === 1}
					deferLabel={isFa ? 'گفتگوی تازه' : 'New conversations'}
					// Desktop: the list scrolls in its own box. Beside an open conversation the
					// inbox is a pane that phones hide; there changes refresh the thread at once.
					deferWithin={mode === 'pane' ? '.cv-inbox-pane .cv-inbox-list' : '.cv-inbox:not(.cv-inbox-pane) .cv-inbox-list'}
					pane={mode === 'pane'}
				/>
				<ConversationSelectionProvider
					ids={inboxItems.map((item) => item.conversation.id)}
					statuses={Object.fromEntries(inboxItems.map((item) => [item.conversation.id, item.conversation.status]))}
					isFa={isFa}
				>
					<Suspense fallback={<><div className="cv-inbox-head"><h1>{t('title')}</h1></div><CrmFiltersSkeleton selects={0} filterButton="phone" /></>}>
						<div className="cv-inbox-filters sticky-under-header z-20">
							<ConversationFilters
								isFa={isFa}
								activeStatus={statusFilter}
								activeChannel={channelFilter}
								activeAgent={agentFilter}
								activeSales={salesFilter}
								query={query}
								// Desktop pane head: the title and who waits for you sit on the inbox itself (no page header).
								paneHead={(
									<>
										<h1>{t('title')}</h1>
										{handedOffCount > 0 && (
											<a href={hrefWith({ status: 'HANDED_OFF', page: undefined })} className="cv-wait">
												<i aria-hidden="true" />
												{isFa ? `${fmt(handedOffCount)} منتظر شما` : `${fmt(handedOffCount)} waiting for you`}
											</a>
										)}
									</>
								)}
								paneActions={bulkMenu}
								basePath="/conversations"
								statusOptions={[
									{ key: 'ALL', label: isFa ? 'همه' : 'All', count: totalCount },
									{ key: 'HANDED_OFF', label: isFa ? 'سپرده به شما' : 'Handed off', count: handedOffCount },
									{ key: 'OPEN', label: isFa ? 'باز' : 'Open', count: openCount },
									{ key: 'RESOLVED', label: isFa ? 'حل‌شده' : 'Resolved', count: resolvedCount },
								]}
								channelOptions={[
									{ key: 'ALL', label: isFa ? 'همه' : 'All', count: 0 },
									...availableChannels.map((c) => ({ key: c.channel, label: channelLabels?.[c.channel] ?? c.channel, count: c.count })),
								]}
								agentOptions={agents.map((agent) => ({ key: agent.id, label: agent.name, count: agent._count.conversations }))}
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

					{mode === 'page' && pageItems.length > 0 && (
						<div className="cv-inbox-meta">
							<p className="text-[12px] text-[var(--text-muted)]">{isFa ? `${fmt(matchedCount + pinnedCount)} گفتگو` : `${matchedCount + pinnedCount} conversations`}</p>
							<div className="flex flex-wrap items-center gap-2">
								<LiveArrivalStatus resource="conversations" locale={locale} />
								<SalesInsightBackfill key={missingSalesInsightCount} missingCount={missingSalesInsightCount} locale={locale} />
							</div>
						</div>
					)}

					<div className="cv-inbox-list">
						{mode === 'page' && <MobileConversationList empty={emptyInbox} rows={mobileRows} />}
						{pageItems.length > 0 ? (
							<StaggerOnce id="inbox" className="cv-rows">{desktopRows}</StaggerOnce>
						) : (
							<div className="cv-rows-empty">
								{/* Tablets: the full empty card. Desktop: the 300px list column gets a quiet note (the pane beside it explains). */}
								<div className="cv-empty-wide">{emptyInbox}</div>
								<InboxListEmpty isFa={isFa} filtered={filtered} />
							</div>
						)}
					</div>
				</ConversationSelectionProvider>
				{pageItems.length > 0 && totalPages > 1 && (
					<div className="cv-inbox-pages">
						<Pagination page={page} totalPages={totalPages} hasNext={hasNext} makeHref={(p) => hrefWith({ page: p > 1 ? String(p) : undefined })} />
					</div>
				)}
			</LiveArrivalProvider>
		</section>
	)
}

/** A row's second line: the last message, with «شما:» when it was the business's reply (CV-B2). */
function rowPreview(last: { content: string; role: string } | null | undefined, fallback: string, isFa: boolean) {
	if (!last) return fallback
	return `${last.role === 'ASSISTANT' ? (isFa ? 'شما: ' : 'You: ') : ''}${conversationPreviewText(last.content)}`
}

/** The bulk delete menu of the inbox (pane head on desktop, page header below). */
export function InboxBulkMenu({ isFa, deleteAllLabel, pane = false }: { isFa: boolean; deleteAllLabel: string; /** The desktop pane head: a quiet trash icon. */ pane?: boolean }) {
	return (
		<BulkDeleteMenu
			endpoint="/api/conversations/bulk"
			undoKind="conversation"
			entityLabel={isFa ? 'گفتگو' : 'conversations'}
			compactOnMobile={!pane}
			iconOnly={pane}
			options={[
				{ scope: 'resolved', label: isFa ? 'حذف گفتگوهای حل‌شده' : 'Delete resolved conversations', hint: isFa ? 'گفتگوهایی که بسته شده‌اند' : 'Conversations marked resolved' },
				{ scope: 'idle_30d', label: isFa ? 'حذف گفتگوهای بیش از یک ماه پیش' : 'Delete conversations older than a month', hint: isFa ? 'آخرین پیامشان بیش از ۳۰ روز پیش بوده' : 'Last message more than 30 days ago' },
				{ scope: 'idle_90d', label: isFa ? 'حذف گفتگوهای بیش از سه ماه پیش' : 'Delete conversations older than 3 months', hint: isFa ? 'آخرین پیامشان بیش از ۹۰ روز پیش بوده' : 'Last message more than 90 days ago' },
				{ scope: 'empty', label: isFa ? 'حذف گفتگوهای خالی' : 'Delete empty conversations', hint: isFa ? 'باز شده‌اند ولی هیچ پیامی ندارند' : 'Opened but never got a message' },
				{ scope: 'all', label: deleteAllLabel, hint: isFa ? 'همهٔ گفتگوها در همهٔ کانال‌ها' : 'Every conversation on every channel' },
			]}
			extraWarning={isFa ? 'تاریخچهٔ پیام‌ها هم حذف می‌شود؛ اطلاعات مشتریان حفظ می‌شود' : 'Their message history goes too; customer info is preserved'}
		/>
	)
}
