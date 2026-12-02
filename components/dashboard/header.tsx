import { getLocale } from 'next-intl/server'
import Link from 'next/link'
import type { NavStatusMap } from '@/lib/dashboard/nav-status'
import { NotificationBell } from '@/components/dashboard/notification-bell'
import { MobileNav } from '@/components/dashboard/mobile-nav'
import type { BusinessTypeValue, CapabilityKey } from '@/lib/verticals/registry'
import { AdminPanelButton, UserSwitcher } from '@/components/dashboard/user-switcher'
import { ImprovementActivityIndicator } from '@/components/dashboard/improvement-activity-indicator'
import { SupportButton } from '@/components/dashboard/support-button'
import { ThemeToggle } from '@/components/dashboard/theme'
import { GlobalSearchButton } from '@/components/dashboard/global-search'
import { DaysRing, planLine, planUrgent, type ShellAccount } from '@/components/dashboard/shell-plan'

/*
 * The panel's top bar (artifact «پنل طلایی» · notes 8, 18, 19, 21).
 *
 * Desktop: no card and no breadcrumb — the sidebar marks the page and the
 * title names it. Search takes the start of the bar (⌘K); the end holds the
 * theme switch, support and notifications. The plan lives at the foot of the
 * rail.
 *
 * Phones: no card and no bordered squares — a plan chip (days ring, plan,
 * days and credit) on one side and one quiet round bell on the other.
 * Support moves into «بیشتر».
 *
 * The platform owner gets the account switcher in place of the plan chip.
 */
export async function Header({
	businessType,
	agentHref,
	capabilities,
	account,
	handedOffCount = 0,
	instagramConnected = false,
	storeConnected = false,
	navStatus,
	userSwitcher,
}: {
	businessType?: BusinessTypeValue | null
	/** The business's one agent; the nav's «ایجنت» link opens it directly. */
	agentHref?: string
	capabilities?: readonly CapabilityKey[]
	account: ShellAccount
	handedOffCount?: number
	instagramConnected?: boolean
	storeConnected?: boolean
	navStatus?: NavStatusMap
	/** Platform owner only: replaces the plan chip with the account switcher. */
	userSwitcher?: { currentUserId: string; currentName: string; impersonating: boolean }
}) {
	const fa = (await getLocale()) === 'fa'
	const urgency = planUrgent(account)
	const line = planLine(account, 'days-first')

	return (
		<>
			{/* Phones */}
			<header className="mhead md:hidden">
				<div className="min-w-0 flex-1">
					{userSwitcher ? (
						<UserSwitcher
							key={userSwitcher.currentUserId}
							compact
							fa={fa}
							{...userSwitcher}
							badge={<DaysRing account={account} size={32} />}
							detail={<span className="block truncate text-[11.5px] leading-4 text-[var(--text-muted)]">{line}</span>}
						/>
					) : (
						<Link href="/billing" className="planchip w-fit max-w-full" aria-label={`${account.planTitle}، ${line}`}>
							<DaysRing account={account} size={32} />
							<span className="planchip-text">
								<b>{account.planTitle}</b>
								<small className={urgency === 'ok' ? undefined : urgency === 'soon' ? 'font-bold !text-amber-700' : 'font-bold !text-red-700'}>{line}</small>
							</span>
						</Link>
					)}
				</div>
				<NotificationBell variant="phone" />
				<MobileNav
					businessType={businessType}
					agentHref={agentHref}
					capabilities={capabilities}
					handedOffCount={handedOffCount}
					instagramConnected={instagramConnected}
					storeConnected={storeConnected}
					navStatus={navStatus}
				/>
			</header>

			{/* Desktop and tablets */}
			<header className="topbar dashboard-shell-content hidden md:flex">
				<GlobalSearchButton fa={fa} />
				<span className="flex-1" />
				{userSwitcher && (
					<>
						<UserSwitcher
							key={userSwitcher.currentUserId}
							fa={fa}
							{...userSwitcher}
							badge={<DaysRing account={account} size={34} />}
							detail={<span className="block truncate text-[12px] leading-4 text-[var(--text-muted)]">{line}</span>}
						/>
						<AdminPanelButton fa={fa} />
					</>
				)}
				<ThemeToggle fa={fa} />
				<SupportButton />
				<NotificationBell />
			</header>
			<ImprovementActivityIndicator />
		</>
	)
}
