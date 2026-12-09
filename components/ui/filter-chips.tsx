'use client'

import Link from 'next/link'
import { useRef } from 'react'
import { useLocale } from 'next-intl'
import { useEdgeFade } from '@/lib/hooks/use-edge-fade'
import { cn } from '@/lib/utils'

/**
 * SH-H2 — a list's status filter: one row of chips, each with its count.
 * Narrowing a list is a chip; moving to another page is a section tab
 * (SectionTabs). Rarely used filters stay in the list's filter sheet.
 *
 * Chips are links (`href`, the filter lives in the URL) or toggles
 * (`onSelect`). Styles: app/globals.css, "Panel shell".
 */
export interface FilterChipItem {
	key: string
	label: string
	count?: number | null
	href?: string
	/** The count is something waiting for the owner (red). */
	alert?: boolean
}

export function FilterChips({
	items,
	active,
	onSelect,
	label,
	className,
	variant = 'row',
}: {
	items: FilterChipItem[]
	active: string
	onSelect?: (key: string) => void
	label: string
	className?: string
	/**
	 * `segmented`: one grey track with the picked option raised that never
	 * scrolls sideways (options share the row by width, wrapping only when
	 * they can't fit); counts stay after the labels.
	 */
	variant?: 'row' | 'segmented'
}) {
	const row = useRef<HTMLDivElement>(null)
	useEdgeFade(row)
	const nf = new Intl.NumberFormat(useLocale() === 'en' ? 'en-US' : 'fa-IR')

	return (
		<div
			ref={row}
			role="group"
			aria-label={label}
			data-variant={variant === 'segmented' ? 'segmented' : undefined}
			className={cn('filter-chips', className)}
		>
			{items.map((item) => {
				const selected = item.key === active
				const inner = (
					<>
						<span className="filter-chip-label">{item.label}</span>
						{typeof item.count === 'number' && item.count > 0 && (
							<span className="filter-chip-count" data-alert={item.alert || undefined}>
								{item.count > 999 ? `${nf.format(999)}+` : nf.format(item.count)}
							</span>
						)}
					</>
				)
				if (item.href && !onSelect) {
					return (
						<Link key={item.key} data-key={item.key} href={item.href} scroll={false} aria-current={selected ? 'true' : undefined} className="filter-chip spatial-press">
							{inner}
						</Link>
					)
				}
				return (
					<button key={item.key} data-key={item.key} type="button" aria-pressed={selected} onClick={() => onSelect?.(item.key)} className="filter-chip spatial-press">
						{inner}
					</button>
				)
			})}
		</div>
	)
}
