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
import { pluginSupportsCheckout } from '@/lib/commerce/checkout-link'
import { workspaceCapabilities } from '@/lib/verticals/profile'
import { conversationsDailyByWorkspace } from '@/lib/dashboard/charts'
import { dashboardTitle } from '@/lib/dashboard/page-title'
import {
  clock,
  dayClock,
  dayMonth,
  loadFeed,
  loadHeroProducts,
  loadLatestWidgetMessageAt,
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
  type OverviewLang,
} from '@/lib/dashboard/overview'
import { channelLabel } from '@/components/crm/channel-badge'
import {
  DashboardCompletionChecklist,
  SetupGapsCard,
  type DashboardChecklistFacts,
  type SetupGap,
} from '@/components/dashboard/completion-checklist'
import { OverviewLowerSkeleton } from '@/components/dashboard/dashboard-skeletons'
import { OverviewHeader, type OverviewRange, type SentencePart } from '@/components/dashboard/overview/header'
import { TodayChats } from '@/components/dashboard/overview/today-chats'
import { loadTodayFaces } from '@/lib/dashboard/today-faces'
import { OverviewHero } from '@/components/dashboard/overview/hero'
import { OverviewWaiting, type WaitingRow } from '@/components/dashboard/overview/waiting'
import { KpiStrip, type Kpi } from '@/components/dashboard/overview/kpi-strip'
import { ReceivingCards, type IdleCard } from '@/components/dashboard/overview/receiving-cards'
import { TrendCard, type TrendMark } from '@/components/dashboard/overview/trend-card'
import { Connections } from '@/components/dashboard/overview/connections'
import type { FeedItem } from '@/components/dashboard/overview/activity-feed'
import { Permissions, type Permission } from '@/components/dashboard/overview/permissions'
import { handoffContactRequired, type PromptConfig } from '@/lib/ai/prompt-builder'
import { cn } from '@/lib/utils'
import { LiveRefreshProbe } from '@/components/crm/live-arrivals'
import { pageLiveVersion } from '@/lib/live/page-version'

export const generateMetadata = dashboardTitle('نمای کلی', 'Overview')

const DAY_MS = 86_400_000

/*
 * The overview (redesign «نمای کلی جدید»). Phones get their own order:
 * the rows below are `display: contents` under lg and every block carries
 * its place in the phone column (`max-lg:order-*`).
 */
