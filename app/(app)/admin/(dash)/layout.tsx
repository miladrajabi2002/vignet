import { cookies } from 'next/headers'
import { notFound, redirect } from 'next/navigation'
import { ADMIN_OWNER_NAME, isAdminAuthed } from '@/lib/admin/auth'
import { canSwitchUsers } from '@/lib/admin/user-switcher'
import { getCurrentUser } from '@/lib/session'
import { AdminAutoEnter } from './admin-auto-enter'
import { AdminRail } from './admin-nav'
import { AdminHeader } from './admin-header'
import { AdminMobileNav } from './mobile-nav'
import { ScrollFx } from '@/components/dashboard/scroll-fx'
import { PanelTips } from '@/components/ui/panel-tips'
import { ThemeScope, ThemeScript } from '@/components/dashboard/theme'
import { ScopedIntlProvider } from '@/components/i18n/scoped-intl-provider'
import { ADMIN_CLIENT_MESSAGE_PATHS } from '@/lib/i18n/client-messages'
import { ADMIN_RAIL_COOKIE, readFlag } from '@/lib/dashboard/ui-prefs'
import { prisma } from '@/lib/prisma'

export const metadata = {
  title: { absolute: 'پنل مالک | ویجنت' },
  robots: { index: false, follow: false, noarchive: true, nosnippet: true },
}
export const dynamic = 'force-dynamic'

/**
 * The owner console. It is the user panel's shell — the same rail, top bar,
 * phone bar, page header, cards and controls (app/panel.css) — with the rail
 * and phone bar in ink and gold, so the two panels read as one product and
 * the owner still knows at a glance which one is open.
 *
 * The console always renders the light theme: `data-theme="light"` turns the
 * panel's design system on for it (pill controls, the page header, the bar
 * heights) without following the user panel's dark preference.
 */
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  // The console has no sign-in form: the owner's phone account opens it.
  // Signed out → the panel sign-in, then back here. Anyone else signed in
  // sees a plain 404, so the console doesn't announce itself.
  if (!(await isAdminAuthed())) {
    const current = await getCurrentUser()
    if (current && canSwitchUsers(current)) return <AdminAutoEnter />
    if (!current) redirect('/login?next=/admin')
    notFound()
  }
  // Received mail is forwarded to the owner's own inbox, so it is not counted
  // here; Instagram access requests are what wait on the owner in the console.
  const [instagramPendingCount, cookieStore] = await Promise.all([
    prisma.instagramAccessRequest.count({ where: { status: 'PENDING' } }),
    cookies(),
  ])
  const badges = { '/admin/instagram': instagramPendingCount }
  const railCollapsed = readFlag(cookieStore.get(ADMIN_RAIL_COOKIE)?.value)

  return (
    <ScopedIntlProvider messagePaths={ADMIN_CLIENT_MESSAGE_PATHS}>
      <ThemeScript theme="light" />
      <ThemeScope theme="light" force />
      <div dir="rtl" className="admin-root dashboard-canvas vg-motion flex min-h-dvh bg-[var(--bg-base)] font-fa text-[var(--text-primary)]">
        {/* Keyboard users can jump past the rail and top bar in one Tab. */}
        <a
          href="#admin-main"
          className="sr-only focus:not-sr-only focus:fixed focus:inset-x-0 focus:top-2 focus:z-[80] focus:m-auto focus:block focus:w-fit focus:rounded-xl focus:bg-black focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-white"
        >
          پرش به محتوای اصلی
        </a>
        <AdminRail badges={badges} ownerName={ADMIN_OWNER_NAME} initialCollapsed={railCollapsed} />

        <div className="flex min-w-0 flex-1 flex-col">
          <AdminHeader instagramPendingCount={instagramPendingCount} />

          <main id="admin-main" tabIndex={-1} className="dashboard-shell-content flex-1 pb-[calc(7rem+env(safe-area-inset-bottom))] pt-2 md:pb-10 md:pt-1 focus:outline-none">
            <div className="dashboard-main">{children}</div>
          </main>
        </div>
        <AdminMobileNav badges={badges} />
        {/* Hide-on-scroll, sticking bars and the phone's back-to-top pill. */}
        <ScrollFx />
        <PanelTips />
      </div>
    </ScopedIntlProvider>
  )
}
