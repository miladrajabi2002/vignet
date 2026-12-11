'use client'

import { useEffect, useState, useTransition, type ReactNode } from 'react'
import { useRouter } from 'next/navigation'
import { X } from '@/components/ui/icons'
import { FilterChips, type FilterChipItem } from '@/components/ui/filter-chips'
import { SearchFieldIcon } from '@/components/ui/search-field-icon'
import { useUrlSearchInput } from '@/lib/hooks/use-url-search-input'

/**
 * The payments list's filter bar (owner's picks P1, P4-A, P5-A): the search
 * (`?q=`, a customer, an order code or an amount) and the statuses as one
 * segmented track (`?f=`), both sent to the URL 280ms after the last change,
 * as on the orders page. Phones draw it on the page colour over the list
 * card (app/panel.css, .py-filters); from 768px it is the top of the card,
 * with `end` (the count and bulk delete) at the far side.
 */
export function PaymentsSearchForm({
	defaultQuery,
	defaultFilter,
	filters,
	labels,
	action,
	end,
}: {
	defaultQuery: string
	/** '' for all. */
	defaultFilter: string
	filters: FilterChipItem[]
	labels: { search: string; placeholder: string; clear: string; filter: string }
	/** Phones: the one square button at the end of the search row, as the conversations filter button. */
	action?: ReactNode
	end?: ReactNode
}) {
	const router = useRouter()
	const [query, setQuery, markSent] = useUrlSearchInput(defaultQuery)
	const [filter, setFilter] = useState(defaultFilter)
	const [searching, startSearch] = useTransition()

	useEffect(() => {
		setFilter(defaultFilter)
	}, [defaultFilter])

	useEffect(() => {
		const trimmed = query.trim()
		if (trimmed === defaultQuery.trim() && filter === defaultFilter) return
		const timer = window.setTimeout(() => {
			const params = new URLSearchParams()
			if (trimmed) params.set('q', trimmed)
			if (filter) params.set('f', filter)
			if (trimmed !== defaultQuery.trim()) markSent(trimmed)
			startSearch(() => {
				const search = params.toString()
				router.replace(search ? `/payments?${search}` : '/payments', { scroll: false })
			})
		}, 280)
		return () => window.clearTimeout(timer)
	}, [query, filter, defaultQuery, defaultFilter, router, markSent])

	return (
		<form action="/payments" method="get" role="search" onSubmit={(event) => event.preventDefault()} className="py-filters">
			<div className="py-search-row search-row">
			<div className="py-search relative min-w-0">
				<label htmlFor="payments-search" className="sr-only">{labels.search}</label>
				<SearchFieldIcon loading={searching} />
				<input
					id="payments-search"
					name="q"
					type="search"
					inputMode="search"
					value={query}
					maxLength={120}
					onChange={(event) => setQuery(event.target.value)}
					placeholder={labels.placeholder}
					className="input search-field min-h-11 w-full ps-9 pe-11 text-base sm:text-sm"
				/>
				{query ? (
					<button
						type="button"
						onClick={() => setQuery('')}
						aria-label={labels.clear}
						className="absolute end-0 top-1/2 inline-flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-btn text-[var(--text-muted)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--focus-ring)]"
					>
						<X className="h-4 w-4" aria-hidden="true" />
					</button>
				) : null}
			</div>
			{action ? <div className="py-search-action">{action}</div> : null}
			</div>
			<FilterChips variant="segmented" label={labels.filter} active={filter} onSelect={setFilter} items={filters} />
			{end ? <div className="py-filters-end">{end}</div> : null}
		</form>
	)
}
