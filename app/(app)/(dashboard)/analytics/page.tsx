import Link from 'next/link'
import { getLocale } from 'next-intl/server'
import {
  ArrowLeft,
  ArrowRight,
  BarChart3,
  CheckCircle2,
  Clock,
  MessagesSquare,
  Sparkles,
  Star,
  Zap,
} from 'lucide-react'
import { requireUser } from '@/lib/session'
import { prisma } from '@/lib/prisma'
import { DashboardPanel } from '@/components/dashboard/panel'
import { PageHeader } from '@/components/dashboard/page-header'
import { FilterChips } from '@/components/ui/filter-chips'
import { StatsCard } from '@/components/dashboard/stats-card'
import { ConversationChart, ChannelDonut } from '@/components/dashboard/charts/lazy'
import { satisfactionBucket } from '@/lib/ai/turn-signal'
import { topicLabel } from '@/lib/conversations/topic-labels'
import type { TrendPoint } from '@/components/dashboard/charts/conversation-chart'
import { channelLabel } from '@/components/crm/channel-badge'
import { cn } from '@/lib/utils'
import { dashboardTitle } from '@/lib/dashboard/page-title'
import { weeklyQuality } from '@/lib/analytics/quality'
import { progressStyle } from '@/lib/motion'

export const generateMetadata = dashboardTitle('تحلیل‌ها', 'Analytics')

/** OV-D2: the period is picked on the page and kept in its address (?days=). */
const RANGES = [7, 30, 90] as const
type Range = (typeof RANGES)[number]

function daysAgo(n: number) {
  const d = new Date()
  d.setHours(0, 0, 0, 0)
  d.setDate(d.getDate() - n)
  return d
}

function nfFa(n: number, fa: boolean) {
  return n.toLocaleString(fa ? 'fa-IR' : 'en-US')
}

