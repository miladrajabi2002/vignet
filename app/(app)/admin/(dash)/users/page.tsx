import Link from 'next/link'
import { Users, CreditCard, Clock, UserRoundSearch } from '@/components/ui/icons'
import type { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { CUSTOMER_WHERE } from '@/lib/crm/customer'
import { AdminUsersSearchForm } from '@/components/admin/admin-users-search-form'
import {
  PageHeader,
  StatCard,
  TableShell,
  Th,
  Td,
  Badge,
  AdminPagination,
  EmptyState,
  FilterPills,
  fa,
  fmtDay,
  Toolbar,
} from '../ui'
import { Sparkline } from '@/components/admin/sparkline'
import { conversationsDailyByWorkspace } from '@/lib/admin/charts'
import { formatPhone } from '@/lib/phone'
import { readBusinessProfile } from '@/lib/verticals/profile'
import { getOnboardingProgress } from '@/lib/onboarding-progress'
import { intakeDoneFor } from '@/lib/onboarding/business-intake-server'
import { AdminBroadcastDialog } from '@/components/admin/admin-broadcast-form'
import { ADMIN_VISIBLE_USER_WHERE, ADMIN_VISIBLE_WORKSPACE_WHERE } from '@/lib/admin/reporting-scope'
import { AdminFilterSheet } from '@/components/admin/admin-filter-sheet'
import { AdminUserMobileCards, type AdminMobileUser } from '@/components/admin/admin-user-mobile-cards'
import { searchVariants } from '@/lib/search/persian'
import { PlanRing, PlanRingLegend } from '@/components/ui/plan-ring'
import { planStanding } from '@/lib/billing/plan-standing'
import { countPlansEndingSoon, planEndingSoonWhere } from '@/lib/admin/user-switcher'
import { EdgeFade } from '@/components/dashboard/scroll-fx'
import { StaggerOnce } from '@/components/ui/stagger-once'

export const dynamic = 'force-dynamic'

const PAGE_SIZE = 30

type BadgeTone = 'default' | 'info' | 'muted' | 'success' | 'warning' | 'danger'

const PLAN_LABEL: Record<string, { label: string; tone: BadgeTone }> = {
  TRIAL: { label: 'آزمایشی', tone: 'muted' },
  STARTER: { label: 'استارتر', tone: 'info' },
  PRO: { label: 'حرفه‌ای', tone: 'success' },
  BUSINESS: { label: 'سازمانی', tone: 'default' },
}

const PLAN_OPTIONS = [
  { value: 'TRIAL', label: 'آزمایشی' },
  { value: 'STARTER', label: 'استارتر' },
  { value: 'PRO', label: 'حرفه‌ای' },
  { value: 'BUSINESS', label: 'سازمانی' },
] as const

const VALID_PLANS = ['TRIAL', 'STARTER', 'PRO', 'BUSINESS'] as const
/** A plan, or `ending`: any plan whose period ends within the week. */
const ENDING_FILTER = 'ending'
type PlanFilter = (typeof VALID_PLANS)[number] | typeof ENDING_FILTER

function startOfToday(): Date {
  const d = new Date()
  d.setHours(0, 0, 0, 0)
  return d
}

export default async function AdminUsersPage(
  props: {
    searchParams: Promise<{ q?: string; page?: string; plan?: string }>
  },
) {
  const searchParams = await props.searchParams
  const q = searchParams.q?.trim() || ''
  const page = Math.max(1, Number(searchParams.page) || 1)

  // Validate the plan filter — when set, we only show users whose workspace
  // matches that plan. This merges the old "workspaces" filter into this page.
  const planParam = searchParams.plan
  const planFilter: PlanFilter | null =
    planParam && ([...VALID_PLANS, ENDING_FILTER] as readonly string[]).includes(planParam)
      ? (planParam as PlanFilter)
      : null

  const where: Prisma.UserWhereInput = { AND: [ADMIN_VISIBLE_USER_WHERE] }
  if (q) {
    where.OR = searchVariants(q).flatMap((term): Prisma.UserWhereInput[] => [
      { phone: { contains: term } },
      { name: { contains: term, mode: 'insensitive' } },
      { workspace: { name: { contains: term, mode: 'insensitive' } } },
    ])
  }
  if (planFilter === ENDING_FILTER) {
    where.workspace = planEndingSoonWhere()
  } else if (planFilter) {
    where.workspace = { plan: planFilter }
  }

  const stalledSince = new Date(Date.now() - 48 * 60 * 60 * 1000)
  const [totalCount, todayCount, contactCount, paidWorkspaces, stalledWorkspaces, rows, messageUsers, endingSoonCount] =
    await Promise.all([
      prisma.user.count({ where: ADMIN_VISIBLE_USER_WHERE }),
      prisma.user.count({ where: { ...ADMIN_VISIBLE_USER_WHERE, createdAt: { gte: startOfToday() } } }),
      // Every user owns exactly one workspace (1:1), so the old redundant
      // "workspaces" KPI is replaced by the customers actually served.
      prisma.contact.count({ where: { workspace: ADMIN_VISIBLE_WORKSPACE_WHERE, ...CUSTOMER_WHERE } }),
      prisma.workspace.count({ where: { ...ADMIN_VISIBLE_WORKSPACE_WHERE, plan: { in: ['STARTER', 'PRO', 'BUSINESS'] } } }),
      prisma.workspace.count({ where: { ...ADMIN_VISIBLE_WORKSPACE_WHERE, onboardingCompleted: false, onboardingStepUpdatedAt: { lt: stalledSince } } }),
      prisma.user.findMany({
        where,
        include: {
          workspace: {
            select: {
              id: true,
              name: true,
              plan: true,
              trialEndsAt: true,
              // The live subscription period: what the avatar ring is drawn from.
              subscriptions: { where: { status: 'ACTIVE' }, select: { currentPeriodEnd: true }, take: 1 },
              onboardingCompleted: true,
              onboardingKnowledgeSkipped: true,
              onboardingChannelSkipped: true,
              businessType: true,
              businessProfile: true,
              onboardingStepUpdatedAt: true,
              agents: {
                select: {
                  _count: { select: { knowledgeBases: true, channels: true } },
                  // Active quota channels per agent — mirrors
                  // getActiveChannelConnectionCount (CHAT_LINK is counted via
                  // the ChatLink model).
                  channels: {
                    where: { active: true, type: { not: 'CHAT_LINK' } },
                    select: { id: true },
                  },
                },
              },
              _count: { select: { agents: true, conversations: { where: { deletedAt: null } }, payments: true, products: { where: { deletedAt: null } } } },
            },
          },
        },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * PAGE_SIZE,
        take: PAGE_SIZE + 1,
      }),
      prisma.user.findMany({
        where: ADMIN_VISIBLE_USER_WHERE,
        orderBy: { createdAt: 'desc' },
        take: 500,
        select: {
          id: true,
          name: true,
          phone: true,
          workspace: { select: { name: true, plan: true } },
        },
      }),
      countPlansEndingSoon(),
    ])

  const hasNext = rows.length > PAGE_SIZE
  const items = hasNext ? rows.slice(0, PAGE_SIZE) : rows

  // Fetch 7-day conversation sparkline data for all workspaces in one query.
  const workspaceIds = items
    .map((u) => u.workspace?.id)
    .filter((id): id is string => !!id)

  // Enabled public chat links per workspace (the second half of the
  // "connections" metric, alongside active agent channels above).
  const chatLinkRows = workspaceIds.length
    ? await prisma.chatLink.groupBy({
        by: ['workspaceId'],
        where: { enabled: true, workspaceId: { in: workspaceIds } },
        _count: { _all: true },
      })
    : []
  const chatLinksByWorkspace = new Map(
    chatLinkRows.map((r) => [r.workspaceId, r._count._all]),
  )
  // Connections = active agent channels (excl. CHAT_LINK/INSTAGRAM) + enabled chat links.
  const connectionsByWorkspace = new Map<string, number>()
  for (const u of items) {
    const ws = u.workspace
    if (!ws) continue
    const agentChannels = ws.agents.reduce((sum, a) => sum + a.channels.length, 0)
    connectionsByWorkspace.set(
      ws.id,
      agentChannels + (chatLinksByWorkspace.get(ws.id) ?? 0),
    )
  }

  // Connected Instagram pages: the setup's Instagram step counts as done with one.
  const instagramRows = workspaceIds.length
    ? await prisma.agentChannel.findMany({
        where: { type: 'INSTAGRAM', agent: { workspaceId: { in: workspaceIds } } },
        select: { agent: { select: { workspaceId: true } } },
      })
    : []
  const instagramWorkspaces = new Set(instagramRows.map((row) => row.agent.workspaceId))

  // Where each workspace stands in the setup screen's own steps.
  const onboardingOf = (ws: NonNullable<(typeof items)[number]['workspace']>) => {
    const profile = readBusinessProfile(ws.businessProfile, ws.businessType)
    const hasSourceKnowledge = ws._count.products > 0 || ws.agents.some((agent) => agent._count.knowledgeBases > 0)
    return getOnboardingProgress({
      completed: ws.onboardingCompleted,
      hasProfile: Boolean(profile),
      hasAgent: ws._count.agents > 0,
      hasKnowledge: hasSourceKnowledge || ws.onboardingKnowledgeSkipped,
      hasChannel: ws.onboardingChannelSkipped || ws.agents.some((agent) => agent._count.channels > 0),
      setup: profile?.setup,
      instagramConnected: instagramWorkspaces.has(ws.id),
      hasSourceKnowledge,
      aboutDone: intakeDoneFor(profile, ws.businessType),
    })
  }

  const sparks = workspaceIds.length
    ? await conversationsDailyByWorkspace(7)
    : new Map<string, { workspaceId: string; series: number[]; total: number }>()

  // Plan filter pills — clicking resets to page 1.
  const planHref = (plan?: string) => {
    const params = new URLSearchParams()
    if (q) params.set('q', q)
    if (plan) params.set('plan', plan)
    const query = params.toString()
    return query ? `/admin/users?${query}` : '/admin/users'
  }
  const filterPillOptions = [
    { label: 'همه', href: planHref(), active: !planFilter },
    ...PLAN_OPTIONS.map((p) => ({
      label: p.label,
      href: planHref(p.value),
      active: planFilter === p.value,
    })),
    {
      label: endingSoonCount > 0 ? `رو به پایان · ${fa(endingSoonCount)}` : 'رو به پایان',
      href: planHref(ENDING_FILTER),
      active: planFilter === ENDING_FILTER,
    },
  ]

  const now = new Date()
  const standingOf = (ws: NonNullable<(typeof items)[number]['workspace']>) =>
    planStanding({ plan: ws.plan, trialEndsAt: ws.trialEndsAt, periodEnd: ws.subscriptions[0]?.currentPeriodEnd ?? null }, now)

  const makeHref = (p: number) => {
    const sp = new URLSearchParams()
    if (q) sp.set('q', q)
    if (planFilter) sp.set('plan', planFilter)
    if (p > 1) sp.set('page', String(p))
    const qs = sp.toString()
    return qs ? `/admin/users?${qs}` : '/admin/users'
  }

  const mobileUsers: AdminMobileUser[] = items.map((user) => {
    const workspace = user.workspace
    if (!workspace) {
      return {
        id: user.id,
        name: user.name ?? 'بدون نام',
        phone: formatPhone(user.phone, 'fa') ?? '—',
        joinedAt: fmtDay(user.createdAt),
        workspace: null,
      }
    }

    const plan = PLAN_LABEL[workspace.plan] ?? { label: workspace.plan, tone: 'muted' as const }
    const onboarding = onboardingOf(workspace)
    const stalled = !workspace.onboardingCompleted && workspace.onboardingStepUpdatedAt < stalledSince

    return {
      id: user.id,
      name: user.name ?? 'بدون نام',
      phone: formatPhone(user.phone, 'fa') ?? '—',
      joinedAt: fmtDay(user.createdAt),
      workspace: {
        id: workspace.id,
        name: workspace.name,
        planLabel: plan.label,
        planTone: plan.tone,
        standing: standingOf(workspace),
        statusLabel: workspace.onboardingCompleted
          ? 'فعال'
          : onboarding.readyToFinish
            ? 'آماده تأیید نهایی'
            : onboarding.steps.length
              ? `${stalled ? 'متوقف · ' : ''}قدم ${fa(onboarding.completedMilestones + 1)} از ${fa(onboarding.totalMilestones)} · ${onboarding.labelFa}`
              : stalled ? 'متوقف' : onboarding.labelFa,
        statusTone: workspace.onboardingCompleted ? 'success' : stalled ? 'warning' : 'info',
        counts: {
          connections: fa(connectionsByWorkspace.get(workspace.id) ?? 0),
          conversations: fa(workspace._count.conversations),
          payments: fa(workspace._count.payments),
          products: fa(workspace._count.products),
        },
      },
    }
  })

  return (
    <div className="space-y-6">
      <PageHeader
        collapse
        title="کاربران"
        subtitle="مدیریت کاربران و پلن‌های آن‌ها در یک نمای واحد"
        icon={Users}
        action={
          <AdminBroadcastDialog
            users={messageUsers.map((user) => ({
              id: user.id,
              name: user.name || 'بدون نام',
              phone: formatPhone(user.phone, 'fa') ?? user.phone ?? '—',
              workspace: user.workspace.name,
              plan: user.workspace.plan,
            }))}
          />
        }
      />

      <Toolbar>
        <AdminUsersSearchForm
          defaultQuery={q}
          placeholder="جستجوی نام، تلفن یا کسب‌وکار…"
          ariaLabel="جستجوی کاربرها"
        />
        {planFilter && <input type="hidden" name="plan" value={planFilter} />}
        <EdgeFade className="hidden shrink-0 overflow-x-auto md:block"><FilterPills options={filterPillOptions} /></EdgeFade>
        <div className="md:hidden">
          <AdminFilterSheet
            title="فیلتر پلن"
            description="کاربران را بر اساس پلن ببینید"
            groups={[{ label: 'پلن', options: filterPillOptions }]}
            activeCount={planFilter ? 1 : 0}
            clearHref={q ? `/admin/users?q=${encodeURIComponent(q)}` : '/admin/users'}
          />
        </div>
      </Toolbar>

      {/* Stats — the workspace KPI was dropped: every user owns exactly one
          workspace (1:1), so it duplicated the user count. Customer count is
          the real adoption signal instead. */}
      <div className="grid grid-cols-2 gap-3 min-[1380px]:grid-cols-4">
        <StatCard
          label="کل کاربران"
          value={totalCount}
          sub={`${fa(todayCount)} امروز`}
          icon={<Users className="h-4 w-4" />}
        />
        <StatCard
          label="مشتریان ثبت‌شده"
          value={contactCount}
          sub="مجموع مخاطبین همه کاربران"
          icon={<UserRoundSearch className="h-4 w-4" />}
          tone="info"
        />
        <StatCard
          label="پلن‌های پرداختی"
          value={paidWorkspaces}
          icon={<CreditCard className="h-4 w-4" />}
          tone="success"
        />
        <StatCard
          label="راه‌اندازی متوقف"
          value={stalledWorkspaces}
          sub="بیش از ۴۸ ساعت بدون تکمیل آنبوردینگ"
          icon={<Clock className="h-4 w-4" />}
          tone={stalledWorkspaces > 0 ? 'warning' : 'success'}
        />
      </div>

      {/* Table */}
      {items.length === 0 ? (
        <EmptyState icon={<Users className="h-8 w-8" />}>
          {q ? `نتیجه‌ای برای «${q}» یافت نشد` : 'کاربری ثبت نشده'}
        </EmptyState>
      ) : (
        <div className="space-y-2.5">
        <PlanRingLegend showDays className="px-1" />
        <AdminUserMobileCards users={mobileUsers} />
        <div className="hidden md:block">
        <TableShell>
          <thead>
            <tr>
              <Th>کاربر</Th>
              <Th>شماره تلفن</Th>
              <Th>وضعیت</Th>
              <Th title="کانال‌های فعال + لینک‌های چت منتشرشده">اتصالات</Th>
              <Th>مکالمات</Th>
              <Th>روند ۷ روز</Th>
              <Th>تاریخ عضویت</Th>
            </tr>
          </thead>
          <StaggerOnce id="admin-users" as="tbody" fade>
            {items.map((u) => {
              const ws = u.workspace
              const standing = ws ? standingOf(ws) : null
              const spark = ws ? sparks.get(ws.id) : undefined
              const onboarding = ws ? onboardingOf(ws) : null
              const onboardingStalled = Boolean(
                ws && !ws.onboardingCompleted && ws.onboardingStepUpdatedAt < stalledSince,
              )
              return (
                <tr key={u.id}>
                  <Td>
                    <Link href={`/admin/users/${u.id}`} className="group flex items-center gap-2.5 rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]">
                      <PlanRing standing={standing} showDays className="h-10 w-10" />
                      <div className="min-w-0">
                        <div className="truncate font-medium text-[var(--text-primary)] transition-colors group-hover:text-[var(--signal-strong)]">
                          {u.name ?? 'بدون نام'}
                        </div>
                      </div>
                    </Link>
                  </Td>
                  <Td className="text-right text-[var(--text-secondary)]">
                    <span dir="ltr" className="inline-block">
                      {formatPhone(u.phone, 'fa')}
                    </span>
                  </Td>
                  <Td>
                    {ws ? (
                      <Badge tone={ws.onboardingCompleted ? 'success' : (onboardingStalled ? 'warning' : 'info')}>
                        {ws.onboardingCompleted
                          ? 'فعال‌شده'
                          : onboarding?.readyToFinish
                            ? 'آماده تأیید نهایی'
                            : `${onboardingStalled ? 'احتمال توقف' : 'در حال راه‌اندازی'} · ${onboarding?.labelFa}${onboarding?.steps.length ? ` (${fa(onboarding.completedMilestones + 1)} از ${fa(onboarding.totalMilestones)})` : ''}`}
                      </Badge>
                    ) : (
                      <span className="text-[var(--text-muted)]">بدون فضای کاری</span>
                    )}
                  </Td>
                  <Td className="text-[var(--text-secondary)] tabular-nums" title={ws ? 'کانال‌های فعال + لینک‌های چت منتشرشده' : undefined}>
                    {fa(ws ? connectionsByWorkspace.get(ws.id) ?? 0 : 0)}
                  </Td>
                  <Td className="text-[var(--text-secondary)] tabular-nums">
                    {fa(ws?._count.conversations ?? 0)}
                  </Td>
                  <Td>
                    <div className="flex items-center">
                      <Sparkline data={spark?.series ?? []} width={88} height={26} />
                    </div>
                  </Td>
                  <Td className="text-xs text-[var(--text-muted)]">{fmtDay(u.createdAt)}</Td>
                </tr>
              )
            })}
          </StaggerOnce>
        </TableShell>
        </div>
        </div>
      )}

      <AdminPagination page={page} hasNext={hasNext} makeHref={makeHref} />
    </div>
  )
}
