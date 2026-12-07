import {
	LayoutDashboard,
	Bot,
	Package,
	BriefcaseBusiness,
	MessagesSquare,
	Users,
	Plug,
	CreditCard,
	Settings,
	CalendarDays,
	BarChart3,
	Camera,
	GraduationCap,
	WalletCards,
	Store,
} from '@/components/ui/icons'
import {
	collapseDashboardNavigationModules,
	getDashboardNavigationModules,
	type CapabilityKey,
	type DashboardModuleKey,
} from '@/lib/verticals/registry'

// Shared dashboard navigation, consumed by both the desktop Sidebar and the
// mobile drawer (MobileNav) so the two never drift out of sync.
const NAV_ITEMS = {
	overview: { key: 'overview', href: '/overview', icon: LayoutDashboard },
	agents: { key: 'agents', href: '/agents', icon: Bot },
	products: { key: 'products', href: '/products', icon: Package },
	services: { key: 'services', href: '/services', icon: BriefcaseBusiness },
	appointments: { key: 'appointments', href: '/appointments', icon: CalendarDays },
	courses: { key: 'courses', href: '/courses', icon: GraduationCap },
	conversations: { key: 'conversations', href: '/conversations', icon: MessagesSquare },
	contacts: { key: 'contacts', href: '/contacts', icon: Users },
	analytics: { key: 'analytics', href: '/analytics', icon: BarChart3 },
	instagram: { key: 'instagram', href: '/instagram', icon: Camera },
	payments: { key: 'payments', href: '/payments', icon: WalletCards },
	store: { key: 'store', href: '/store', icon: Store },
	integrations: { key: 'integrations', href: '/integrations', icon: Plug },
	billing: { key: 'billing', href: '/billing', icon: CreditCard },
	settings: { key: 'settings', href: '/settings', icon: Settings },
} as const satisfies Record<DashboardModuleKey, {
	key: DashboardModuleKey
	href: string
	icon: typeof LayoutDashboard
}>

export function getDashboardNavForProfile(capabilities: readonly CapabilityKey[] = []) {
	return getDashboardNavigationModules(capabilities).map((module) => NAV_ITEMS[module])
}

/**
 * The WooCommerce tab exists only while a store is connected: it is not part
 * of any capability, so the shells add it from what the layout found.
 */
export function withStoreNav<T extends { key: DashboardModuleKey }>(items: readonly T[], storeConnected: boolean): Array<T | (typeof NAV_ITEMS)['store']> {
	// The payment gateway and the WooCommerce store keep their own rail rows.
	if (!storeConnected || items.some((item) => item.key === 'store')) return [...items]
	const at = items.findIndex((item) => item.key === 'payments')
	const next: Array<T | (typeof NAV_ITEMS)['store']> = [...items]
	next.splice(at >= 0 ? at + 1 : next.length, 0, NAV_ITEMS.store)
	return next
}

export function getDashboardNavFromModules(modules: readonly DashboardModuleKey[]) {
	return collapseDashboardNavigationModules(modules).map((module) => NAV_ITEMS[module]).filter(Boolean)
}

// The rail groups modules by job so a long vertical profile still scans in
// three short runs. Order inside a group keeps the vertical's own order,
// except a group's lead row, which always opens it.
export type DashboardNavGroup = 'daily' | 'business' | 'account'

const NAV_GROUP: Record<DashboardModuleKey, DashboardNavGroup> = {
	overview: 'daily',
	conversations: 'daily',
	contacts: 'daily',
	appointments: 'daily',
	courses: 'daily',
	analytics: 'daily',
	products: 'business',
	services: 'business',
	instagram: 'business',
	payments: 'business',
	store: 'business',
	agents: 'business',
	// D-1: connecting channels is part of setting the agent up, so «اتصال‌ها»
	// sits under «ایجنت» in «کسب‌وکار», not with the plan and settings.
	integrations: 'business',
	billing: 'account',
	settings: 'account',
}

const GROUP_ORDER: DashboardNavGroup[] = ['daily', 'business', 'account']

// The agent is what the business runs on, so it heads «کسب‌وکار», and its
// connections come right after it.
const GROUP_LEAD: Partial<Record<DashboardNavGroup, DashboardModuleKey[]>> = { business: ['agents', 'integrations'] }

export function groupDashboardNav<T extends { key: DashboardModuleKey }>(items: readonly T[]) {
	return GROUP_ORDER
		.map((group) => {
			const rows = items.filter((item) => NAV_GROUP[item.key] === group)
			const leads = (GROUP_LEAD[group] ?? []).flatMap((key) => rows.filter((item) => item.key === key))
			return { group, items: [...leads, ...rows.filter((item) => !leads.includes(item))] }
		})
		.filter((section) => section.items.length > 0)
}

/** Every page that lives under the «فروش» row (products, orders, requests). */
export const SALES_PATHS = ['/products'] as const

/** D-9: every page that lives under the «اتصال‌ها» row. */
const AGENT_CONNECTIONS = /^\/agents\/[^/]+\/channels(\/|$)/

export const CHANNEL_PATHS = ['/integrations', '/instagram'] as const

/**
 * The rail row is current on its own path, or on any sales tab for «فروش».
 * «اتصال‌ها» claims /instagram only when the menu has no Instagram row of its own.
 */
export function isDashboardNavActive(pathname: string, item: { key: DashboardModuleKey; href: string }, nav: readonly { key: DashboardModuleKey }[] = []): boolean {
	// An agent's connections page is where «اتصال‌ها» lands with a single agent.
	if (AGENT_CONNECTIONS.test(pathname)) {
		if (item.key === 'integrations') return true
		if (item.key === 'agents') return false
	}
	const channelPaths: readonly string[] = nav.some((row) => row.key === 'instagram') ? ['/integrations'] : CHANNEL_PATHS
	const bases: readonly string[] = item.key === 'products' ? SALES_PATHS : item.key === 'integrations' ? channelPaths : [item.href]
	return bases.some((base) => pathname === base || pathname.startsWith(`${base}/`))
}
