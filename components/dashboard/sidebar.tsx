'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useLocale, useTranslations } from 'next-intl'
import { Fragment, useCallback, useEffect, useMemo, useState } from 'react'
import { LogOut, PanelRight, Sparkles } from 'lucide-react'
import { getDashboardNavForProfile, getDashboardNavFromModules, groupDashboardNav, isDashboardNavActive, withStoreNav, type DashboardNavGroup } from '@/components/dashboard/nav-items'
import { NavStatusMark } from '@/components/dashboard/nav-status-mark'
import { DaysRing, planLine, planUrgent, type ShellAccount } from '@/components/dashboard/shell-plan'
import type { NavStatusMap } from '@/lib/dashboard/nav-status'
import { RAIL_COOKIE, writePref } from '@/lib/dashboard/ui-prefs'
import { logout } from '@/app/actions/auth'
import type { BusinessTypeValue, CapabilityKey, DashboardModuleKey } from '@/lib/verticals/registry'
import { getDashboardModuleLabel } from '@/lib/verticals/registry'

// Stable default: a fresh `[]` per render made the nav effects below see a
// "changed" dependency every render and setState forever.
const NO_CAPABILITIES: readonly CapabilityKey[] = []

// One short word per item for the slim rail (80px), where the label cannot fit.
const RAIL_LABEL: Record<'fa' | 'en', Partial<Record<DashboardModuleKey, string>>> = {
	fa: {
		overview: 'خانه', conversations: 'گفتگو', contacts: 'مشتری', analytics: 'تحلیل',
		appointments: 'رزرو', courses: 'دوره', products: 'فروش', services: 'خدمات',
		instagram: 'اینستا', payments: 'درگاه', store: 'فروشگاه', agents: 'ایجنت',
		integrations: 'اتصال', billing: 'اشتراک', settings: 'تنظیم',
	},
	en: {
		overview: 'Home', conversations: 'Chats', contacts: 'People', analytics: 'Stats',
		appointments: 'Bookings', courses: 'Courses', products: 'Sales', services: 'Services',
		instagram: 'Insta', payments: 'Gateway', store: 'Store', agents: 'Agent',
		integrations: 'Apps', billing: 'Plan', settings: 'Settings',
	},
}

const GROUP_LABEL_KEY: Record<DashboardNavGroup, 'navGroupDaily' | 'navGroupBusiness' | 'navGroupAccount'> = {
	daily: 'navGroupDaily',
	business: 'navGroupBusiness',
	account: 'navGroupAccount',
}

/*
 * The desktop rail (artifact «پنل طلایی» · سایدبار: کامل). A flush column one
 * step darker than the canvas: the business with its plan and the collapse
 * button, the Vigento shortcut, the modules in three groups, and at the foot
 * the plan and credit in one quiet row with sign-out beside it.
 *
 * The button beside the business name (or ⌘\ / Ctrl+\) folds it to the slim
 * 80px rail of icons over a short name; the choice is remembered. Tablets
 * (md–lg) always get the slim rail. Phones use MobileNav.
 */
