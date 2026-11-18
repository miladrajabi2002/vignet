import { Suspense, type ReactNode } from 'react'
import { redirect } from 'next/navigation'
import { getLocale } from 'next-intl/server'
import { AlertTriangle, BookOpen, CalendarX2, CreditCard, MessageCircle, Package, ShoppingBag, Sparkles, CalendarCheck2 } from 'lucide-react'
import { requireUser } from '@/lib/session'
import { prisma } from '@/lib/prisma'
import { computeOnboarding } from '@/lib/onboarding'
import { loadGatewayWeek, type GatewayWeek } from '@/lib/payments/card/dashboard'
import { loadStageModules, type StageModules } from '@/lib/dashboard/stage-modules'
import { loadCommerceAttention } from '@/lib/commerce/attention'
import { workspaceCapabilities } from '@/lib/verticals/profile'
import type { CapabilityKey } from '@/lib/verticals/registry'
import { conversationsDailyByWorkspace } from '@/lib/dashboard/charts'
import { dashboardTitle } from '@/lib/dashboard/page-title'
import {
  clock,
  dayClock,
  dayMonth,
  loadFeed,
  loadHeroProducts,
  loadOverviewChannels,
  loadOverviewPulse,
  loadPendingEnrollments,
  loadRecentChats,
  numberFormat,
  pickFocus,
  tehranDayStart,
  tomanShort,
  weekdayDate,
  ago,
  type OverviewChannel,
  type OverviewFocus,
  type OverviewLang,
} from '@/lib/dashboard/overview'
import { channelLabel } from '@/components/crm/channel-badge'
import {
  DashboardCompletionChecklist,
  SetupGapsCard,
  type DashboardChecklistFacts,
  type SetupGap,
} from '@/components/dashboard/completion-checklist'
import { DashboardPanelSkeleton } from '@/components/dashboard/dashboard-skeletons'
import { OverviewHeader, type SentencePart } from '@/components/dashboard/overview/header'
import { OverviewHero } from '@/components/dashboard/overview/hero'
import { OverviewWaiting, type WaitingRow } from '@/components/dashboard/overview/waiting'
import { KpiStrip, type Kpi } from '@/components/dashboard/overview/kpi-strip'
import { ReceivingCards } from '@/components/dashboard/overview/receiving-cards'
import { TrendCard, type TrendMark } from '@/components/dashboard/overview/trend-card'
import { Connections } from '@/components/dashboard/overview/connections'
import { ActivityFeed, type FeedItem } from '@/components/dashboard/overview/activity-feed'
import { Permissions, type Permission } from '@/components/dashboard/overview/permissions'
import { cn } from '@/lib/utils'

export const generateMetadata = dashboardTitle('نمای کلی', 'Overview')

const DAY_MS = 86_400_000

/*
 * The overview (redesign «نمای کلی جدید»). Phones get their own order:
 * the rows below are `display: contents` under lg and every block carries
 * its place in the phone column (`max-lg:order-*`).
 */