export default async function AnalyticsPage({ searchParams }: { searchParams: Promise<{ days?: string }> }) {
  const requested = Number((await searchParams).days)
  const TREND_DAYS: Range = RANGES.includes(requested as Range) ? (requested as Range) : 30
  const user = await requireUser()
  const locale = await getLocale()
  const lang: 'fa' | 'en' = locale === 'en' ? 'en' : 'fa'
  const fa = lang === 'fa'
  const workspaceId = user.workspaceId

  const since = daysAgo(TREND_DAYS)
  const prevSince = daysAgo(TREND_DAYS * 2)

  const [
    workspace,
    totalConversations,
    resolvedConversations,
    handedOff,
    openConversations,
    prevPeriodConversations,
    channelCounts,
    agentStats,
    trendRows,
    assistantMsgCount,
    csatRows,
    idleClosed,
    quality,
  ] = await Promise.all([
    prisma.workspace.findUniqueOrThrow({
      where: { id: workspaceId },
      select: { name: true, businessType: true, createdAt: true },
    }),
    prisma.conversation.count({ where: { workspaceId, createdAt: { gte: since } } }),
    // Silence-closed chats (24 h idle) are not outcomes; they are counted apart.
    prisma.conversation.count({ where: { workspaceId, status: 'RESOLVED', OR: [{ resolvedReason: null }, { resolvedReason: { not: 'IDLE' } }], createdAt: { gte: since } } }),
    prisma.conversation.count({ where: { workspaceId, status: 'HANDED_OFF', createdAt: { gte: since } } }),
    prisma.conversation.count({ where: { workspaceId, status: 'OPEN' } }),
    prisma.conversation.count({ where: { workspaceId, createdAt: { gte: prevSince, lt: since } } }),
    prisma.conversation.groupBy({
      by: ['channel'],
      where: { workspaceId, createdAt: { gte: since } },
      _count: { _all: true },
      orderBy: { _count: { channel: 'desc' } },
    }),
    prisma.agent.findMany({
      where: { workspaceId },
      select: {
        id: true,
        name: true,
        roleTemplate: true,
        _count: { select: { conversations: { where: { createdAt: { gte: since }, deletedAt: null } } } },
      },
      orderBy: { conversations: { _count: 'desc' } },
      take: 6,
    }),
    prisma.conversation.findMany({
      where: { workspaceId, createdAt: { gte: since } },
      select: { createdAt: true, status: true },
      orderBy: { createdAt: 'asc' },
    }),
    prisma.message.aggregate({
      where: {
        conversation: { workspaceId, isPlayground: false },
        role: 'ASSISTANT',
        createdAt: { gte: since },
      },
      _count: { _all: true },
    }),
    // Satisfaction is read from the conversations themselves (see
    // lib/ai/turn-signal.ts) — customers are never asked to rate.
    prisma.conversationSalesInsight.findMany({
      where: {
        workspaceId,
        satisfaction: { not: null },
        conversation: { lastMessageAt: { gte: since }, deletedAt: null },
      },
      select: { satisfaction: true, topics: true },
      // Empty until the satisfaction migration is applied.
    }).catch(() => [] as Array<{ satisfaction: number | null; topics: string[] }>),
    prisma.conversation.count({ where: { workspaceId, status: 'RESOLVED', resolvedReason: 'IDLE', createdAt: { gte: since } } }),
    weeklyQuality(workspaceId, TREND_DAYS).catch(() => null),
  ])

  const resolveRate = totalConversations > 0 ? Math.round((resolvedConversations / totalConversations) * 100) : 0
  const delta = prevPeriodConversations > 0 ? Math.round(((totalConversations - prevPeriodConversations) / prevPeriodConversations) * 100) : null

  // Build 30-day trend
  const dayMap = new Map<string, { total: number; resolved: number; handoff: number }>()
  for (let i = TREND_DAYS - 1; i >= 0; i--) {
    const d = daysAgo(i)
    const key = d.toISOString().slice(0, 10)
    dayMap.set(key, { total: 0, resolved: 0, handoff: 0 })
  }
  for (const row of trendRows) {
    const key = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tehran' }).format(row.createdAt)
    const bucket = dayMap.get(key)
    if (bucket) {
      bucket.total += 1
      if (row.status === 'RESOLVED') bucket.resolved += 1
      if (row.status === 'HANDED_OFF') bucket.handoff += 1
    }
  }
  const trend: TrendPoint[] = Array.from(dayMap.values()).map((b, i) => ({
    label: `${i + 1}`,
    value: b.total,
    resolved: b.resolved,
    handoff: b.handoff,
  }))

  const channelData = channelCounts.map((c) => ({
    label: channelLabel(c.channel, locale),
    value: c._count._all,
  }))

  const avgMsgsPerConv = totalConversations > 0 ? Math.round((assistantMsgCount._count._all / totalConversations) * 10) / 10 : null
  const csat = { satisfied: 0, neutral: 0, dissatisfied: 0 }
  const topicCounts = new Map<string, number>()
  for (const row of csatRows) {
    if (row.satisfaction === null) continue
    csat[satisfactionBucket(row.satisfaction)] += 1
    for (const topic of row.topics) topicCounts.set(topic, (topicCounts.get(topic) ?? 0) + 1)
  }
  const csatCount = csat.satisfied + csat.neutral + csat.dissatisfied
  // The headline is the classic CSAT ratio: of the customers who showed how
  // they felt, how many left satisfied. Neutral threads are neither counted
  // nor shown.
  const csatDecided = csat.satisfied + csat.dissatisfied
  const csatPct = csatDecided > 0 ? Math.round((csat.satisfied / csatDecided) * 100) : null
  const topTopics = Array.from(topicCounts.entries()).sort((a, b) => b[1] - a[1]).slice(0, 4)
  const pctSign = fa ? '٪' : '%'

  const Arrow = fa ? ArrowLeft : ArrowRight

  const kpis = [
    {
      icon: MessagesSquare,
      label: fa ? `گفتگو در ${nfFa(TREND_DAYS, fa)} روز` : `Conversations, ${TREND_DAYS}d`,
      value: nfFa(totalConversations, fa),
      hint: delta === null ? (fa ? 'شروع اندازه‌گیری' : 'just started') : `${delta > 0 ? '+' : ''}${nfFa(delta, fa)}${fa ? '٪' : '%'} ${fa ? 'نسبت به ماه قبل' : 'vs last month'}`,
      tone: 'default' as const,
    },
    {
      icon: CheckCircle2,
      label: fa ? 'نرخ حل گفتگو' : 'Resolution rate',
      value: `${nfFa(resolveRate, fa)}${fa ? '٪' : '%'}`,
      hint: fa
        ? `${nfFa(resolvedConversations, fa)} از ${nfFa(totalConversations, fa)}${idleClosed ? ` · ${nfFa(idleClosed, fa)} بسته با سکوت` : ''}`
        : `${nfFa(resolvedConversations, fa)} of ${nfFa(totalConversations, fa)}${idleClosed ? ` · ${nfFa(idleClosed, fa)} closed by silence` : ''}`,
      tone: 'success' as const,
    },
    {
      icon: Clock,
      label: fa ? 'پیام در هر گفتگو' : 'Msgs per convo',
      value: avgMsgsPerConv !== null ? `${nfFa(avgMsgsPerConv, fa)}` : null,
      hint: fa ? 'میانگین پاسخ‌های ایجنت' : 'avg agent replies',
      tone: 'default' as const,
    },
    {
      icon: Star,
      label: fa ? 'رضایت مشتری' : 'CSAT',
      value: csatPct !== null ? `${nfFa(csatPct, fa)}${pctSign}` : null,
      hint: fa ? `از ${nfFa(csatDecided, fa)} گفتگو` : `from ${nfFa(csatDecided, fa)} conversations`,
      tone: 'success' as const,
    },
  ]

  return (
    <div className="mx-auto max-w-none space-y-5">
      <PageHeader
        icon={BarChart3}
        title={fa ? 'تحلیل گفتگوها' : 'Conversation analytics'}
        subtitle={fa ? `${nfFa(TREND_DAYS, fa)} روز گذشته · ${workspace.name}` : `Last ${TREND_DAYS} days · ${workspace.name}`}
      />

      {/* OV-D2: one small control for the period, sticking under the header;
          every number on the page (the quality card too) follows it. */}
      <div className="sticky-under-header z-20 -mx-1 bg-[var(--bg-base)] px-1 py-1">
        <FilterChips
          label={fa ? 'بازهٔ زمانی' : 'Period'}
          active={String(TREND_DAYS)}
          items={RANGES.map((days) => ({ key: String(days), href: days === 30 ? '/analytics' : `/analytics?days=${days}`, label: fa ? `${nfFa(days, fa)} روز` : `${days} days` }))}
        />
      </div>

      {/* C-6: the one number to follow every week. */}
      {quality ? (
        <section aria-labelledby="quality-title" className="spatial-surface flex flex-wrap items-center gap-x-6 gap-y-3 rounded-card p-5 sm:p-6">
          <div className="min-w-0 flex-1 basis-[18rem]">
            <h2 id="quality-title" className="text-[14px] font-bold text-[var(--text-secondary)]">{fa ? `کیفیت گفتگوها در ${nfFa(TREND_DAYS, fa)} روز اخیر` : `Conversation quality, last ${TREND_DAYS} days`}</h2>
            <p className="mt-1 text-[13px] leading-6 text-[var(--text-muted)]">
              {fa
                ? 'سهم گفتگوهایی که بدون نیاز به شما و بدون نارضایتی مشتری تمام شد.'
                : 'Share of conversations that ended without needing you and without an unhappy customer.'}
              {quality.current.total > 0 ? (
                <span className="block text-[12px] text-[var(--text-hint)]">
                  {fa
                    ? `رضایت در ${nfFa(quality.current.scored, fa)} گفتگو از روی خود پیام‌ها سنجیده شد؛ بقیه فقط از نظر سپردن به شما شمرده شده‌اند.`
                    : `Satisfaction was read from ${nfFa(quality.current.scored, fa)} conversations; the rest count only by whether they needed you.`}
                </span>
              ) : null}
            </p>
          </div>
          <div className="flex items-end gap-4">
            <p className="text-[40px] font-bold leading-none tabular-nums text-[var(--text-primary)]">
              {quality.current.pct === null ? '—' : `${nfFa(quality.current.pct, fa)}${fa ? '٪' : '%'}`}
            </p>
            <div className="pb-1 text-[13px] leading-5 text-[var(--text-muted)]">
              <p>{quality.current.total ? (fa ? `${nfFa(quality.current.clean, fa)} از ${nfFa(quality.current.total, fa)} گفتگو` : `${nfFa(quality.current.clean, fa)} of ${nfFa(quality.current.total, fa)} conversations`) : (fa ? 'در این بازه هنوز گفتگویی نبوده' : 'No conversations in this period yet')}</p>
              {quality.current.pct !== null && quality.previous.pct !== null ? (
                <p className={cn('font-semibold', quality.current.pct >= quality.previous.pct ? 'text-[var(--ok-ink,#047857)]' : 'text-amber-800')}>
                  {quality.current.pct === quality.previous.pct
                    ? (fa ? 'مثل بازهٔ قبل' : 'Same as the period before')
                    : `${quality.current.pct > quality.previous.pct ? '+' : '−'}${nfFa(Math.abs(quality.current.pct - quality.previous.pct), fa)} ${fa ? `واحد نسبت به ${nfFa(TREND_DAYS, fa)} روز قبل از آن` : `points vs the ${TREND_DAYS} days before`}`}
                </p>
              ) : null}
            </div>
          </div>
        </section>
      ) : null}

      {/* KPI row */}
      <section className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        {kpis.map((kpi) => (
          <StatsCard
            key={kpi.label}
            label={kpi.label}
            value={kpi.value}
            icon={kpi.icon}
            hint={kpi.hint}
            emptyText={fa ? 'بدون داده' : 'No data'}
            tone={kpi.tone === 'success' ? 'signal' : 'default'}
          />
        ))}
      </section>

      {/* Main trend + channel donut */}
      <section className="grid gap-4 xl:grid-cols-[1.4fr_0.6fr]">
        <DashboardPanel
          title={fa ? `روند ${nfFa(TREND_DAYS, fa)} روزه گفتگوها` : `${TREND_DAYS}-day conversation trend`}
          subtitle={fa ? 'گفتگوهای روزانه به‌همراه حل‌شده و سپرده به شما' : 'Daily conversations, resolutions and handoffs'}
        >
          <ConversationChart
            data={trend}
            empty={{
              title: fa ? 'هنوز گفتگویی ثبت نشده' : 'No conversations yet',
              hint: fa ? 'با اولین گفتگو، روند همین‌جا رسم می‌شود.' : 'The trend is drawn here from the first conversation.',
              action: { href: '/integrations', label: fa ? 'افزودن اتصال' : 'Connect an app' },
            }}
          />
          <div className={cn('mt-3 flex flex-wrap items-center gap-4 text-[12px]', totalConversations === 0 && 'text-[var(--text-muted)]')}>
            <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-[var(--signal)]" />{fa ? 'کل گفتگوها' : 'Total'}</span>
            <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-[var(--text-primary)]" />{fa ? 'حل‌شده' : 'Resolved'}</span>
            <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-amber-600" />{fa ? 'سپرده به شما' : 'Handed off'}</span>
          </div>
        </DashboardPanel>

        <DashboardPanel
          title={fa ? 'سهم هر اتصال' : 'Channel distribution'}
          subtitle={fa ? 'بیشتر پیام‌ها از کدام اتصال می‌آید' : 'Where conversations come from'}
        >
          {channelData.length > 0 ? (
            <ChannelDonut data={channelData} />
          ) : (
            <div className="grid h-40 place-items-center px-3 text-center text-sm leading-6 text-[var(--text-muted)]">{fa ? 'سهم هر اتصال بعد از اولین گفتگوها اینجا دیده می‌شود.' : 'Each app’s share appears here after the first conversations.'}</div>
          )}
        </DashboardPanel>
      </section>

      {/* Agent performance + funnel */}
      <section className="grid gap-4 xl:grid-cols-[1fr_1fr]">
        <DashboardPanel
          title={fa ? 'عملکرد ایجنت‌ها' : 'Agent performance'}
          subtitle={fa ? `تعداد گفتگو و سهم هر ایجنت در ${nfFa(TREND_DAYS, fa)} روز` : `Conversations handled per agent, ${TREND_DAYS} days`}
        >
          {agentStats.length > 0 ? (
            <div className="divide-y divide-[var(--border-subtle)]">
              {agentStats.map((agent) => {
                const total = agentStats.reduce((s, a) => s + a._count.conversations, 0) || 1
                const share = Math.round((agent._count.conversations / total) * 100)
                return (
                  <div key={agent.id} className="flex items-center gap-3 py-2.5">
                    <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] text-xs font-semibold text-[var(--text-secondary)]">
                      <Sparkles className="h-4 w-4" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-xs font-semibold text-[var(--text-primary)]">{agent.name}</span>
                        <span className="shrink-0 text-[12px] text-[var(--text-muted)]">{nfFa(share, fa)}{fa ? '٪' : '%'}</span>
                      </div>
                      <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-[var(--bg-muted)]">
                        <div className="h-full rounded-full bg-[var(--text-primary)]" style={{ width: `${share}%` }} />
                      </div>
                    </div>
                    <span className="shrink-0 text-xs font-medium tabular-nums text-[var(--text-secondary)]">{nfFa(agent._count.conversations, fa)}</span>
                  </div>
                )
              })}
            </div>
          ) : (
            <div className="grid h-32 place-items-center text-sm text-[var(--text-muted)]">{fa ? 'ایجنتی ساخته نشده' : 'No agents yet'}</div>
          )}
        </DashboardPanel>

        <DashboardPanel
          title={fa ? 'قیف حل گفتگو' : 'Resolution funnel'}
          subtitle={fa ? 'از دریافت تا حل موفق' : 'From received to successfully resolved'}
        >
          <div className="space-y-3 py-2">
            {[
              { label: fa ? 'گفتگو دریافت شد' : 'Conversations received', value: totalConversations, color: 'bg-stone-300' },
              { label: fa ? 'ایجنت جواب داد' : 'Answered by agent', value: totalConversations - handedOff, color: 'bg-stone-500' },
              { label: fa ? 'حل شد' : 'Resolved', value: resolvedConversations, color: 'bg-[var(--text-primary)]' },
              { label: fa ? 'سپرده به شما' : 'Handed to you', value: handedOff, color: 'bg-amber-600' },
            ].map((step) => {
              const max = totalConversations || 1
              const pct = Math.round((step.value / max) * 100)
              return (
                <div key={step.label}>
                  <div className="mb-1 flex items-center justify-between text-xs">
                    <span className="text-[var(--text-secondary)]">{step.label}</span>
                    <span className="font-medium tabular-nums text-[var(--text-primary)]">{nfFa(step.value, fa)} · {nfFa(pct, fa)}{fa ? '٪' : '%'}</span>
                  </div>
                  <div className="h-7 overflow-hidden rounded-lg bg-[var(--bg-muted)]">
                    <div className={cn('progress-fill h-full rounded-lg', step.color)} style={progressStyle(pct)} />
                  </div>
                </div>
              )
            })}
          </div>
        </DashboardPanel>
      </section>

      {/* CSAT + open conversations */}
      <section className="grid gap-4 xl:grid-cols-[0.6fr_1fr]">
        <DashboardPanel
          title={fa ? 'رضایت مشتری' : 'Customer satisfaction'}
          subtitle={fa ? `از لحن و نتیجهٔ گفتگوهای ${nfFa(TREND_DAYS, fa)} روز اخیر` : `From the tone and outcome of the last ${TREND_DAYS} days of conversations`}
        >
          {csatCount > 0 ? (
            <div className="py-2">
              <div className="flex items-end justify-between gap-3">
                <p className="text-3xl font-bold tabular-nums text-[var(--text-primary)]">
                  {csatPct !== null ? `${nfFa(csatPct, fa)}${pctSign}` : '—'}
                </p>
                <p className="text-end text-xs leading-5 text-[var(--text-muted)]">
                  {csatPct !== null
                    ? (fa
                        ? `${nfFa(csat.satisfied, fa)} راضی از ${nfFa(csatDecided, fa)} گفتگو با نظر روشن`
                        : `${nfFa(csat.satisfied, fa)} satisfied of ${nfFa(csatDecided, fa)} with a clear view`)
                    : (fa ? 'هنوز هیچ مشتری نظر روشنی نشان نداده' : 'No customer has shown a clear view yet')}
                </p>
              </div>
              <div className="mt-3 flex h-2.5 overflow-hidden rounded-full bg-[var(--bg-muted)]" aria-hidden="true">
                {csatDecided > 0 && (
                  <>
                    <div className="h-full bg-emerald-500" style={{ width: `${(csat.satisfied / csatDecided) * 100}%` }} />
                    <div className="h-full bg-red-500" style={{ width: `${(csat.dissatisfied / csatDecided) * 100}%` }} />
                  </>
                )}
              </div>
              <dl className="mt-3 grid grid-cols-2 gap-2 text-center">
                {([
                  ['satisfied', fa ? 'راضی' : 'Satisfied', 'bg-emerald-500'],
                  ['dissatisfied', fa ? 'ناراضی' : 'Dissatisfied', 'bg-red-500'],
                ] as const).map(([key, label, dot]) => (
                  <div key={key} className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] px-2 py-2">
                    <dd className="text-lg font-bold tabular-nums text-[var(--text-primary)]">{nfFa(csat[key], fa)}</dd>
                    <dt className="mt-0.5 flex items-center justify-center gap-1.5 text-xs text-[var(--text-muted)]">
                      <span className={cn('h-1.5 w-1.5 rounded-full', dot)} aria-hidden="true" />
                      {label}
                    </dt>
                  </div>
                ))}
              </dl>
              {csat.dissatisfied > 0 && (
                <Link
                  href="/conversations?sales=DISSATISFIED"
                  className="ui-link mt-3 inline-flex items-center gap-1 text-xs font-semibold"
                >
                  {fa ? 'دیدن گفتگوهای ناراضی' : 'See dissatisfied conversations'}
                  <Arrow className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              )}
              {topTopics.length > 0 && (
                <p className="mt-3 border-t border-[var(--border-subtle)] pt-3 text-xs leading-6 text-[var(--text-secondary)]">
                  <span className="font-semibold">{fa ? 'بیشترین موضوع‌ها: ' : 'Top topics: '}</span>
                  {topTopics
                    .map(([topic, count]) => `${topicLabel(topic, lang)} (${nfFa(count, fa)})`)
                    .join(fa ? '، ' : ', ')}
                </p>
              )}
            </div>
          ) : (
            <div className="grid h-40 place-items-center px-2 text-center">
              <div>
                <p className="text-sm font-medium text-[var(--text-secondary)]">{fa ? 'هنوز گفتگویی تحلیل نشده' : 'No conversations analysed yet'}</p>
                <p className="mx-auto mt-1.5 max-w-xs text-xs leading-6 text-[var(--text-muted)]">
                  {fa
                    ? 'رضایت از خودِ گفتگوها خوانده می‌شود؛ لازم نیست مشتری امتیاز بدهد. با اولین گفتگوها همین‌جا دیده می‌شود.'
                    : 'Satisfaction is read from the conversations themselves; customers never have to rate. It appears here with the first conversations.'}
                </p>
              </div>
            </div>
          )}
        </DashboardPanel>

        <DashboardPanel
          title={fa ? 'وضعیت فعلی' : 'Current status'}
          subtitle={fa ? 'گفتگوهایی که همین حالا باز هستند' : 'Live snapshot of active conversations'}
        >
          <div className="grid grid-cols-3 gap-3 py-2">
            <div className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-3 text-center">
              <p className="text-2xl font-bold tabular-nums text-[var(--text-primary)]">{nfFa(openConversations, fa)}</p>
              <p className="mt-1 text-[12px] text-[var(--text-muted)]">{fa ? 'گفتگوی باز' : 'Open'}</p>
            </div>
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-center">
              <p className="text-2xl font-bold tabular-nums text-amber-700">{nfFa(handedOff, fa)}</p>
              <p className="mt-1 text-[12px] text-amber-700/70">{fa ? 'سپرده به شما' : 'Handed off'}</p>
            </div>
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-center">
              <p className="text-2xl font-bold tabular-nums text-emerald-700">{nfFa(resolvedConversations, fa)}</p>
              <p className="mt-1 text-[12px] text-emerald-700/70">{fa ? `حل‌شده (${nfFa(TREND_DAYS, fa)} روز)` : `Resolved (${TREND_DAYS}d)`}</p>
            </div>
          </div>
          <div className="mt-3 flex items-center gap-2 rounded-xl bg-[var(--bg-surface)] p-3 text-[12px] text-[var(--text-muted)]">
            <Zap className="h-3.5 w-3.5 shrink-0 text-[var(--ok)]" />
            {fa ? 'برای بهبود نرخ حل، قانون‌های سپردن گفتگو به شما را در تنظیمات ایجنت دقیق‌تر کنید.' : 'Tune handoff rules per agent to lift your resolution rate.'}
          </div>
        </DashboardPanel>
      </section>
    </div>
  )
}
