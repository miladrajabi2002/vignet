import Link from 'next/link'
import { Fragment, type ReactNode } from 'react'
import { ChevronLeft, ChevronRight } from '@/components/ui/icons'
import { LinkPending } from '@/components/ui/link-pending'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'

/**
 * The one pager of the panel and the console (owner's pick PG-A, «ریل یکپارچه»).
 *
 * A grey rail like the segmented control: the current page is the ink pill and
 * the other numbers have no box. Server pages pass `href` and get links;
 * client lists pass `onPage` and get buttons. Without `totalPages` (the console
 * only knows whether there is a next page) the rail reads «صفحهٔ ۳». In a
 * container narrower than 30rem the numbers give way to «صفحهٔ ۵ از ۵۱» between
 * two 44px steps (`.ui-pager` in app/globals.css).
 *
 * No hooks and no server-only imports, so it renders on either side.
 */

export type PageSlot = number | 'gap'

/** Always seven slots once there are more than seven pages, so the rail never
 *  changes width as you page: 1 2 3 4 5 … 51 · 1 … 4 5 6 … 51 · 1 … 47 … 51. */
export function pageWindow(page: number, total: number): PageSlot[] {
	if (total <= 7) return Array.from({ length: Math.max(0, total) }, (_, index) => index + 1)
	const current = Math.min(Math.max(1, page), total)
	let start = current - 1
	let end = current + 1
	if (current <= 4) {
		start = 1
		end = 5
	} else if (current >= total - 3) {
		start = total - 4
		end = total
	}
	const slots: PageSlot[] = []
	if (start > 1) {
		slots.push(1)
		if (start > 2) slots.push('gap')
	}
	for (let index = start; index <= end; index++) slots.push(index)
	if (end < total) {
		if (end < total - 1) slots.push('gap')
		slots.push(total)
	}
	return slots
}

export type PagerLabels = {
	/** The nav's name for screen readers. */
	nav: string
	previous: string
	next: string
	/** «صفحهٔ ۵» — the page alone, before «از ۵۱». */
	page: (page: string) => string
	/** «از ۵۱». */
	of: (total: string) => string
}

export const PAGER_LABELS_FA: PagerLabels = {
	nav: 'صفحه‌بندی',
	previous: 'صفحهٔ قبل',
	next: 'صفحهٔ بعد',
	page: (page) => `صفحهٔ ${page}`,
	of: (total) => `از ${total}`,
}

export const PAGER_LABELS_EN: PagerLabels = {
	nav: 'Pagination',
	previous: 'Previous page',
	next: 'Next page',
	page: (page) => `Page ${page}`,
	of: (total) => `of ${total}`,
}

type PagerProps = {
	page: number
	/** Leave out when the total is unknown; `hasNext` then decides the next step. */
	totalPages?: number
	hasNext: boolean
	labels: PagerLabels
	numberLocale: string
	/** Range line («نمایش ۱–۲۰ از ۱٬۲۷۲ مشتری»): at the start on wide lists, under the rail on narrow ones. */
	summary?: ReactNode
	className?: string
} & ({ href: (page: number) => string; onPage?: never } | { onPage: (page: number) => void; href?: never })

export function Pager(props: PagerProps) {
	const { page, totalPages, hasNext, labels, numberLocale, summary, className } = props
	const hasTotal = typeof totalPages === 'number' && totalPages > 0
	if (hasTotal ? totalPages <= 1 : page <= 1 && !hasNext) return null

	const format = (value: number) => value.toLocaleString(numberLocale)
	const canNext = hasTotal ? page < totalPages : hasNext

	const target = (to: number, enabled: boolean, className: string, children: ReactNode, extra: { label?: string; current?: boolean } = {}) => {
		const common = {
			className: cn('ui-pager-btn spatial-press', className),
			'aria-label': extra.label,
			'aria-current': extra.current ? ('page' as const) : undefined,
		}
		if ('onPage' in props && props.onPage) {
			const onPage = props.onPage
			return (
				<button type="button" {...common} disabled={!enabled} onClick={extra.current ? undefined : () => onPage(to)}>
					{children}
				</button>
			)
		}
		if (!enabled) return <span {...common} aria-disabled="true">{children}</span>
		return (
			<Link {...common} href={props.href!(to)}>
				{children}
				<LinkPending />
			</Link>
		)
	}

	const count = (
		<>
			{labels.page(format(page))}
			{hasTotal ? <span className="ui-pager-of"> {labels.of(format(totalPages))}</span> : null}
		</>
	)

	return (
		<nav aria-label={labels.nav} className={cn('ui-pager', summary ? 'ui-pager--summary' : null, className)}>
			<div className="ui-pager-in">
				{summary ? <p className="ui-pager-summary">{summary}</p> : null}
				<div className="ui-pager-rail">
					{target(page - 1, page > 1, 'ui-pager-step', <ChevronRight className="h-4 w-4 ltr:rotate-180" aria-hidden="true" />, { label: labels.previous })}
					{hasTotal ? (
						<span className="ui-pager-nums">
							{pageWindow(page, totalPages).map((slot, index) =>
								slot === 'gap' ? (
									<span key={`gap-${index}`} className="ui-pager-gap" aria-hidden="true">…</span>
								) : (
									<Fragment key={slot}>
										{target(slot, true, 'ui-pager-num num-center', format(slot), { current: slot === page, label: labels.page(format(slot)) })}
									</Fragment>
								),
							)}
						</span>
					) : null}
					<span className={cn('ui-pager-count', hasTotal ? 'ui-pager-count--compact' : null)}>{count}</span>
					{target(page + 1, canNext, 'ui-pager-step', <ChevronLeft className="h-4 w-4 ltr:rotate-180" aria-hidden="true" />, { label: labels.next })}
				</div>
			</div>
		</nav>
	)
}

/** The range line for `summary`: «نمایش ۲۱–۴۰ از ۱٬۲۷۲ مشتری». */
export function PagerRange({ page, pageSize, total, noun, fa }: { page: number; pageSize: number; total: number; noun: string; fa: boolean }) {
	const nf = new Intl.NumberFormat(fa ? 'fa-IR' : 'en-US')
	const from = Math.min(total, (page - 1) * pageSize + 1)
	const to = Math.min(total, page * pageSize)
	const span = <b className="font-semibold text-[var(--text-primary)]">{nf.format(from)}–{nf.format(to)}</b>
	return fa ? <>نمایش {span} از {nf.format(total)} {noun}</> : <>Showing {span} of {nf.format(total)} {noun}</>
}

/** Loading shape of the pager: the rail pill, with the range line when the list has one. */
export function PagerSkeleton({ summary = false, delay = 0 }: { summary?: boolean; delay?: number }) {
	return (
		<div aria-hidden="true" className={cn('ui-pager', summary ? 'ui-pager--summary' : null)}>
			<div className="ui-pager-in">
				{summary ? (
					<span className="ui-pager-summary">
						<Skeleton delay={delay} className="inline-block h-3.5 w-40 rounded-full align-middle" />
					</span>
				) : null}
				<Skeleton delay={delay - 90} className="mx-auto h-11 w-[19rem] max-w-full rounded-full" />
			</div>
		</div>
	)
}
