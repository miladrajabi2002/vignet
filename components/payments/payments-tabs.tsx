'use client'

import { CreditCard, ListChecks, PlugZap, Settings2, type LucideIcon } from '@/components/ui/icons'
import { SectionTabs } from '@/components/ui/section-tabs'

const ICONS: Record<string, LucideIcon> = {
	payments: ListChecks,
	cards: CreditCard,
	sites: PlugZap,
	settings: Settings2,
}

/**
 * PY-x1: the gateway's tabs are the shared SectionTabs (SH-E2), with the
 * waiting count on «پرداخت‌ها» and the amber «not complete» dot. Client-side,
 * so the icons never cross from the server shell.
 */
export function PaymentsTabs({
	label,
	active,
	items,
}: {
	label: string
	active: string
	items: Array<{ key: string; href: string; label: string; badge?: number; incomplete?: boolean }>
}) {
	return (
		<SectionTabs
			label={label}
			active={active}
			items={items.map((item) => ({ ...item, exact: item.href === '/payments', icon: ICONS[item.key] }))}
		/>
	)
}