export default async function OverviewPage() {
  const user = await requireUser()
  const locale = await getLocale()
  const lang: OverviewLang = locale === 'en' ? 'en' : 'fa'
  const fa = lang === 'fa'
  const nf = numberFormat(lang)
  const workspaceId = user.workspaceId
  const now = new Date()
  const sevenDaysAgo = new Date(now.getTime() - 7 * DAY_MS)

  const ws = await prisma.workspace.findUnique({ where: { id: workspaceId }, select: { onboardingCompleted: true } })
  if (!ws?.onboardingCompleted) redirect('/onboarding')

  const [
    workspace,
    onboarding,
    conversations7d,
    contacts7d,
    handedOff,
    openConversations,
    totalConversations,
    pendingImprovements,
    activeProducts,
    activeChannels,
    primaryAgent,
    readyKnowledgeSources,
    activeServices,
    resolved7d,
    gatewayWeek,
    channels,
  ] = await Promise.all([
    prisma.workspace.findUniqueOrThrow({
      where: { id: workspaceId },
      select: {
        businessType: true,
        businessProfile: true,
        dashboardChecklistDismissedAt: true,
        bookingRemindersEnabled: true,
      },
    }),
    computeOnboarding(workspaceId),
    prisma.conversation.count({ where: { workspaceId, createdAt: { gte: sevenDaysAgo } } }),
    prisma.contact.count({ where: { workspaceId, identifiedAt: { gte: sevenDaysAgo } } }),
    prisma.conversation.count({ where: { workspaceId, status: 'HANDED_OFF' } }),
    prisma.conversation.count({ where: { workspaceId, status: 'OPEN' } }),
    prisma.conversation.count({ where: { workspaceId } }),
    prisma.improvementSuggestion.count({ where: { workspaceId, status: 'PENDING' } }),
    prisma.product.count({ where: { workspaceId, active: true } }),
    // The public chat link is a connection too; the agent's own connections tab counts it.
    Promise.all([
      prisma.agentChannel.count({ where: { active: true, agent: { workspaceId } } }),
      prisma.chatLink.count({ where: { workspaceId, enabled: true } }),
    ]).then(([agentChannels, chatLinks]) => agentChannels + chatLinks),
    prisma.agent.findFirst({
      where: { workspaceId },
      orderBy: { createdAt: 'asc' },
      select: {
        id: true,
        name: true,
        systemPrompt: true,
        promptConfig: true,
        productAccessEnabled: true,
        orderTrackingEnabled: true,
        orderCaptureEnabled: true,
        restockAlertsEnabled: true,
        payLinkEnabled: true,
        cardPayEnabled: true,
        voiceInputEnabled: true,
        imageInputEnabled: true,
        requireCustomerInfo: true,
      },
    }),
    prisma.knowledgeBase.count({ where: { workspaceId, status: 'READY', type: { not: 'PRODUCT_CATALOG' } } }),
    prisma.service.count({ where: { workspaceId, active: true } }),
    prisma.conversation.count({ where: { workspaceId, status: 'RESOLVED', OR: [{ resolvedReason: null }, { resolvedReason: { not: 'IDLE' } }], createdAt: { gte: sevenDaysAgo } } }),
    loadGatewayWeek(workspaceId).catch(() => null),
    loadOverviewChannels(workspaceId),
  ])

  const capabilities = workspaceCapabilities(workspace)
  const focus = pickFocus(capabilities, workspace.businessType)
  const [stageModules, commerce, pulse, heroProducts, enrollments, chats] = await Promise.all([
    loadStageModules({ workspaceId, capabilities, businessType: workspace.businessType, gatewayLive: Boolean(gatewayWeek), now }),
    loadCommerceAttention(workspaceId),
    loadOverviewPulse(workspaceId, focus, now),
    focus === 'products' ? loadHeroProducts(workspaceId, lang) : Promise.resolve(null),
    capabilities.includes('courses') ? loadPendingEnrollments(workspaceId) : Promise.resolve(null),
    // Chat-first businesses get them as the hero; the others under an empty hero.
    loadRecentChats(workspaceId, lang, 5),
  ])

  // ── First-run checklist, then the gaps that never go away by themselves.
  const hasConfiguredAgent = !!primaryAgent
    && primaryAgent.name.trim().length > 0
    && (primaryAgent.systemPrompt.trim().length > 0 || primaryAgent.promptConfig !== null)
  const checklistFacts: DashboardChecklistFacts = {
    agentId: primaryAgent?.id ?? null,
    hasConfiguredAgent,
    hasKnowledge: readyKnowledgeSources > 0 || activeProducts > 0 || activeServices > 0,
    hasActiveChannel: activeChannels > 0,
    hasConversation: totalConversations > 0,
    knowledgePostponed: onboarding.checks.knowledgeSkipped,
    channelPostponed: onboarding.checks.channelSkipped,
  }
  const agentBaseHref = primaryAgent ? `/agents/${primaryAgent.id}` : '/agents/new'
  const setupGaps: SetupGap[] = [
    ...(capabilities.includes('products') && activeProducts === 0 ? [{ key: 'products' as const, href: '/products/new' }] : []),
    ...(capabilities.includes('bookings') && activeServices === 0 ? [{ key: 'services' as const, href: '/appointments?tab=services' }] : []),
    ...(readyKnowledgeSources === 0 ? [{ key: 'knowledge' as const, href: `${agentBaseHref}/knowledge` }] : []),
    ...(activeChannels === 0 ? [{ key: 'channel' as const, href: `${agentBaseHref}/channels` }] : []),
  ]
  const checklistCompleted = checklistFacts.hasConfiguredAgent
    && checklistFacts.hasKnowledge
    && checklistFacts.hasActiveChannel
    && checklistFacts.hasConversation
  // Completion is decided before rendering, so the checklist disappears without
  // flicker; persisting the timestamp makes that permanent on every device.
  if (checklistCompleted && !workspace.dashboardChecklistDismissedAt) {
    await prisma.workspace.updateMany({
      where: { id: workspaceId, dashboardChecklistDismissedAt: null },
      data: { dashboardChecklistDismissedAt: new Date() },
    })
  }

  // ── Share of this week's chats the agent closed alone.
  const autoRate = conversations7d > 0 ? Math.round((resolved7d / conversations7d) * 100) : null

  // ── What waits for the owner; each thing counted once.
  const bookingsLive = stageModules.bookings?.state === 'live' ? stageModules.bookings : null
  const coursesLive = stageModules.courses?.state === 'live' ? stageModules.courses : null
  const gatewayReview = gatewayWeek?.review ?? 0
  const pendingBookings = bookingsLive?.pending ?? 0
  const noShows = bookingsLive?.today.filter((row) => row.status === 'NO_SHOW') ?? []
  const fullCourse = coursesLive?.list.find((course) => course.capacity > 0 && course.confirmed >= course.capacity && course.waitlisted > 0)
  const downChannels = channels.filter((channel) => channel.health === 'down')
  const waitingCandidates: (WaitingRow | false | null | undefined)[] = [
    handedOff > 0 && {
      key: 'handoff',
      title: fa ? `${nf.format(handedOff)} گفتگو منتظر پاسخ شماست` : `${handedOff} chats wait for your reply`,
      detail: pulse.oldestHandoff
        ? (fa ? `قدیمی‌ترین از ${dayClock(pulse.oldestHandoff, now, lang)}` : `Oldest from ${dayClock(pulse.oldestHandoff, now, lang)}`)
        : (fa ? 'ایجنت سپرده؛ خلاصهٔ هر گفتگو آماده است' : 'Handed over, each with a summary'),
      href: '/conversations?status=HANDED_OFF',
      action: fa ? 'پاسخ' : 'Reply',
      icon: MessageCircle,
      tone: 'warn' as const,
      primary: true,
    },
    gatewayReview > 0 && {
      key: 'payments',
      title: fa ? `${nf.format(gatewayReview)} پرداخت منتظر تأیید شما` : `${gatewayReview} payments to confirm`,
      detail: fa ? 'واریز کارت‌به‌کارت که باید بررسی شود' : 'Card transfers to check',
      href: '/payments',
      action: fa ? 'بررسی' : 'Review',
      icon: CreditCard,
      tone: 'warn' as const,
    },
    pendingBookings > 0 && {
      key: 'bookings',
      title: fa ? `${nf.format(pendingBookings)} نوبت منتظر تأیید شما` : `${pendingBookings} bookings to confirm`,
      detail: fa ? 'رزروهایی که هنوز قطعی نشده‌اند' : 'Bookings not confirmed yet',
      href: '/appointments',
      action: fa ? 'بررسی' : 'Review',
      icon: CalendarCheck2,
      tone: 'warn' as const,
    },
    (enrollments?.count ?? 0) > 0 && {
      key: 'enrollments',
      title: fa ? `${nf.format(enrollments!.count)} ثبت‌نام منتظر تأیید شما` : `${enrollments!.count} sign-ups to confirm`,
      detail: fa ? 'صندلی نگه داشته شده؛ پرداخت را تأیید کنید' : 'Seats are held; confirm the payment',
      href: focus === 'courses' ? '#hero' : '/courses',
      action: fa ? 'بررسی' : 'Review',
      icon: BookOpen,
      tone: 'warn' as const,
    },
    commerce.orders > 0 && {
      key: 'orders',
      title: fa ? `${nf.format(commerce.orders)} سفارش پرداخت‌شده منتظر ارسال` : `${commerce.orders} paid orders to send`,
      detail: fa ? 'مشتری پول را داده؛ کالا را بفرستید' : 'Paid for; send them',
      href: focus === 'products' ? '#hero' : '/products/orders',
      action: fa ? 'دیدن' : 'View',
      icon: Package,
      tone: 'neutral' as const,
    },
    commerce.requests > 0 && {
      key: 'requests',
      title: fa ? `${nf.format(commerce.requests)} درخواست خرید منتظر جواب` : `${commerce.requests} purchase requests to answer`,
      detail: fa ? 'پیش‌سفارش یا «خبرم کن» که ایجنت ثبت کرده' : 'Pre-orders and restock requests the agent took',
      href: '/products/requests',
      action: fa ? 'جواب' : 'Answer',
      icon: ShoppingBag,
      tone: 'neutral' as const,
    },
    noShows.length > 0 && {
      key: 'no-show',
      title: noShows.length === 1
        ? (fa ? `${noShows[0].who} سر نوبتش نیامد` : `${noShows[0].who} missed their booking`)
        : (fa ? `${nf.format(noShows.length)} نفر امروز سر نوبت نیامدند` : `${noShows.length} no-shows today`),
      detail: fa ? `${clock(noShows[0].start, lang)} · پیام بدهید یا وقت تازه بگذارید` : `${clock(noShows[0].start, lang)} · message them or rebook`,
      href: '/appointments',
      action: fa ? 'دیدن' : 'View',
      icon: CalendarX2,
      tone: 'neutral' as const,
    },
    fullCourse && {
      key: 'course-full',
      title: fa ? `${fullCourse.title} پر شد` : `${fullCourse.title} is full`,
      detail: fa ? `${nf.format(fullCourse.waitlisted)} نفر در لیست انتظارند` : `${fullCourse.waitlisted} on the waitlist`,
      href: '/courses',
      action: fa ? 'دیدن' : 'View',
      icon: BookOpen,
      tone: 'neutral' as const,
    },
    pendingImprovements > 0 && {
      key: 'improve',
      title: fa ? `${nf.format(pendingImprovements)} پیشنهاد بهبود ایجنت` : `${pendingImprovements} agent improvements`,
      detail: fa ? 'از سؤال‌هایی که ایجنت جوابشان را نمی‌دانست' : 'From questions the agent could not answer',
      href: primaryAgent ? `/agents/${primaryAgent.id}/improve` : '/agents',
      action: fa ? 'دیدن' : 'Review',
      icon: Sparkles,
      tone: 'neutral' as const,
    },
    ...downChannels.map((channel) => ({
      key: `down-${channel.id}`,
      title: fa ? `اتصال ${channelLabel(channel.type, lang)} قطع شده` : `${channelLabel(channel.type, lang)} is disconnected`,
      detail: channel.lastInboundAt
        ? (fa ? `آخرین پیام ${ago(channel.lastInboundAt, now, lang)} رسید` : `Last message ${ago(channel.lastInboundAt, now, lang)}`)
        : (fa ? 'پیامی از این اتصال نمی‌رسد' : 'No messages arrive from it'),
      href: `/agents/${channel.agentId}/channels`,
      action: fa ? 'اتصال دوباره' : 'Reconnect',
      icon: AlertTriangle,
      tone: 'bad' as const,
    })),
  ]
  const waiting = waitingCandidates.filter((row): row is WaitingRow => Boolean(row))

  // ── The header sentence, from real counts only.
  const sentence: SentencePart[][] = []
  if (focus === 'bookings' && bookingsLive?.today.length) {
    const next = bookingsLive.today.find((row) => new Date(row.start) > now && (row.status === 'PENDING' || row.status === 'CONFIRMED'))
    sentence.push(fa
      ? [{ text: 'امروز ' }, { text: `${nf.format(bookingsLive.today.length)} نوبت`, strong: true }, { text: ' دارید' }, ...(next ? [{ text: ' و بعدی ساعت ' }, { text: clock(next.start, lang), strong: true }, { text: ' است.' }] : [{ text: '.' }])]
      : [{ text: 'You have ' }, { text: `${bookingsLive.today.length} bookings`, strong: true }, { text: ' today' }, ...(next ? [{ text: '; the next is at ' }, { text: clock(next.start, lang), strong: true }, { text: '.' }] : [{ text: '.' }])])
  } else if (focus === 'products' && commerce.orders > 0) {
    sentence.push(fa
      ? [{ text: `${nf.format(commerce.orders)} سفارش`, strong: true }, { text: ' پولش رسیده و منتظر ارسال است.' }]
      : [{ text: `${commerce.orders} orders`, strong: true }, { text: ' are paid for and waiting to be sent.' }])
  } else if (focus === 'courses' && coursesLive) {
    const next = coursesLive.list.filter((course) => course.next).sort((a, b) => a.next!.localeCompare(b.next!))[0]
    if (next) {
      sentence.push(fa
        ? [{ text: 'جلسهٔ بعدی «' }, { text: next.title, strong: true }, { text: '» ' }, { text: dayClock(next.next!, now, lang), strong: true }, { text: ' است.' }]
        : [{ text: 'The next session of ' }, { text: next.title, strong: true }, { text: ' is ' }, { text: dayClock(next.next!, now, lang), strong: true }, { text: '.' }])
    }
  } else if (focus === 'chats' && pulse.today > 0) {
    sentence.push(fa
      ? [{ text: 'امروز ' }, { text: `${nf.format(pulse.today)} گفتگو`, strong: true }, { text: ' آمده.' }]
      : [{ text: '' }, { text: `${pulse.today} chats`, strong: true }, { text: ' came in today.' }])
  }
  if (autoRate !== null) {
    sentence.push(fa
      ? [{ text: 'ایجنت این هفته ' }, { text: `${nf.format(autoRate)}٪`, strong: true }, { text: ' گفتگوها را بدون شما بست.' }]
      : [{ text: 'This week the agent closed ' }, { text: `${autoRate}%`, strong: true }, { text: ' of chats without you.' }])
  }
  const waitingBits: SentencePart[] = [
    ...(handedOff ? [{ text: fa ? `${nf.format(handedOff)} گفتگو` : `${handedOff} chats`, strong: true, tone: 'warn' as const }] : []),
    ...(gatewayReview ? [{ text: fa ? `${nf.format(gatewayReview)} پرداخت` : `${gatewayReview} payments`, strong: true, tone: 'warn' as const }] : []),
  ]
  const downNames = downChannels.map((channel) => channelLabel(channel.type, lang))
  if (waitingBits.length || downNames.length) {
    const clause: SentencePart[] = []
    waitingBits.forEach((bit, index) => {
      if (index) clause.push({ text: fa ? ' و ' : ' and ' })
      clause.push(bit)
    })
    if (waitingBits.length) clause.push({ text: fa ? ' منتظر شماست' : ' wait for you' })
    if (downNames.length) {
      clause.push({ text: waitingBits.length ? (fa ? ' و ' : ' and ') : '' })
      clause.push({ text: downNames.join(fa ? ' و ' : ' and '), strong: true, tone: 'bad' })
      clause.push({ text: fa ? ' قطع است' : downNames.length > 1 ? ' are down' : ' is down' })
    }
    clause.push({ text: '.' })
    sentence.push(clause)
  }

  // ── KPI strip.
  const todayDelta = percentDelta(pulse.today, pulse.yesterdaySoFar)
  const sales7 = stageModules.store?.orders7.toman ?? gatewayWeek?.amount ?? 0
  const thirdKpi: Kpi = focus === 'bookings'
    ? { href: '/appointments', label: fa ? 'نوبت‌های این هفته' : 'Bookings this week', value: nf.format(pulse.week?.total ?? 0), note: pulse.week?.byAgent ? (fa ? `${nf.format(pulse.week.byAgent)} را ایجنت گرفت` : `${pulse.week.byAgent} by the agent`) : undefined }
    : focus === 'products'
      ? { href: '/products/orders', label: fa ? 'فروش ۷ روز' : 'Sales, 7 days', value: tomanShort(sales7, lang), note: fa ? 'تومان' : 'toman' }
      : focus === 'courses'
        ? { href: '/courses', label: fa ? 'ثبت‌نام این هفته' : 'Sign-ups this week', value: nf.format(pulse.week?.total ?? 0), note: pulse.week?.byAgent ? (fa ? `${nf.format(pulse.week.byAgent)} را ایجنت گرفت` : `${pulse.week.byAgent} by the agent`) : undefined }
        : { href: '/contacts', label: fa ? 'مشتری تازه در ۷ روز' : 'New customers, 7d', value: nf.format(contacts7d) }
  const kpis: Kpi[] = [
    {
      href: '/conversations',
      label: fa ? 'گفتگوهای امروز' : 'Chats today',
      value: nf.format(pulse.today),
      delta: todayDelta === null ? undefined : { value: todayDelta, text: `${nf.format(Math.abs(todayDelta))}${fa ? '٪' : '%'}`, hint: fa ? 'نسبت به دیروز تا همین ساعت' : 'vs yesterday at this hour' },
    },
    {
      href: '/conversations?status=RESOLVED',
      label: fa ? 'بسته‌شده بدون شما' : 'Closed without you',
      value: autoRate === null ? '—' : `${nf.format(autoRate)}${fa ? '٪' : '%'}`,
      note: resolved7d ? (fa ? `${nf.format(resolved7d)} گفتگو` : `${resolved7d} chats`) : undefined,
    },
    thirdKpi,
  ]

  const showChecklist = !workspace.dashboardChecklistDismissedAt && !checklistCompleted
  return (
    <div className="mx-auto flex w-full max-w-[1240px] flex-col gap-3.5 lg:gap-4">
      {showChecklist ? <DashboardCompletionChecklist locale={lang} facts={checklistFacts} /> : <SetupGapsCard locale={lang} gaps={setupGaps} />}

      <OverviewHeader
        lang={lang}
        date={weekdayDate(now, lang)}
        sentence={sentence}
      />

      <Row className="lg:items-stretch">
        <Slot className="max-lg:order-1 lg:col-span-8 [&>*]:h-full">
          <OverviewHero
            lang={lang}
            focus={focus}
            now={now.toISOString()}
            bookings={stageModules.bookings}
            courses={stageModules.courses}
            enrollments={enrollments}
            products={heroProducts}
            store={stageModules.store}
            salesToday={gatewayWeek ? gatewayWeek.daily[gatewayWeek.daily.length - 1] ?? 0 : null}
            chats={chats}
            handedOff={handedOff}
            conversationsToday={pulse.today}
            openConversations={openConversations}
            contacts7d={contacts7d}
          />
        </Slot>
        <Slot className="max-lg:order-2 lg:col-span-4 [&>*]:h-full">
          <OverviewWaiting
            lang={lang}
            rows={waiting}
            talkingNow={pulse.talkingNow}
            idle={{ href: '/conversations', label: fa ? `دیدن گفتگوهای امروز (${nf.format(pulse.today)})` : `See today’s chats (${pulse.today})` }}
          />
        </Slot>
      </Row>

      <div className="max-lg:order-3">
        <KpiStrip items={kpis} label={fa ? 'شاخص‌های اصلی' : 'Key numbers'} />
      </div>

      <Suspense fallback={<LowerSkeleton />}>
        <OverviewLower
          data={loadLowerData({ workspaceId, capabilities, lang, now, gatewayLive: Boolean(gatewayWeek) })}
          lang={lang}
          now={now}
          focus={focus}
          gatewayWeek={gatewayWeek}
          stageModules={stageModules}
          channels={channels}
          workspace={{ bookingRemindersEnabled: workspace.bookingRemindersEnabled }}
          capabilities={capabilities}
          permissions={primaryAgent ? permissionsFor({ agent: primaryAgent, focus, lang, gatewayLive: Boolean(gatewayWeek), store: stageModules.store, reminders: capabilities.includes('bookings') ? workspace.bookingRemindersEnabled : null }) : []}
        />
      </Suspense>
    </div>
  )
}

