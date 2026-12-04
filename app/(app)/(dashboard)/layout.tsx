import type { ReactNode } from 'react'
import type { Metadata } from 'next'
import Link from 'next/link'
import { cookies } from 'next/headers'
import { getLocale, getTranslations } from 'next-intl/server'
import { requireUser } from '@/lib/session'
import { prisma } from '@/lib/prisma'
import { Sidebar } from '@/components/dashboard/sidebar'
import { Header } from '@/components/dashboard/header'
import { workspaceCapabilities } from '@/lib/verticals/profile'
import { getVerticalPack, toBusinessType, type BusinessTypeValue } from '@/lib/verticals/registry'
import { OnboardingShell } from '@/components/onboarding/onboarding-shell'
import { VerticalChangeNotice } from '@/components/dashboard/vertical-change-notice'
import { ScopedIntlProvider } from '@/components/i18n/scoped-intl-provider'
import { DASHBOARD_CLIENT_MESSAGE_PATHS } from '@/lib/i18n/client-messages'
import { UserSwitcher } from '@/components/dashboard/user-switcher'
import { canSwitchUsers } from '@/lib/admin/user-switcher'
import { inUserView } from '@/lib/admin/user-view'
import { daysUntil } from '@/lib/billing/plan-standing'
import { GlobalUndoToast } from '@/components/ui/global-undo-toast'
import { ScrollRestoration } from '@/components/dashboard/scroll-restoration'
import { DashboardPageEffects } from '@/components/dashboard/dashboard-page-effects'
import { ModuleAccessBanner } from '@/components/dashboard/module-access-banner'
import { loadGatewayNavState } from '@/lib/payments/card/dashboard'
import type { NavStatusMap } from '@/lib/dashboard/nav-status'
import { loadCommerceAttention } from '@/lib/commerce/attention'
import { OfflineBanner, PwaRuntime } from '@/components/pwa/pwa-runtime'
import { ThemeScope, ThemeScript } from '@/components/dashboard/theme'
import { PLAN_TITLE, type ShellAccount } from '@/components/dashboard/shell-plan'
import { RAIL_COOKIE, THEME_COOKIE, readFlag, readTheme } from '@/lib/dashboard/ui-prefs'

export const metadata: Metadata = {
  title: { template: '%s · پنل ویجنت', default: 'پنل ویجنت' },
  robots: { index: false, follow: false, noarchive: true, nosnippet: true },
}

