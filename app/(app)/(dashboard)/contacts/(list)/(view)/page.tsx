import { getLocale } from 'next-intl/server'
import type { ChannelType, Prisma } from '@prisma/client'
import { Users, UserPlus, GitMerge, Tag } from '@/components/ui/icons'
import { requireUser } from '@/lib/session'
import { prisma } from '@/lib/prisma'
import { conversationsAwaitingOwner } from '@/lib/conversations/awaiting-owner'
import { ContactsSummary, type ContactsStats } from '@/components/crm/contacts-summary'
import { contactBuyerScore, EMPTY_OUTCOMES, outcomesFromDrafts } from '@/lib/crm/buyer-score'
import { conversationPreviewText } from '@/lib/conversations/preview'
import { ContactsView, type ContactRow } from '@/components/crm/contacts-view'
import { MetricsExplainer } from '@/components/dashboard/metrics-explainer'
import { Pagination } from '@/components/ui/pagination'
import { contactLiveVersion, LATEST_INSIGHT_ORDER } from '@/lib/crm/live-version'
import { contactPhoneLookupVariants } from '@/lib/phone'
import { contactAvatarSrc } from '@/lib/crm/avatar'
import { cleanContactName } from '@/lib/crm/display'
import { PlanLimitNotice, type PlanLimitInfo } from '@/components/billing/plan-limit-notice'
import { checkWorkspaceResourceCreateAllowed } from '@/lib/billing/entitlements'
import { getEffectivePlanDefs, planResourceLimit, recommendedUpgradePlan } from '@/lib/billing/plans'
import { searchVariants } from '@/lib/search/persian'
import { dashboardTitle } from '@/lib/dashboard/page-title'
import { AUDIENCE_WHERE, CUSTOMER_WHERE } from '@/lib/crm/customer'

export const generateMetadata = dashboardTitle('مشتریان', 'Customers')

const PAGE_SIZE = 20
const FILTER_STAGES = ['lead', 'qualified', 'customer', 'lost'] as const
const FILTER_CHANNELS: ChannelType[] = ['INSTAGRAM', 'WHATSAPP', 'TELEGRAM', 'BALE', 'RUBIKA']
type FilterStage = (typeof FILTER_STAGES)[number]

const CHANNEL_FILTER_WHERE: Partial<Record<ChannelType, Prisma.ContactWhereInput>> = {
  INSTAGRAM: { instagramId: { not: null } },
  WHATSAPP: { whatsappId: { not: null } },
  TELEGRAM: { telegramId: { not: null } },
  BALE: { baleId: { not: null } },
  RUBIKA: { rubikaId: { not: null } },
}