/** A desktop row of the 12-column grid; under lg it dissolves into the phone column. */
function Row({ children, className }: { children: ReactNode; className?: string }) {
  return <section className={cn('grid gap-4 max-lg:contents lg:grid-cols-12 lg:items-start', className)}>{children}</section>
}

function Slot({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn('min-w-0', className)}>{children}</div>
}

/** Everything below the KPI strip, streamed in after the top of the page. */
function loadLowerData(params: { workspaceId: string; capabilities: readonly CapabilityKey[]; lang: OverviewLang; now: Date; gatewayLive: boolean }) {
  const { workspaceId, now } = params
  return Promise.all([
    conversationsDailyByWorkspace(workspaceId, 30).catch(() => ({ series: Array.from({ length: 30 }, () => 0), total: 0 })),
    loadFeed(params),
    params.gatewayLive
      ? prisma.payDevice.findMany({ where: { workspaceId, active: true }, orderBy: { createdAt: 'asc' }, select: { id: true, name: true, lastSmsAt: true } })
        .then((rows) => rows.map((row) => ({ id: row.id, name: row.name, lastSmsAt: row.lastSmsAt?.toISOString() ?? null })))
        .catch(() => [])
      : Promise.resolve(null),
  ])
}

async function OverviewLower({
  data,
  lang,
  now,
  focus,
  gatewayWeek,
  stageModules,
  channels,
  workspace,
  capabilities,
  permissions,
}: {
  data: ReturnType<typeof loadLowerData>
  lang: OverviewLang
  now: Date
  focus: OverviewFocus
  gatewayWeek: GatewayWeek | null
  stageModules: StageModules
  channels: OverviewChannel[]
  workspace: { bookingRemindersEnabled: boolean }
  capabilities: readonly CapabilityKey[]
  permissions: Permission[]
}) {
  const [trend, feed, devices] = await data
  const fa = lang === 'fa'
  const todayStart = tehranDayStart(now)

  const labels = trend.series.map((_, index) => dayMonth(new Date(todayStart.getTime() - (trend.series.length - 1 - index) * DAY_MS + DAY_MS / 2), lang))
  const marks: TrendMark[] = channels
    .map((channel) => ({ channel, index: trend.series.length - 1 - Math.floor((todayStart.getTime() - tehranDayStart(new Date(channel.createdAt)).getTime()) / DAY_MS) }))
    .filter(({ index }) => index >= 0 && index < trend.series.length)
    .map(({ channel, index }) => ({
      index,
      label: fa ? `${channelLabel(channel.type, lang)} وصل شد` : `${channelLabel(channel.type, lang)} connected`,
      date: dayMonth(channel.createdAt, lang),
      color: '#15803d',
    }))
    .sort((a, b) => a.index - b.index)

  const feedItems: FeedItem[] = feed.map((event) => {
    const at = new Date(event.at)
    const day = at >= todayStart ? (fa ? 'امروز' : 'Today') : at >= tehranDayStart(now, -1) ? (fa ? 'دیروز' : 'Yesterday') : weekdayDate(at, lang)
    return { ...event, day, time: clock(at, lang) }
  })
  const saleLabel = focus === 'bookings' ? (fa ? 'نوبت' : 'Bookings') : focus === 'courses' ? (fa ? 'ثبت‌نام' : 'Sign-ups') : (fa ? 'فروش' : 'Sales')

  const cards = gatewayWeek?.cards ?? []

  return (
    <>
      <Row>
        {cards.length ? (
          <Slot className="max-lg:order-4 lg:col-span-7">
            <ReceivingCards lang={lang} cards={cards} />
          </Slot>
        ) : null}
      </Row>

      <Row>
        <Slot className="max-lg:order-8 lg:col-span-7">
          <TrendCard lang={lang} series={trend.series} labels={labels} marks={marks} />
        </Slot>
        <Slot className="max-lg:order-6 lg:col-span-5">
          <Connections
            lang={lang}
            now={now}
            channels={channels}
            store={stageModules.store}
            reminders={capabilities.includes('bookings') ? workspace.bookingRemindersEnabled : null}
            devices={devices}
          />
        </Slot>
      </Row>

      <Row>
        <Slot className={cn('max-lg:order-9', permissions.length ? 'lg:col-span-7' : 'lg:col-span-12')}>
          <ActivityFeed lang={lang} items={feedItems} saleLabel={saleLabel} />
        </Slot>
        {permissions.length ? (
          <Slot className="max-lg:order-7 lg:col-span-5">
            <Permissions lang={lang} items={permissions} />
          </Slot>
        ) : null}
      </Row>
    </>
  )
}