export function Sidebar({
	businessType,
	agentHref,
	capabilities = NO_CAPABILITIES,
	handedOffCount = 0,
	storeConnected = false,
	instagramLive = false,
	navStatus,
	account,
	initialCollapsed = false,
}: {
	businessType?: BusinessTypeValue | null
	/** The business's one agent; the «ایجنت» link opens it directly. */
	agentHref?: string
	capabilities?: readonly CapabilityKey[]
	handedOffCount?: number
	storeConnected?: boolean
	/** A live Instagram connection: a green dot beside its row. */
	instagramLive?: boolean
	navStatus?: NavStatusMap
	account: ShellAccount
	initialCollapsed?: boolean
}) {
	const t = useTranslations('dashboard')
	const locale = useLocale()
	const fa = locale !== 'en'
	const pathname = usePathname()
	const capabilitiesKey = capabilities.join(',')
	const initialNav = useMemo(
		() => getDashboardNavForProfile(capabilitiesKey ? capabilitiesKey.split(',') as CapabilityKey[] : []),
		[capabilitiesKey],
	)
	const [baseNav, setNav] = useState(initialNav)
	const nav = useMemo(() => withStoreNav(baseNav, storeConnected), [baseNav, storeConnected])
	const [newModules, setNewModules] = useState<DashboardModuleKey[]>([])
	const [collapsed, setCollapsed] = useState(initialCollapsed)

	useEffect(() => setNav(initialNav), [initialNav])
	useEffect(() => {
		function onVerticalChange(event: Event) {
			const detail = (event as CustomEvent<{ modules?: DashboardModuleKey[]; capabilities?: CapabilityKey[]; newlyEnabled?: DashboardModuleKey[] }>).detail
			if (detail?.modules) setNav(getDashboardNavFromModules(detail.modules))
			setNewModules(detail?.newlyEnabled ?? [])
		}
		window.addEventListener('vigent:vertical-changed', onVerticalChange)
		try {
			const stored = JSON.parse(localStorage.getItem('vigent:vertical-change') ?? 'null')
			if (stored?.businessType === businessType && Date.now() - Number(stored.changedAt) < 7 * 86_400_000) {
				setNewModules(stored.newlyEnabled ?? [])
			}
		} catch {}
		return () => window.removeEventListener('vigent:vertical-changed', onVerticalChange)
	}, [businessType])

	const toggle = useCallback(() => {
		setCollapsed((value) => {
			writePref(RAIL_COOKIE, value ? '0' : '1')
			return !value
		})
	}, [])

	// ⌘\ / Ctrl+\ folds and unfolds the rail from anywhere in the panel.
	useEffect(() => {
		function onKey(event: KeyboardEvent) {
			if ((event.metaKey || event.ctrlKey) && event.key === '\\') {
				event.preventDefault()
				toggle()
			}
		}
		window.addEventListener('keydown', onKey)
		return () => window.removeEventListener('keydown', onKey)
	}, [toggle])

	const short = RAIL_LABEL[fa ? 'fa' : 'en']
	const nf = new Intl.NumberFormat(fa ? 'fa-IR' : 'en-US')
	const urgency = planUrgent(account)
	const toggleLabel = collapsed ? (fa ? 'باز کردن سایدبار' : 'Expand sidebar') : (fa ? 'جمع کردن سایدبار' : 'Collapse sidebar')
	const planText = planLine(account)

	return (
		<aside className="rail hidden md:flex" data-collapsed={collapsed ? 'true' : 'false'} aria-label={fa ? 'منوی پنل' : 'Panel menu'}>
			<div className="rail-ws">
				<Link href="/overview" className="rail-mark" aria-label={account.businessName} title={account.businessName}>
					{account.businessName.trim().slice(0, 1) || 'و'}
				</Link>
				<div className="rail-ws-text">
					<b>{account.businessName}</b>
					<small>{account.planTitle}</small>
				</div>
				<button type="button" className="rail-toggle hidden lg:grid" onClick={toggle} aria-label={toggleLabel} title={`${toggleLabel} · ⌘\\`} aria-pressed={collapsed}>
					<PanelRight className="h-4 w-4 rtl:-scale-x-100" aria-hidden="true" />
				</button>
			</div>

			<Link href="/vigento" className="rail-ask" title={`${t('vigentoName')} · ${t('vigentoTagline')}`} aria-label={`${t('assistantCta')} ${t('assistantCtaHint')}`}>
				<span className="rail-ask-tile"><Sparkles className="h-4 w-4" aria-hidden="true" /></span>
				<span>{t('assistantCta')}</span>
				<small>{t('assistantCtaHint')}</small>
			</Link>

			<nav className="rail-nav" aria-label={t('overview')}>
				{groupDashboardNav(nav).map((section, sectionIndex) => (
					<Fragment key={section.group}>
						<div className="rail-group">{t(GROUP_LABEL_KEY[section.group])}</div>
						{sectionIndex > 0 && <span aria-hidden="true" className="rail-sep" />}
						{section.items.map(({ key, href, icon: Icon }) => {
							const active = isDashboardNavActive(pathname, { key, href }, nav)
							const label = key === 'products' ? t('sales') : key === 'integrations' ? t('channelsHub') : getDashboardModuleLabel(key, businessType, locale, t(key))
							const status = navStatus?.[key]
							const count = key === 'conversations' ? handedOffCount : status?.tone === 'alert' ? status.count ?? 0 : 0
							const badge = count > 0
							return (
								<Link
									key={key}
									href={key === 'agents' && agentHref ? agentHref : href}
									aria-current={active ? 'page' : undefined}
									title={status ? `${label} · ${status.label}` : label}
									data-badge={badge ? 'true' : undefined}
									className="rail-link"
								>
									<Icon aria-hidden="true" strokeWidth={active ? 2.2 : 1.9} />
									<span className="rail-label">{label}</span>
									<span aria-hidden="true" className="rail-short">{short[key] ?? label}</span>
									{key === 'conversations' && handedOffCount > 0 && (
										<em className="rail-count" aria-label={fa ? `${nf.format(handedOffCount)} گفتگو سپرده به شما` : `${handedOffCount} handed to you`}>{handedOffCount > 99 ? `${nf.format(99)}+` : nf.format(handedOffCount)}</em>
									)}
									{key !== 'conversations' && status?.tone === 'alert' && status.count ? (
										<em className="rail-count quiet">{nf.format(status.count)}</em>
									) : null}
									{key !== 'conversations' && status && !(status.tone === 'alert' && status.count) && (
										key === 'instagram' && instagramLive && status.tone === 'live'
											? <i className="rail-live" aria-hidden="true" />
											: <NavStatusMark status={status} locale={locale} className="rail-live-mark ms-auto" />
									)}
									{key === 'instagram' && instagramLive && !status && <i className="rail-live" aria-hidden="true" />}
									{newModules.includes(key) && !active && <span className="rail-new">{t('newLabel')}</span>}
								</Link>
							)
						})}
					</Fragment>
				))}
			</nav>

			<div className="rail-foot">
				<Link href="/billing" className="rail-me" title={`${account.planTitle} · ${planText}`} aria-label={`${account.planTitle}، ${planText}`}>
					<DaysRing account={account} size={34} />
					<span className="rail-me-text">
						<b>{account.planTitle}</b>
						<small className={urgency === 'ok' ? undefined : 'rail-urgent'}>
							{urgency !== 'ok' ? <span className={urgency === 'soon' ? 'text-amber-700' : 'text-red-700'}>{planText}</span> : planText}
						</small>
					</span>
				</Link>
				<form action={async () => window.location.assign(await logout())} data-vigent-logout="">
					<button type="submit" className="rail-out" aria-label={t('logout')} title={t('logout')}>
						<LogOut className="h-[17px] w-[17px] rtl:rotate-180" aria-hidden="true" />
					</button>
				</form>
			</div>
		</aside>
	)
}
