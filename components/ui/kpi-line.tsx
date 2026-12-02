import { cn } from '@/lib/utils'

/**
 * BK-x1 — one row of a section's numbers (bookings, services, courses):
 * value over label, a hairline between cells, always one line. On phones
 * the cells are tighter so four still fit 360px.
 */
export interface KpiLineItem {
	label: string
	value: number | string
	tone?: 'warn'
}

export function KpiLine({ items, locale, className }: { items: KpiLineItem[]; locale: 'fa' | 'en'; className?: string }) {
	const nf = new Intl.NumberFormat(locale === 'fa' ? 'fa-IR' : 'en-US')
	return (
		<dl className={cn('kpi-line', className)}>
			{items.map((item) => (
				<div key={item.label} className="flex min-w-0 flex-col-reverse px-1.5 py-2 text-center sm:px-3 sm:py-2.5">
					<dt className="truncate text-[11.5px] text-[var(--text-muted)] sm:text-[12px]">{item.label}</dt>
					<dd className={cn('text-[16px] font-bold leading-6 tabular-nums sm:text-lg sm:leading-7', item.tone === 'warn' ? 'text-amber-700' : 'text-[var(--text-primary)]')}>
						{typeof item.value === 'number' ? nf.format(item.value) : item.value}
					</dd>
				</div>
			))}
		</dl>
	)
}