/** The agent's real switches that matter for this business. */
function permissionsFor({
  agent,
  focus,
  lang,
  gatewayLive,
  store,
  reminders,
}: {
  agent: {
    id: string
    productAccessEnabled: boolean
    orderTrackingEnabled: boolean
    orderCaptureEnabled: boolean
    restockAlertsEnabled: boolean
    payLinkEnabled: boolean
    cardPayEnabled: boolean
    voiceInputEnabled: boolean
    imageInputEnabled: boolean
    requireCustomerInfo: boolean
  }
  focus: OverviewFocus
  lang: OverviewLang
  gatewayLive: boolean
  store: StageModules['store']
  reminders: boolean | null
}): Permission[] {
  const fa = lang === 'fa'
  const settings = `/agents/${agent.id}/settings`
  const catalog = `/agents/${agent.id}/catalog`
  const sw = (key: string, on: boolean, label: [string, string], onSub: [string, string], offSub: [string, string], href: string, optional = false): Permission => ({
    key,
    label: fa ? label[0] : label[1],
    sub: on
      ? (fa ? onSub[0] : onSub[1])
      : optional
        ? (fa ? `خاموش · اختیاری؛ ${onSub[0]}` : `Off · optional; ${onSub[1].toLowerCase()}`)
        : `${fa ? 'خاموش · ' : 'Off · '}${fa ? offSub[0] : offSub[1]}`,
    state: on ? 'on' : 'off',
    optional,
    href,
  })
  const items: Permission[] = []
  if (focus === 'products' || store) {
    items.push(
      sw('products', agent.productAccessEnabled, ['دیدن محصولات', 'See products'], ['قیمت و موجودی را می‌گوید', 'Tells prices and stock'], ['دربارهٔ کالاها جواب نمی‌دهد', 'Cannot answer about products'], catalog),
      sw('tracking', agent.orderTrackingEnabled, ['پیگیری سفارش', 'Order tracking'], ['وضعیت و کد رهگیری را می‌دهد', 'Gives status and tracking code'], ['مشتری باید از خودتان بپرسد', 'Customers must ask you'], catalog),
      sw('capture', agent.orderCaptureEnabled, ['ثبت سفارش در گفتگو', 'Take orders in chat'], ['سبد را خودش می‌سازد', 'Builds the cart itself'], ['فقط به سایت می‌فرستد', 'Only sends people to the site'], catalog),
      sw('restock', agent.restockAlertsEnabled, ['خبرم کن وقتی موجود شد', 'Back-in-stock alerts'], ['برای کالای ناموجود شماره می‌گیرد', 'Takes a number for sold-out items'], ['فقط می‌گوید ناموجود است', 'Only says it is sold out'], catalog),
    )
    if (store?.source === 'woo') {
      items.push(sw('paylink', agent.payLinkEnabled, ['لینک پرداخت سایت', 'Site payment link'], ['لینک پرداخت سفارش را می‌فرستد', 'Sends the order’s payment link'], ['سفارش را به شما می‌سپارد', 'Hands the order to you'], catalog, true))
    }
  }
  if (gatewayLive) {
    items.push(sw('cardpay', agent.cardPayEnabled, ['پرداخت کارت‌به‌کارت در گفتگو', 'Card transfer in chat'], ['کارت و مبلغ را می‌دهد؛ پیامک بانک تأیید می‌کند', 'Gives the card; the bank SMS confirms'], ['درگاه در گفتگو استفاده نمی‌شود', 'The gateway is not used in chat'], catalog, true))
  }
  if (reminders !== null) {
    items.push(sw('reminders', reminders, ['یادآور نوبت', 'Booking reminders'], ['پیش از نوبت به مشتری پیام می‌دهد', 'Messages customers before their booking'], ['مشتری یادآوری نمی‌گیرد', 'Customers get no reminder'], '/appointments'))
  }
  items.push(
    { key: 'handoff', label: fa ? 'سپردن گفتگو به شما' : 'Hand chats to you', sub: fa ? 'وقتی جواب را نمی‌داند' : 'When it does not know the answer', state: 'always', href: settings },
    sw('contact', agent.requireCustomerInfo, ['گرفتن نام و شماره', 'Ask for name and number'], ['اول گفتگو نام و شماره می‌پرسد', 'Asks at the start of a chat'], ['مشتری ناشناس می‌ماند', 'Customers stay anonymous'], settings, true),
    sw('voice', agent.voiceInputEnabled, ['شنیدن پیام صوتی', 'Listen to voice notes'], ['ویس مشتری را می‌فهمد', 'Understands voice notes'], ['به ویس جواب نمی‌دهد', 'Does not answer voice notes'], settings),
    sw('image', agent.imageInputEnabled, ['دیدن عکس', 'See photos'], ['عکسی که مشتری می‌فرستد را می‌بیند', 'Looks at photos customers send'], ['عکس مشتری را نمی‌بیند', 'Cannot see customer photos'], settings, true),
  )
  return items
}

function LowerSkeleton() {
  return (
    <div aria-hidden className="grid gap-4 max-lg:order-4 lg:grid-cols-12">
      <DashboardPanelSkeleton rows={3} className="lg:col-span-5" />
      <DashboardPanelSkeleton delay={-110} rows={2} className="lg:col-span-4" />
      <DashboardPanelSkeleton delay={-220} chartHeight={150} className="lg:col-span-3" />
      <DashboardPanelSkeleton delay={-130} chartHeight={190} className="lg:col-span-7" />
      <DashboardPanelSkeleton delay={-240} rows={4} className="lg:col-span-5" />
    </div>
  )
}

function percentDelta(current: number, previous: number): number | null {
  if (previous === 0) return current === 0 ? 0 : null
  return Math.round(((current - previous) / previous) * 100)
}