export default async function DashboardLayout({
  children,
}: {
  children: ReactNode
}) {
  const user = await requireUser()
  const t = await getTranslations('dashboard')
  // The owner's «نمای کاربر عادی» drops the switcher and admin shortcut.
  const userSwitcher = canSwitchUsers(user) && !(await inUserView())
    ? {
        currentUserId: user.id,
        currentName: user.name ?? user.phone ?? user.email ?? '',
        impersonating: user.impersonatedByAdmin === true,
      }
    : undefined

  const workspace = await prisma.workspace.findUnique({
    where: { id: user.workspaceId },
    select: {
      name: true,
      onboardingStep: true,
      onboardingCompleted: true,
      businessType: true,
      plan: true,
      trialEndsAt: true,
      aiCreditBalanceIRR: true,
      createdAt: true,
      businessProfile: true,
      subscriptions: {
        where: { status: 'ACTIVE' },
        orderBy: { currentPeriodEnd: 'desc' },
        take: 1,
        select: { createdAt: true, currentPeriodEnd: true },
      },
    },
  })

  const onboardingDone = workspace?.onboardingCompleted ?? false
  const capabilities = workspaceCapabilities(workspace)
  const businessType = toBusinessType(workspace?.businessType)

  // During onboarding: hide sidebar + header entirely. The user sees ONLY
  // the onboarding flow, full-screen, with its own progress indicator.
  // No menu, no "شروع به کار" link — just the step-by-step setup.
  if (!onboardingDone) {
    return (
      <ScopedIntlProvider messagePaths={DASHBOARD_CLIENT_MESSAGE_PATHS}>
        <OnboardingShell
          // Onboarding has no dashboard header, so the owner's switcher sits in the setup header.
          headerExtra={userSwitcher ? <UserSwitcher key={userSwitcher.currentUserId} fa={(await getLocale()) === 'fa'} {...userSwitcher} /> : undefined}
        >
          {children}
        </OnboardingShell>
      </ScopedIntlProvider>
    )
  }

  // Conversations handed to a human — shown as a count on the Conversations
  // nav item (desktop rail + phone bar). Served by @@index([workspaceId, status]).
  // A live Instagram channel promotes Instagram into the phone bar.
  const [workspaceAgents, handedOffCount, instagramChannel, connectedStore, gateway, commerce] = await Promise.all([
    // One agent per business: its nav link opens that agent directly. Workspaces
    // that still have several (or none yet) keep the /agents page.
    prisma.agent.findMany({ where: { workspaceId: user.workspaceId }, select: { id: true }, take: 2 }),
    prisma.conversation.count({
      where: { workspaceId: user.workspaceId, status: 'HANDED_OFF' },
    }),
    prisma.agentChannel.findFirst({
      where: { type: 'INSTAGRAM', active: true, agent: { workspaceId: user.workspaceId } },
      select: { id: true },
    }),
    // A connected WooCommerce store gets its own tab in the navigation.
    prisma.storeIntegration.findFirst({
      where: { workspaceId: user.workspaceId, type: 'WOOCOMMERCE', active: true },
      select: { id: true, lastSyncStatus: true },
    }),
    // The gateway's live state for its menu mark; silent on a database without its tables.
    loadGatewayNavState(user.workspaceId).catch(() => null),
    // Paid orders to deliver and pre-orders to answer: a count on «محصولات».
    loadCommerceAttention(user.workspaceId),
  ])
  const agentHref = workspaceAgents.length === 1 ? `/agents/${workspaceAgents[0].id}` : undefined
  const fa = (await getLocale()) !== 'en'
  // Marks beside menu items whose connection is live, half set up or needs the owner.
  const navStatus: NavStatusMap = {}
  if (gateway) {
    if (gateway.attention > 0) navStatus.payments = { tone: 'alert', count: gateway.attention, label: fa ? `${gateway.attention.toLocaleString('fa-IR')} پرداخت منتظر تصمیم شماست` : `${gateway.attention} payments wait for you` }
    else if (gateway.state === 'live') navStatus.payments = { tone: 'live', label: fa ? 'درگاه روشن و وصل است' : 'The gateway is on and connected' }
    else if (gateway.state === 'setup') navStatus.payments = { tone: 'setup', label: fa ? 'راه‌اندازی درگاه ناتمام است' : 'Gateway setup is unfinished' }
    else if (gateway.state === 'suspended') navStatus.payments = { tone: 'alert', label: fa ? 'درگاه از طرف ویجنت متوقف شده' : 'Vigent has paused the gateway' }
  }
  const commerceCount = commerce.orders + commerce.requests
  if (commerceCount > 0) {
    const parts = [
      commerce.orders ? (fa ? `${commerce.orders.toLocaleString('fa-IR')} سفارش منتظر رسیدگی` : `${commerce.orders} orders to deliver`) : null,
      commerce.requests ? (fa ? `${commerce.requests.toLocaleString('fa-IR')} درخواست منتظر شما` : `${commerce.requests} requests wait for you`) : null,
    ].filter(Boolean).join(fa ? '، ' : ', ')
    navStatus.products = { tone: 'alert', count: commerceCount, label: parts }
  }
  if (connectedStore) {
    navStatus.store = connectedStore.lastSyncStatus === 'error'
      ? { tone: 'alert', label: fa ? 'آخرین همگام‌سازی فروشگاه خطا داشت' : 'The last store sync failed' }
      : { tone: 'live', label: fa ? 'فروشگاه ووکامرس وصل است' : 'The WooCommerce store is connected' }
  }

  // D-10: payments and the store are tabs of «فروش» (the products row) when
  // the business sells products, so that row carries their marks too.
  {
    const parts = [navStatus.products, navStatus.payments, navStatus.store].filter((part): part is NonNullable<typeof part> => Boolean(part))
    const alerts = parts.filter((part) => part.tone === 'alert')
    if (alerts.length) {
      const count = alerts.reduce((sum, part) => sum + (part.count ?? 0), 0)
      navStatus.products = { tone: 'alert', ...(count ? { count } : {}), label: alerts.map((part) => part.label).join(fa ? '؛ ' : '; ') }
    } else if (!navStatus.products && parts.length) {
      navStatus.products = parts.find((part) => part.tone === 'setup') ?? parts[0]
    }
  }

  // The name the owner typed in the business profile wins over the workspace's own name (same as the overview).
  const rawProfile = workspace?.businessProfile
  const profileBusinessName = rawProfile && typeof rawProfile === 'object' && !Array.isArray(rawProfile) && typeof (rawProfile as Record<string, unknown>).businessName === 'string'
    ? String((rawProfile as Record<string, unknown>).businessName).trim()
    : ''
  const businessDisplayName = profileBusinessName || workspace?.name || null

  const plan = workspace?.plan ?? 'TRIAL'
  const planEnd = plan === 'TRIAL'
    ? workspace?.trialEndsAt
    : workspace?.subscriptions[0]?.currentPeriodEnd
  // Negative once the period has ended, so the header can say how long ago.
  const daysLeft = planEnd ? daysUntil(planEnd) : null
  const accessExpired = plan === 'TRIAL'
    ? Boolean(workspace?.trialEndsAt && workspace.trialEndsAt < new Date())
    : Boolean(planEnd && planEnd < new Date())

  // The panel's own preferences, known before the first paint (no flash).
  const cookieStore = await cookies()
  const theme = readTheme(cookieStore.get(THEME_COOKIE)?.value)
  const railCollapsed = readFlag(cookieStore.get(RAIL_COOKIE)?.value)
  const account: ShellAccount = {
    fa,
    plan,
    planTitle: PLAN_TITLE[plan][fa ? 'fa' : 'en'],
    daysLeft,
    active: daysLeft !== null && daysLeft > 0,
    creditToman: Math.max(0, Math.round((workspace?.aiCreditBalanceIRR ?? 0) / 10)),
    businessName: businessDisplayName || getVerticalTitle(businessType, fa),
  }

  // Normal dashboard with sidebar + header
  return (
    <ScopedIntlProvider messagePaths={DASHBOARD_CLIENT_MESSAGE_PATHS}>
    <ThemeScript theme={theme} />
    <ThemeScope theme={theme} />
    {/* Offline bar: in the page flow above the canvas, so it pushes the
        header and sidebar down rather than covering them. */}
    <OfflineBanner fa={fa} />
    <div className="dashboard-canvas vg-motion flex min-h-dvh bg-[var(--bg-base)]">
      {/* Keyboard users can jump past the sidebar/header chrome in one Tab. */}
      <a
        href="#dashboard-main"
        className="sr-only focus:not-sr-only focus:fixed focus:inset-x-0 focus:top-2 focus:z-[80] focus:m-auto focus:block focus:w-fit focus:rounded-xl focus:bg-black focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-white"
      >
        {t('skipToContent')}
      </a>
      <Sidebar businessType={businessType} agentHref={agentHref} capabilities={capabilities} handedOffCount={handedOffCount} storeConnected={Boolean(connectedStore)} instagramLive={Boolean(instagramChannel)} navStatus={navStatus} account={account} initialCollapsed={railCollapsed} />
      <div className="flex min-w-0 flex-1 flex-col">
        <Header
          businessType={businessType}
          agentHref={agentHref}
          capabilities={capabilities}
          account={account}
          handedOffCount={handedOffCount}
          instagramConnected={Boolean(instagramChannel)}
          storeConnected={Boolean(connectedStore)}
          navStatus={navStatus}
          userSwitcher={userSwitcher}
        />
        {accessExpired && (
          <div className="dashboard-shell-content mt-3">
            <div className="dashboard-main flex flex-col gap-3 rounded-2xl border border-amber-300/70 bg-amber-50 px-4 py-3 text-amber-950 shadow-[var(--shadow-xs)] sm:flex-row sm:items-center">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-bold">{t('readOnlyTitle')}</p>
                <p className="mt-0.5 text-xs leading-6 text-amber-900/75">{t('readOnlyBody')}</p>
              </div>
              <Link href="/billing" className="spatial-press inline-flex min-h-11 shrink-0 items-center justify-center rounded-btn bg-black px-4 text-xs font-bold text-white">
                {t('readOnlyAction')}
              </Link>
            </div>
          </div>
        )}
        <VerticalChangeNotice
          businessType={businessType}
          capabilities={capabilities}
        />
        <main id="dashboard-main" tabIndex={-1} className="dashboard-shell-content flex-1 pb-[calc(7rem+env(safe-area-inset-bottom))] pt-2 md:pb-10 md:pt-1 focus:outline-none">
          <div className="dashboard-main">
            <ModuleAccessBanner businessType={businessType} capabilities={capabilities} />
            {children}
          </div>
        </main>
        <DashboardPageEffects />
        {/* Undo offers for every delete (single + bulk) — lives here so it
            survives navigation. Scroll restore brings list pages back to the
            user's exact position on back navigation. */}
        <GlobalUndoToast />
        <ScrollRestoration />
        {/* Install offer and push opt-in (the installed panel). */}
        <PwaRuntime userId={user.id} fa={fa} />
      </div>
    </div>
    </ScopedIntlProvider>
  )
}

function getVerticalTitle(businessType: BusinessTypeValue | null | undefined, fa: boolean) {
  const pack = getVerticalPack(businessType)
  return fa ? pack.titleFa : pack.titleEn
}