export default async function OverviewPage(props: { searchParams: Promise<{ range?: string }> }) {
  const rangeParam = (await props.searchParams).range
  const range: OverviewRange = rangeParam === 'w' ? 'w' : rangeParam === 'm' ? 'm' : 'd'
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
    [activeAgentChannels, chatLinks],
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
    ]),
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

  const activeChannels = activeAgentChannels + chatLinks
  const capabilities = workspaceCapabilities(workspace)
  const focus = pickFocus(capabilities, workspace.businessType)
  const [stageModules, commerce, pulse, heroProducts, enrollments, chats, feed] = await Promise.all([
    loadStageModules({ workspaceId, capabilities, businessType: workspace.businessType, gatewayLive: Boolean(gatewayWeek), now }),
    loadCommerceAttention(workspaceId),
    loadOverviewPulse(workspaceId, focus, now),
    focus === 'products' ? loadHeroProducts(workspaceId, lang) : Promise.resolve(null),
    capabilities.includes('courses') ? loadPendingEnrollments(workspaceId) : Promise.resolve(null),
    // Chat-first businesses get them as the hero; the others under an empty hero.
    loadRecentChats(workspaceId, lang, 5),
    // «چه گذشت» now sits inside the hero, so it loads with the top of the page.
    loadFeed({ workspaceId, capabilities, lang, now }),
  ])
  const todayStart = tehranDayStart(now)
  const feedItems: FeedItem[] = feed.map((event) => {
    const at = new Date(event.at)
    const day = at >= todayStart ? (fa ? 'امروز' : 'Today') : at >= tehranDayStart(now, -1) ? (fa ? 'دیروز' : 'Yesterday') : weekdayDate(at, lang)
    return { ...event, day, time: clock(at, lang) }
  })
  const saleLabel = focus === 'bookings' ? (fa ? 'نوبت' : 'Bookings') : focus === 'courses' ? (fa ? 'ثبت‌نام' : 'Sign-ups') : (fa ? 'فروش' : 'Sales')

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

  // ── The header's period (امروز / هفته / ماه) for the numbers in the strip.
  const rangeStart = range === 'd' ? tehranDayStart(now) : new Date(now.getTime() - (range === 'w' ? 7 : 30) * DAY_MS)
  const rangeSpan = now.getTime() - rangeStart.getTime()
  const prevStart = new Date(rangeStart.getTime() - (range === 'd' ? DAY_MS : rangeSpan))
  const prevEnd = range === 'd' ? new Date(now.getTime() - DAY_MS) : rangeStart
  const [rangeCount, prevCount, rangeResolved, todayFaces] = await Promise.all([
    prisma.conversation.count({ where: { workspaceId, createdAt: { gte: rangeStart } } }),
    prisma.conversation.count({ where: { workspaceId, createdAt: { gte: prevStart, lt: prevEnd } } }),
    prisma.conversation.count({ where: { workspaceId, status: 'RESOLVED', OR: [{ resolvedReason: null }, { resolvedReason: { not: 'IDLE' } }], createdAt: { gte: rangeStart } } }),
    loadTodayFaces(workspaceId, now),
  ])
  const rangeRate = rangeCount > 0 ? Math.round((rangeResolved / rangeCount) * 100) : null
  const tehranHour = Number(new Intl.DateTimeFormat('en-US', { hour: 'numeric', hourCycle: 'h23', timeZone: 'Asia/Tehran' }).format(now))
  const greeting = fa
    ? tehranHour < 5 ? 'شب بخیر' : tehranHour < 12 ? 'صبح بخیر' : tehranHour < 17 ? 'ظهر بخیر' : tehranHour < 21 ? 'عصر بخیر' : 'شب بخیر'
    : tehranHour < 5 ? 'Good night' : tehranHour < 12 ? 'Good morning' : tehranHour < 17 ? 'Good afternoon' : tehranHour < 21 ? 'Good evening' : 'Good night'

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
  const todayDelta = range === 'd' ? percentDelta(pulse.today, pulse.yesterdaySoFar) : percentDelta(rangeCount, prevCount)
  const sales7 = stageModules.store?.orders7.toman ?? gatewayWeek?.amount ?? 0
  const thirdKpi: Kpi = focus === 'bookings'
    ? { href: '/appointments', label: fa ? 'نوبت‌های این هفته' : 'Bookings this week', value: nf.format(pulse.week?.total ?? 0), count: pulse.week?.total ?? 0, note: pulse.week?.byAgent ? (fa ? `${nf.format(pulse.week.byAgent)} را ایجنت گرفت` : `${pulse.week.byAgent} by the agent`) : undefined }
    : focus === 'products'
      ? { href: '/products/orders', label: fa ? 'فروش ۷ روز' : 'Sales, 7 days', value: tomanShort(sales7, lang), note: fa ? 'تومان' : 'toman' }
      : focus === 'courses'
        ? { href: '/courses', label: fa ? 'ثبت‌نام این هفته' : 'Sign-ups this week', value: nf.format(pulse.week?.total ?? 0), count: pulse.week?.total ?? 0, note: pulse.week?.byAgent ? (fa ? `${nf.format(pulse.week.byAgent)} را ایجنت گرفت` : `${pulse.week.byAgent} by the agent`) : undefined }
        : { href: '/contacts', label: fa ? 'مشتری تازه در ۷ روز' : 'New customers, 7d', value: nf.format(contacts7d), count: contacts7d }
  const kpis: Kpi[] = [
    {
      href: '/conversations',
      label: range === 'd' ? (fa ? 'گفتگوهای امروز' : 'Chats today') : range === 'w' ? (fa ? 'گفتگوهای ۷ روز' : 'Chats, 7 days') : (fa ? 'گفتگوهای ۳۰ روز' : 'Chats, 30 days'),
      value: nf.format(range === 'd' ? pulse.today : rangeCount),
      count: range === 'd' ? pulse.today : rangeCount,
      delta: todayDelta === null ? undefined : { value: todayDelta, text: `${nf.format(Math.abs(todayDelta))}${fa ? '٪' : '%'}`, hint: range === 'd' ? (fa ? 'نسبت به دیروز تا همین ساعت' : 'vs yesterday at this hour') : (fa ? 'نسبت به بازهٔ قبل' : 'vs the period before') },
    },
    {
      href: '/conversations?status=RESOLVED',
      label: fa ? 'بسته‌شده بدون شما' : 'Closed without you',
      value: (range === 'w' ? autoRate : rangeRate) === null ? '—' : `${nf.format((range === 'w' ? autoRate : rangeRate)!)}${fa ? '٪' : '%'}`,
      note: (range === 'w' ? resolved7d : rangeResolved) ? (fa ? `${nf.format(range === 'w' ? resolved7d : rangeResolved)} گفتگو` : `${range === 'w' ? resolved7d : rangeResolved} chats`) : undefined,
    },
    thirdKpi,
  ]

  const showChecklist = !workspace.dashboardChecklistDismissedAt && !checklistCompleted
  const waitingFirst = waiting.length > 0
  return (
    <div className="mx-auto flex w-full max-w-[1240px] flex-col gap-3.5 lg:gap-4">
      <LiveRefreshProbe resource="overview" initialVersion={await pageLiveVersion('overview', workspaceId)} intervalMs={10_000} />
      <OverviewHeader
        lang={lang}
        date={weekdayDate(now, lang)}
        sentence={sentence}
        greeting={greeting}
        range={range}
        agentHref={primaryAgent ? `/agents/${primaryAgent.id}` : undefined}
      />
      {/* OV-A2: the title and today's sentence first; setup is one slim row under them. */}
      {showChecklist ? <DashboardCompletionChecklist locale={lang} facts={checklistFacts} /> : <SetupGapsCard locale={lang} gaps={setupGaps} />}

      <Row className="lg:items-stretch">
        {/* OV-B2 / OV-E2: while someone waits for the owner, «منتظر شما» comes
            first — on phones above the main card, on desktop in the first
            (right-hand) column. Once it is empty the main card leads again. */}
        {waitingFirst ? (
          <>
        <Slot className={cn('flex flex-col gap-3.5 lg:col-span-4 lg:self-start lg:gap-4', waitingFirst ? 'max-lg:order-1' : 'max-lg:order-2')}>
          <TodayChats lang={lang} today={pulse.today} yesterdaySoFar={pulse.yesterdaySoFar} talkingNow={pulse.talkingNow} faces={todayFaces} />
          <OverviewWaiting
            lang={lang}
            rows={waiting}
            talkingNow={pulse.talkingNow}
            idle={{ href: '/conversations', label: fa ? `دیدن گفتگوهای امروز (${nf.format(pulse.today)})` : `See today’s chats (${pulse.today})` }}
          />
        </Slot>
        <Slot className={cn('lg:col-span-8 [&>*]:h-full', waitingFirst ? 'max-lg:order-2' : 'max-lg:order-1')}>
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
            // Chat-first businesses already list their chats in the hero; elsewhere
            // «چه گذشت» follows the rows, and is left out when nothing happened.
            recent={focus !== 'chats' && feedItems.length ? { items: feedItems, saleLabel } : null}
          />
        </Slot>
          </>
        ) : (
          <>
        <Slot className={cn('lg:col-span-8 [&>*]:h-full', waitingFirst ? 'max-lg:order-2' : 'max-lg:order-1')}>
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
            // Chat-first businesses already list their chats in the hero; elsewhere
            // «چه گذشت» follows the rows, and is left out when nothing happened.
            recent={focus !== 'chats' && feedItems.length ? { items: feedItems, saleLabel } : null}
          />
        </Slot>
        <Slot className={cn('flex flex-col gap-3.5 lg:col-span-4 lg:self-start lg:gap-4', waitingFirst ? 'max-lg:order-1' : 'max-lg:order-2')}>
          <TodayChats lang={lang} today={pulse.today} yesterdaySoFar={pulse.yesterdaySoFar} talkingNow={pulse.talkingNow} faces={todayFaces} />
          <OverviewWaiting
            lang={lang}
            rows={waiting}
            talkingNow={pulse.talkingNow}
            idle={{ href: '/conversations', label: fa ? `دیدن گفتگوهای امروز (${nf.format(pulse.today)})` : `See today’s chats (${pulse.today})` }}
          />
        </Slot>
          </>
        )}
      </Row>

      <div className="max-lg:order-3">
        <KpiStrip items={kpis} label={fa ? 'شاخص‌های اصلی' : 'Key numbers'} locale={fa ? 'fa-IR' : 'en-US'} />
      </div>

      <Suspense fallback={<LowerSkeleton />}>
        <OverviewLower
          workspaceId={workspaceId}
          data={loadLowerData({
            workspaceId,
            gatewayLive: Boolean(gatewayWeek),
            cardsLive: Boolean(gatewayWeek?.cards.length),
            widgetAgentIds: channels.filter((channel) => channel.type === 'WEB_WIDGET').map((channel) => channel.agentId),
          })}
          lang={lang}
          now={now}
          gatewayWeek={gatewayWeek}
          stageModules={stageModules}
          channels={channels}
          chatLinks={chatLinks}
          agentId={primaryAgent?.id}
          agentHref={agentBaseHref}
          permissions={primaryAgent ? permissionsFor({
            agent: primaryAgent,
            lang,
            hasSales: capabilities.includes('products'),
            hasProducts: activeProducts > 0,
            store: stageModules.store,
            gatewayReady: gatewayWeek ? gatewayWeek.cards.length > 0 : null,
            reminders: capabilities.includes('bookings') ? workspace.bookingRemindersEnabled : null,
          }) : []}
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
function loadLowerData(params: { workspaceId: string; gatewayLive: boolean; cardsLive: boolean; widgetAgentIds: string[] }) {
  const { workspaceId } = params
  return Promise.all([
    conversationsDailyByWorkspace(workspaceId, 30).catch(() => ({ series: Array.from({ length: 30 }, () => 0), total: 0 })),
    params.gatewayLive
      ? prisma.payDevice.findMany({ where: { workspaceId, active: true }, orderBy: { createdAt: 'asc' }, select: { id: true, name: true, lastSmsAt: true } })
        .then((rows) => rows.map((row) => ({ id: row.id, name: row.name, lastSmsAt: row.lastSmsAt?.toISOString() ?? null })))
        .catch(() => [])
      : Promise.resolve(null),
    // The greyed card shown while the gateway is off: the workspace's own first card when it has one.
    params.cardsLive
      ? Promise.resolve(null)
      : prisma.payCard.findFirst({ where: { workspaceId, deletedAt: null }, orderBy: { sortOrder: 'asc' }, select: { bankKey: true, bin: true, last4: true, holderName: true } })
        .then((card): IdleCard | null => card ? { bankKey: card.bankKey, pan: `${card.bin.slice(0, 4)} ${card.bin.slice(4)}•• •••• ${card.last4}`, holder: card.holderName } : null)
        .catch(() => null),
    loadLatestWidgetMessageAt(workspaceId, params.widgetAgentIds),
  ])
}

async function OverviewLower({
  workspaceId,
  data,
  lang,
  now,
  gatewayWeek,
  stageModules,
  channels,
  chatLinks,
  agentId,
  agentHref,
  permissions,
}: {
  workspaceId: string
  data: ReturnType<typeof loadLowerData>
  lang: OverviewLang
  now: Date
  gatewayWeek: GatewayWeek | null
  stageModules: StageModules
  channels: OverviewChannel[]
  chatLinks: number
  agentId?: string
  agentHref: string
  permissions: Permission[]
}) {
  const [[trend, devices, idleCard, lastWidgetMessageAt], shareGroups] = await Promise.all([
    data,
    prisma.conversation.groupBy({ by: ['channel'], where: { workspaceId: workspaceId, lastMessageAt: { gte: tehranDayStart(now) } }, _count: { _all: true } }).catch(() => []),
  ])
  const share = shareGroups.map((group) => ({ type: group.channel as OverviewChannel['type'], count: group._count._all }))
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

  const cards = gatewayWeek?.cards ?? []

  return (
    <>
      {/* The card as it is, with the agent's permissions in the room beside it. */}
      <section className="flex gap-4 max-lg:contents">
        <div className="flex shrink-0 flex-col justify-center max-lg:order-4 lg:w-[300px]">
          <ReceivingCards lang={lang} cards={cards} idle={idleCard} />
        </div>
        {agentId && permissions.length ? (
          <Slot className="flex-1 max-lg:order-5">
            <Permissions key={agentId} lang={lang} items={permissions} agentId={agentId} agentHref={agentHref} />
          </Slot>
        ) : null}
      </section>

      <Row className="lg:items-stretch">
        <Slot className="max-lg:order-7 lg:col-span-7 [&>*]:h-full">
          <TrendCard lang={lang} series={trend.series} labels={labels} marks={marks} />
        </Slot>
        <Slot className="max-lg:order-6 lg:col-span-5">
          <Connections
            lang={lang}
            now={now}
            channels={channels}
            lastWidgetMessageAt={lastWidgetMessageAt}
            chatLinks={chatLinks}
            store={stageModules.store}
            devices={devices}
            connectHref={`${agentHref}/channels`}
            share={share}
          />
        </Slot>
      </Row>
    </>
  )
}

function permissionsFor({
  agent,
  lang,
  hasSales,
  hasProducts,
  store,
  gatewayReady,
  reminders,
}: {
  agent: {
    productAccessEnabled: boolean
    orderTrackingEnabled: boolean
    orderCaptureEnabled: boolean
    restockAlertsEnabled: boolean
    payLinkEnabled: boolean
    cardPayEnabled: boolean
    voiceInputEnabled: boolean
    imageInputEnabled: boolean
    requireCustomerInfo: boolean
    promptConfig: unknown
  }
  lang: OverviewLang
  hasSales: boolean
  hasProducts: boolean
  store: StageModules['store']
  gatewayReady: boolean | null
  reminders: boolean | null
}): Permission[] {
  const fa = lang === 'fa'
  const permission = (key: Permission['key'], enabled: boolean, label: [string, string], onSub: [string, string], offSub: [string, string], optional = false): Permission => ({
    key,
    label: fa ? label[0] : label[1],
    sub: (enabled ? onSub : offSub)[fa ? 0 : 1],
    enabled,
    optional,
  })
  const paymentBlockedReason = hasProducts && agent.productAccessEnabled && agent.orderCaptureEnabled
    ? undefined
    : fa ? 'اول دسترسی به محصولات و ثبت سفارش را فعال کنید.' : 'Enable product access and order taking first.'
  const items: Permission[] = []
  if (hasSales) {
    items.push(
      permission('productAccessEnabled', agent.productAccessEnabled, ['دیدن محصولات', 'See products'], ['قیمت و موجودی را می‌گوید', 'Shares prices and stock'], ['ایجنت به کاتالوگ دسترسی ندارد', 'The agent has no catalog access']),
      permission('orderTrackingEnabled', agent.orderTrackingEnabled, ['پیگیری سفارش', 'Order tracking'], ['وضعیت و کد رهگیری را می‌دهد', 'Shares order status and tracking codes'], ['مشتری باید از خودتان بپرسد', 'Customers must ask you']),
      permission('orderCaptureEnabled', agent.orderCaptureEnabled, ['ثبت سفارش در گفتگو', 'Take orders in chat'], ['سبد خرید مشتری را می‌سازد', 'Builds the customer’s cart'], ['ایجنت سفارش ثبت نمی‌کند', 'The agent does not take orders']),
      permission('restockAlertsEnabled', agent.restockAlertsEnabled, ['خبرم کن وقتی موجود شد', 'Back-in-stock alerts'], ['برای کالای ناموجود شماره می‌گیرد', 'Takes a number for sold-out items'], ['فقط می‌گوید ناموجود است', 'Only says it is sold out']),
    )
    if (store?.source === 'woo') {
      items.push({
        ...permission('payLinkEnabled', agent.payLinkEnabled, ['لینک پرداخت سایت', 'Site payment link'], ['لینک پرداخت سفارش را می‌فرستد', 'Sends the order’s payment link'], ['پرداخت سفارش در سایت را پیشنهاد نمی‌دهد', 'Does not offer payment on the site'], true),
        enableBlockedReason: paymentBlockedReason ?? (pluginSupportsCheckout(store.plugin) ? undefined : fa ? 'افزونهٔ ویجنت در سایت را به‌روز کنید.' : 'Update the Vigent plugin on your site.'),
      })
    }
  }
  if (gatewayReady !== null) {
    items.push({
      ...permission('cardPayEnabled', agent.cardPayEnabled, ['پرداخت کارت‌به‌کارت در گفتگو', 'Card transfer in chat'], ['شماره کارت و مبلغ را به مشتری می‌دهد', 'Shares the card number and amount'], ['کارت‌به‌کارت را در گفتگو پیشنهاد نمی‌دهد', 'Does not offer card transfer in chat'], true),
      enableBlockedReason: paymentBlockedReason ?? (gatewayReady ? undefined : fa ? 'اول یک کارت دریافت فعال کنید.' : 'Activate a receiving card first.'),
    })
  }
  if (reminders !== null) {
    items.push(permission('remindersEnabled', reminders, ['یادآور نوبت', 'Booking reminders'], ['پیش از نوبت به مشتری پیام می‌دهد', 'Messages customers before their booking'], ['مشتری یادآوری نمی‌گیرد', 'Customers get no reminder']))
  }
  items.push(
    permission('requireCustomerInfo', agent.requireCustomerInfo, ['گرفتن نام و شماره', 'Ask for name and number'], ['پیش از گفتگو نام و شماره می‌گیرد', 'Asks before the chat starts'], ['وارد کردن نام و شماره اجباری نیست', 'Name and number are optional'], true),
    permission('requireHandoffContact', handoffContactRequired(agent.promptConfig as PromptConfig | null), ['نام و شماره پیش از ارجاع', 'Contact before handover'], ['پیش از سپردن گفتگو به شما نام و شماره می‌گیرد', 'Gets a name and number before handing the chat to you'], ['گفتگو همان لحظه به شما سپرده می‌شود', 'Hands the chat to you right away']),
    permission('voiceInputEnabled', agent.voiceInputEnabled, ['شنیدن پیام صوتی', 'Listen to voice notes'], ['پیام صوتی مشتری را می‌فهمد', 'Understands voice notes'], ['ایجنت پیام صوتی را پردازش نمی‌کند', 'The agent does not process voice notes']),
    permission('imageInputEnabled', agent.imageInputEnabled, ['دیدن عکس', 'See photos'], ['عکس مشتری را بررسی می‌کند', 'Looks at photos customers send'], ['ایجنت عکس مشتری را بررسی نمی‌کند', 'The agent does not process customer photos'], true),
  )
  return items
}

function LowerSkeleton() {
  return <OverviewLowerSkeleton className="max-lg:order-4" />
}

function percentDelta(current: number, previous: number): number | null {
  if (previous === 0) return current === 0 ? 0 : null
  return Math.round(((current - previous) / previous) * 100)
}