export default async function ContactsPage(
  props: {
    searchParams: Promise<{
      page?: string
      q?: string
      stage?: string
      channel?: string
      tag?: string
      contact?: string
      view?: string
    }>
  }
) {
  const searchParams = await props.searchParams;
  const user = await requireUser()
  const locale = (await getLocale()) === 'en' ? 'en' : 'fa'
  const page = Math.max(1, Number(searchParams.page) || 1)
  const query = searchParams.q?.trim().slice(0, 120) || ''
  const stage = FILTER_STAGES.includes(searchParams.stage as FilterStage)
    ? (searchParams.stage as FilterStage)
    : ''
  const channel = FILTER_CHANNELS.includes(searchParams.channel as ChannelType)
    ? (searchParams.channel as ChannelType)
    : ''
  const tag = searchParams.tag?.trim().slice(0, 40) || ''
  const detailContactId = searchParams.contact?.trim().slice(0, 128) || undefined
  // Customers by default; «مخاطبان» lists the audience — people who only
  // messaged or ran an Instagram scenario (lib/crm/customer.ts).
  const audienceView = searchParams.view === 'audience'
  const listScope = audienceView ? AUDIENCE_WHERE : CUSTOMER_WHERE
  const phoneVariants = contactPhoneLookupVariants(query)
  const where: Prisma.ContactWhereInput = {
    workspaceId: user.workspaceId,
    ...listScope,
    ...(stage ? { stage } : {}),
    ...(channel ? (CHANNEL_FILTER_WHERE[channel] ?? {}) : {}),
    ...(tag ? { tags: { has: tag } } : {}),
    ...(query
      ? {
          OR: searchVariants(query).flatMap((term): Prisma.ContactWhereInput[] => [
            { name: { contains: term, mode: 'insensitive' as const } },
            { phone: { contains: term } },
            ...(phoneVariants.length ? [{ phone: { in: phoneVariants } }] : []),
            { telegramUsername: { contains: term, mode: 'insensitive' as const } },
            { baleUsername: { contains: term, mode: 'insensitive' as const } },
            { rubikaUsername: { contains: term, mode: 'insensitive' as const } },
            { whatsappName: { contains: term, mode: 'insensitive' as const } },
            { instagramUsername: { contains: term, mode: 'insensitive' as const } },
            { tags: { has: term } },
          ]),
        }
      : {}),
  }

  const [contacts, totalCount, matchedCount, latestContact, customerCapacity, planDefs, otherListCount, latestInsight] = await Promise.all([
    prisma.contact.findMany({
      where,
      // Order by denormalized "last activity" first (bumped on every inbound/
      // AI/operator message); fall back to updatedAt so rows that predate the
      // lastActivityAt column still sort deterministically.
      orderBy: [{ lastActivityAt: 'desc' }, { updatedAt: 'desc' }],
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE + 1, // one extra row signals whether a next page exists
      select: {
        id: true,
        name: true,
        phone: true,
        stage: true,
        tags: true,
        updatedAt: true,
        lastActivityAt: true,
        telegramId: true,
        whatsappId: true,
        instagramId: true,
        rubikaId: true,
        baleId: true,
        telegramUsername: true,
        telegramAvatarUrl: true,
        baleUsername: true,
        baleAvatarUrl: true,
        rubikaUsername: true,
        rubikaAvatarUrl: true,
        whatsappName: true,
        whatsappAvatarUrl: true,
        instagramUsername: true,
        instagramAvatarUrl: true,
        marketingOptIn: true,
        _count: { select: { conversations: { where: { deletedAt: null } } } },
        // The latest conversation gives each row its last message and how
        // likely the customer is to buy.
        // The latest conversations give each row its last message, and the
        // buyer score reads across all of them (not only the latest one).
        conversations: {
          where: { deletedAt: null },
          orderBy: { lastMessageAt: 'desc' },
          take: 6,
          select: {
            messages: { where: { role: { in: ['USER', 'ASSISTANT'] } }, orderBy: { createdAt: 'desc' }, take: 1, select: { content: true } },
            salesInsight: { select: { leadType: true, buyerProbability: true, stage: true, analyzedAt: true } },
          },
        },
      },
    }),
    prisma.contact.count({ where: { workspaceId: user.workspaceId, ...listScope } }),
    prisma.contact.count({ where }),
    prisma.contact.findFirst({
      where: { workspaceId: user.workspaceId },
      orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
      select: { id: true, updatedAt: true },
    }),
    checkWorkspaceResourceCreateAllowed(user.workspaceId, 'customers'),
    getEffectivePlanDefs(),
    prisma.contact.count({ where: { workspaceId: user.workspaceId, ...(audienceView ? CUSTOMER_WHERE : AUDIENCE_WHERE) } }),
    prisma.conversationSalesInsight.findFirst({ where: { workspaceId: user.workspaceId }, orderBy: LATEST_INSIGHT_ORDER, select: { id: true, updatedAt: true } }),
  ])

  const recommendedPlan = recommendedUpgradePlan(
    planDefs,
    customerCapacity.plan,
    'customers',
    customerCapacity.used,
  )
  const customerLimit: PlanLimitInfo = {
    resource: 'customers',
    plan: customerCapacity.plan,
    used: customerCapacity.used,
    limit: customerCapacity.limit,
    recommendedPlan,
    recommendedLimit: recommendedPlan ? planResourceLimit(planDefs[recommendedPlan], 'customers') : null,
  }

  const hasNext = contacts.length > PAGE_SIZE
  const pageContacts = hasNext ? contacts.slice(0, PAGE_SIZE) : contacts
  // Real outcomes behind the buyer score: carts, payment links, paid orders,
  // bookings and course places of the contacts on this page.
  const pageContactIds = pageContacts.map((contact) => contact.id)
  const [draftRows, bookingRows, enrollmentRows, conversationChannelRows] = pageContactIds.length
    ? await Promise.all([
      prisma.orderDraft.findMany({
        where: { workspaceId: user.workspaceId, contactId: { in: pageContactIds } },
        select: { contactId: true, status: true },
      }).catch(() => []),
      prisma.appointment.groupBy({
        by: ['contactId'],
        where: { workspaceId: user.workspaceId, contactId: { in: pageContactIds }, status: { in: ['CONFIRMED', 'COMPLETED'] } },
        _count: { _all: true },
      }).catch(() => []),
      prisma.courseEnrollment.groupBy({
        by: ['contactId'],
        where: { workspaceId: user.workspaceId, contactId: { in: pageContactIds }, status: { in: ['CONFIRMED', 'PENDING'] } },
        _count: { _all: true },
      }).catch(() => []),
      // Web widget, chat link and API visitors carry no messenger id on the
      // contact, so their channel is only known from their conversations.
      prisma.conversation.groupBy({
        by: ['contactId', 'channel'],
        where: { workspaceId: user.workspaceId, contactId: { in: pageContactIds }, deletedAt: null },
      }).catch(() => []),
    ])
    : [[], [], [], []]
  const conversationChannels = new Map<string, ChannelType[]>()
  for (const row of conversationChannelRows) {
    if (!row.contactId) continue
    const list = conversationChannels.get(row.contactId) ?? []
    list.push(row.channel)
    conversationChannels.set(row.contactId, list)
  }
  const outcomes = outcomesFromDrafts(draftRows)
  for (const row of bookingRows) {
    if (!row.contactId) continue
    const entry = outcomes.get(row.contactId) ?? { ...EMPTY_OUTCOMES }
    entry.bookings += row._count._all
    outcomes.set(row.contactId, entry)
  }
  for (const row of enrollmentRows) {
    if (!row.contactId) continue
    const entry = outcomes.get(row.contactId) ?? { ...EMPTY_OUTCOMES }
    entry.enrollments += row._count._all
    outcomes.set(row.contactId, entry)
  }
  // /api/crm/live counts every contact, customers and audience alike.
  const liveVersion = contactLiveVersion({ count: totalCount + otherListCount, latest: latestContact, latestInsight })
  const listParams = new URLSearchParams()
  if (audienceView) listParams.set('view', 'audience')
  if (page > 1) listParams.set('page', String(page))
  if (query) listParams.set('q', query)
  if (stage) listParams.set('stage', stage)
  if (channel) listParams.set('channel', channel)
  if (tag) listParams.set('tag', tag)
  const detailReturnTo = listParams.size > 0
    ? `/contacts?${listParams.toString()}`
    : '/contacts'

  const rows: ContactRow[] = pageContacts.map((c) => {
    const channels: ChannelType[] = []
    if (c.telegramId) channels.push('TELEGRAM')
    if (c.whatsappId) channels.push('WHATSAPP')
    if (c.instagramId) channels.push('INSTAGRAM')
    if (c.rubikaId) channels.push('RUBIKA')
    if (c.baleId) channels.push('BALE')
    for (const ch of conversationChannels.get(c.id) ?? []) if (!channels.includes(ch)) channels.push(ch)
    // Fall back to updatedAt for contacts created before lastActivityAt was
    // backfilled — so we never show a "—" or a 1970 date on the list.
    const lastActivity = c.lastActivityAt ?? c.updatedAt
    // Pick the first available avatar across channels (Instagram first since
    // it has the most useful profile pictures).
    const avatar = c.instagramId
      ? { rawUrl: c.instagramAvatarUrl, channel: 'INSTAGRAM' as const }
      : c.telegramAvatarUrl
        ? { rawUrl: c.telegramAvatarUrl, channel: 'TELEGRAM' as const }
        : c.baleAvatarUrl
          ? { rawUrl: c.baleAvatarUrl, channel: 'BALE' as const }
          : c.rubikaAvatarUrl
            ? { rawUrl: c.rubikaAvatarUrl, channel: 'RUBIKA' as const }
            : c.whatsappAvatarUrl
              ? { rawUrl: c.whatsappAvatarUrl, channel: 'WHATSAPP' as const }
              : null
    const avatarUrl = avatar
      ? contactAvatarSrc({
          contactId: c.id,
          channel: avatar.channel,
          rawUrl: avatar.rawUrl,
        })
      : null
    const avatarFallbackUrl = c.instagramId
      ? c.telegramAvatarUrl ??
        c.baleAvatarUrl ??
        c.rubikaAvatarUrl ??
        c.whatsappAvatarUrl ??
        null
      : null
    // Per-channel usernames, keyed by ChannelType — only the non-null ones.
    const channelUsernames: Partial<Record<ChannelType, string | null>> = {}
    if (c.telegramUsername) channelUsernames.TELEGRAM = c.telegramUsername
    if (c.baleUsername) channelUsernames.BALE = c.baleUsername
    if (c.rubikaUsername) channelUsernames.RUBIKA = c.rubikaUsername
    if (c.whatsappName) channelUsernames.WHATSAPP = c.whatsappName
    if (c.instagramUsername) channelUsernames.INSTAGRAM = c.instagramUsername
    return {
      id: c.id,
      name: cleanContactName(c.name),
      phone: c.phone,
      stage: c.stage,
      tags: c.tags,
      channels,
      conversationCount: c._count.conversations,
      lastActivity: lastActivity.toISOString(),
      avatarUrl,
      avatarFallbackUrl,
      channelUsernames,
      marketingOptIn: c.marketingOptIn,
      lastMessage: c.conversations[0]?.messages[0] ? conversationPreviewText(c.conversations[0].messages[0].content).slice(0, 140) : null,
      ...(() => {
        const buyer = contactBuyerScore(
          c.conversations.flatMap((conversation) => conversation.salesInsight ? [conversation.salesInsight] : []),
          outcomes.get(c.id) ?? EMPTY_OUTCOMES,
        )
        return { buyerProbability: buyer.score, buyerLevel: buyer.level, buyerReason: buyer.reason }
      })(),
    }
  })

  // Summary cards over the list (artifact «پنل طلایی»): only on the first page of the customer list.
  const summaryStats: ContactsStats | null = !audienceView && page === 1 && !query && !stage && !channel && !tag ? await (async () => {
    const day = 86_400_000
    const nowMs = Date.now()
    const scope = { workspaceId: user.workspaceId, ...CUSTOMER_WHERE }
    const [activeMonth, activePrevMonth, wroteThisWeek, stageGroups, newMonth, waiting, faces] = await Promise.all([
      prisma.contact.count({ where: { ...scope, lastActivityAt: { gte: new Date(nowMs - 30 * day) } } }),
      prisma.contact.count({ where: { ...scope, lastActivityAt: { gte: new Date(nowMs - 60 * day), lt: new Date(nowMs - 30 * day) } } }),
      prisma.contact.count({ where: { ...scope, lastActivityAt: { gte: new Date(nowMs - 7 * day) } } }),
      prisma.contact.groupBy({ by: ['stage'], where: scope, _count: { _all: true } }),
      prisma.contact.count({ where: { ...scope, createdAt: { gte: new Date(nowMs - 30 * day) } } }),
      conversationsAwaitingOwner(user.workspaceId).then((ids) => prisma.contact.count({ where: { ...scope, conversations: { some: { id: { in: ids }, deletedAt: null } } } })),
      Promise.resolve(rows.filter((row) => row.lastActivity && nowMs - new Date(row.lastActivity).getTime() < 30 * day).slice(0, 6)),
    ]).catch(() => [0, 0, 0, [], 0, 0, []] as const)
    const stageCount = (key: string) => (stageGroups as Array<{ stage: string; _count: { _all: number } }>).find((group) => group.stage === key)?._count._all ?? 0
    return {
      activeMonth, activePrevMonth, wroteThisWeek, total: totalCount,
      stages: { lead: stageCount('lead'), qualified: stageCount('qualified'), customer: stageCount('customer'), lost: stageCount('lost') },
      newMonth, waiting,
      faces: (faces as typeof rows).map((row) => ({ id: row.id, name: row.name || row.phone || '؟', src: row.avatarUrl ?? null, channel: row.channels[0] ?? null })),
    }
  })() : null

  return (
    <div className="mx-auto max-w-none space-y-6">
      <ContactsView
        key={`contacts:${audienceView ? 'audience' : 'customers'}:${page}:${query}:${stage}:${channel}:${tag}`}
        initial={rows}
        locale={locale}
        liveVersion={liveVersion}
        liveEnabled={page === 1}
        liveScope={`contacts:${audienceView ? 'audience' : 'customers'}:${page}:${query}:${stage}:${channel}:${tag}`}
        audience={{
          active: audienceView,
          customerCount: audienceView ? otherListCount : totalCount,
          audienceCount: audienceView ? totalCount : otherListCount,
        }}
        query={query}
        summary={summaryStats ? <ContactsSummary stats={summaryStats} fa={locale === 'fa'} /> : null}
        initialStageFilter={stage}
        initialChannelFilter={channel}
        initialTagFilter={tag}
        totalResults={matchedCount}
        detailContactId={detailContactId}
        detailReturnTo={detailReturnTo}
        customerLimitReached={!customerCapacity.allowed}
        limitNotice={!customerCapacity.allowed
          ? <PlanLimitNotice limit={customerLimit} locale={locale} />
          : null}
        footer={
          <Pagination
            page={page}
            totalPages={Math.max(1, Math.ceil(matchedCount / PAGE_SIZE))}
            hasNext={hasNext}
            summary={(() => {
              const nf = new Intl.NumberFormat(locale === 'fa' ? 'fa-IR' : 'en-US')
              const from = Math.min(matchedCount, (page - 1) * PAGE_SIZE + 1)
              const to = Math.min(matchedCount, page * PAGE_SIZE)
              const noun = audienceView ? (locale === 'fa' ? 'مخاطب' : 'contacts') : (locale === 'fa' ? 'مشتری' : 'customers')
              return locale === 'fa'
                ? <>نمایش <b className="font-semibold text-[var(--text-primary)]">{nf.format(from)}–{nf.format(to)}</b> از {nf.format(matchedCount)} {noun}</>
                : <>Showing <b className="font-semibold text-[var(--text-primary)]">{nf.format(from)}–{nf.format(to)}</b> of {nf.format(matchedCount)} {noun}</>
            })()}
            makeHref={(nextPage) => {
              const params = new URLSearchParams()
              if (audienceView) params.set('view', 'audience')
              if (nextPage > 1) params.set('page', String(nextPage))
              if (query) params.set('q', query)
              if (stage) params.set('stage', stage)
              if (channel) params.set('channel', channel)
              if (tag) params.set('tag', tag)
              const search = params.toString()
              return search ? `/contacts?${search}` : '/contacts'
            }}
          />
        }
      />

      <MetricsExplainer
        collapsed
        title={
          locale === 'fa'
            ? 'این مشتریان از کجا می‌آیند؟'
            : 'Where do these customers come from?'
        }
        items={[
          {
            icon: UserPlus,
            term:
              locale === 'fa' ? 'ایجاد خودکار: ' : 'Auto-created: ',
            body:
              locale === 'fa'
                ? 'در پیام‌رسان‌ها، مشتری با شناسهٔ همان پیام‌رسان ساخته می‌شود. در ویجت سایت و چت لینک هم همین که نام یا شماره را بدهد، پروفایلش خودکار ساخته و به گفتگو وصل می‌شود.'
                : 'Messenger customers are created from their channel identity. In web widget and chat-link conversations, the customer profile is created and attached as soon as a name or phone is available.',
          },
          {
            icon: GitMerge,
            term:
              locale === 'fa'
                ? 'یکی شدن بین اتصال‌ها: '
                : 'Cross-channel unification: ',
            body:
              locale === 'fa'
                ? 'اگر یک نفر با یک شماره از چند اتصال پیام بدهد، همهٔ گفتگوها و سابقه‌اش زیر یک مشتری جمع می‌شود. +989…، 09… و 989… یک شماره حساب می‌شوند.'
                : 'When the same person uses multiple channels with one phone number, conversations and history merge into one customer. +989…, 09…, and 989… formats are treated as the same number.',
          },
          {
            icon: Users,
            term:
              locale === 'fa' ? 'مرحله (Stage): ' : 'Pipeline stage: ',
            body:
              locale === 'fa'
                ? 'هر مشتری یک مرحلهٔ فروش دارد: مشتری احتمالی، مشتری جدی، مشتری یا از دست‌رفته. در نمای «قیف فروش» می‌توانید کارت مشتری را بکشید و در مرحلهٔ دیگری رها کنید. مشتری تازه اول در مرحلهٔ «مشتری احتمالی» است.'
                : 'Each customer has a sales stage: lead, qualified, customer, or lost. Drag-and-drop in the pipeline view to change it. New customers default to "lead".',
          },
          {
            icon: Tag,
            term: locale === 'fa' ? 'تگ‌ها: ' : 'Tags: ',
            body:
              locale === 'fa'
                ? 'برچسب‌ها اسم‌های دلخواهی‌اند که به مشتری می‌دهید (مثلاً «VIP» یا «خرید عمده»). از صفحهٔ جزئیات مشتری عوضشان کنید و با آن‌ها مشتری‌ها را فیلتر کنید.'
                : 'Tags are custom labels you can add to a customer (e.g. "VIP", "wholesale"). Edit them on the customer detail page; use them for filtering and segmentation.',
          },
        ]}
      />
    </div>
  )
}
