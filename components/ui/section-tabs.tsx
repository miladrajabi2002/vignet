'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'
import { useLocale } from 'next-intl'
import { useEdgeFade } from '@/lib/hooks/use-edge-fade'
import { NavigationCountBadge } from '@/components/ui/navigation-count-badge'
import { cn } from '@/lib/utils'

/**
 * SH-E2 / SH-x2 — the one row of section tabs in the user panel (agent,
 * payment gateway, sales, connections, bookings, contacts, a customer).
 *
 *  - Ink text over a 2px ink line. The line slides to the tab you pick as
 *    soon as you tap it, before the next page has loaded.
 *  - One row that scrolls sideways when the tabs don't fit; the current tab
 *    is brought into view, and a tab with something waiting that is out of
 *    view leaves a dot at that edge (AG-x3).
 *  - Sticks under the header (its offset follows the header's compact
 *    height); once stuck it is a white strip, edge to edge, right under it.
 *  - `trailing` sits at the end of the row (a settings gear, a view switch).
 *
 * Items are links (`href`) for pages, or buttons (`onSelect`) for views
 * inside one page. Styles: app/globals.css, "Panel shell".
 */
export interface SectionTabItem {
	key: string
	label: string
	icon?: LucideIcon
	/** A page: the tab is a link. */
	href?: string
	/** Other paths that belong to this tab. */
	also?: string[]
	/** Match `href` exactly (the section's own root page). */
	exact?: boolean
	/** A count of things waiting for the owner on this tab. */
	badge?: number
	/** A plain total beside the label (how many customers, …). */
	count?: number
	/** A small amber dot: something on this tab is not complete. */
	incomplete?: boolean
}

export function SectionTabs({
	items,
	label,
	active,
	onSelect,
	trailing,
	sticky = true,
	tight = false,
	className,
}: {
	items: SectionTabItem[]
	/** Accessible name of the row. */
	label: string
	/** The current tab, when the page knows it better than the URL does. */
	active?: string
	/** View tabs inside one page: called instead of following a link. */
	onSelect?: (key: string) => void
	trailing?: ReactNode
	sticky?: boolean
	/** Right under a head card: a 4px gap whatever the page's spacing. */
	tight?: boolean
	className?: string
}) {
	const pathname = usePathname()
	const locale = useLocale()
	const fa = locale !== 'en'
	const row = useRef<HTMLDivElement>(null)
	const line = useRef<HTMLSpanElement>(null)
	const bar = useRef<HTMLDivElement>(null)
	const sentinel = useRef<HTMLSpanElement>(null)
	const [pending, setPending] = useState<string | null>(null)
	const [edges, setEdges] = useState<{ start: boolean; end: boolean }>({ start: false, end: false })
	useEdgeFade(row)

	const fromPath = items.find((item) => {
		if (!item.href) return false
		const path = item.href.split('?')[0]
		if (item.exact) return pathname === path
		return [path, ...(item.also ?? [])].some((p) => pathname === p || pathname.startsWith(`${p}/`))
	})?.key
	// No match (a page outside the tabs): no tab is current and the line hides.
	const current = pending ?? active ?? fromPath

	// The page arrived: the URL speaks again.
	useEffect(() => setPending(null), [pathname, active])

	// The line under the current tab, and the tab brought into view.
	useLayoutEffect(() => {
		const scroller = row.current
		const el = line.current
		if (!scroller || !el) return
		const place = () => {
			const tab = scroller.querySelector<HTMLElement>(`[data-tab="${CSS.escape(current ?? '')}"]`)
			if (!tab) {
				el.style.opacity = '0'
				return
			}
			const inset = 10
			const width = Math.max(8, tab.offsetWidth - inset * 2)
			el.style.opacity = '1'
			el.style.transform = `translateX(${tab.offsetLeft + inset}px) scaleX(${width / 100})`
		}
		place()
		const tab = scroller.querySelector<HTMLElement>(`[data-tab="${CSS.escape(current ?? '')}"]`)
		if (tab && scroller.scrollWidth > scroller.clientWidth) {
			const a = scroller.getBoundingClientRect()
			const b = tab.getBoundingClientRect()
			if (b.left < a.left + 24 || b.right > a.right - 24) {
				scroller.scrollBy({ left: (b.left + b.right - a.left - a.right) / 2, behavior: el.hasAttribute('data-instant') ? 'auto' : 'smooth' })
			}
		}
		const frame = requestAnimationFrame(() => el.removeAttribute('data-instant'))
		const resize = new ResizeObserver(place)
		resize.observe(scroller)
		return () => {
			cancelAnimationFrame(frame)
			resize.disconnect()
		}
	}, [current, items.length])

	// A waiting tab that has scrolled out of the row leaves a dot at that edge.
	const flagged = items.filter((item) => (item.badge ?? 0) > 0).map((item) => item.key).join(',')
	useEffect(() => {
		const scroller = row.current
		if (!scroller || !flagged) {
			setEdges({ start: false, end: false })
			return
		}
		let frame = 0
		const check = () => {
			frame = 0
			const a = scroller.getBoundingClientRect()
			const rtl = getComputedStyle(scroller).direction === 'rtl'
			let start = false
			let end = false
			for (const key of flagged.split(',')) {
				const tab = scroller.querySelector<HTMLElement>(`[data-tab="${CSS.escape(key)}"]`)
				if (!tab) continue
				const b = tab.getBoundingClientRect()
				const center = (b.left + b.right) / 2
				const left = center < a.left + 8
				const right = center > a.right - 8
				if (left || right) {
					// Logical edges: the start is on the right in RTL.
					if (left === rtl) end = true
					else start = true
				}
			}
			setEdges((prev) => (prev.start === start && prev.end === end ? prev : { start, end }))
		}
		const schedule = () => {
			if (!frame) frame = requestAnimationFrame(check)
		}
		check()
		scroller.addEventListener('scroll', schedule, { passive: true })
		window.addEventListener('resize', schedule)
		return () => {
			cancelAnimationFrame(frame)
			scroller.removeEventListener('scroll', schedule)
			window.removeEventListener('resize', schedule)
		}
	}, [flagged])

	// Stuck under the header: the row turns into a white bar. (Read on
	// scroll, not with an observer: the sticking line moves with the header.)
	useEffect(() => {
		const mark = sentinel.current
		const el = bar.current
		if (!sticky || !mark || !el) return
		let frame = 0
		const check = () => {
			frame = 0
			const line = parseFloat(getComputedStyle(el).top) || 0
			el.toggleAttribute('data-stuck', mark.getBoundingClientRect().top < line - 1)
		}
		const schedule = () => {
			if (!frame) frame = requestAnimationFrame(check)
		}
		check()
		window.addEventListener('scroll', schedule, { passive: true })
		window.addEventListener('resize', schedule)
		return () => {
			cancelAnimationFrame(frame)
			window.removeEventListener('scroll', schedule)
			window.removeEventListener('resize', schedule)
		}
	}, [sticky])

	const numbers = fa ? 'fa-IR' : 'en-US'

	return (
		<>
			{sticky && <span ref={sentinel} aria-hidden="true" className={cn('block h-px', tight && '!mt-1')} />}
			<div ref={bar} data-static={sticky ? undefined : ''} className={cn('section-tabs flex min-w-0 items-stretch', sticky ? '!-mt-px' : tight && '!mt-1', className)}>
				<div ref={row} role={onSelect ? 'tablist' : undefined} aria-label={label} className="section-tabs-row flex-1">
					<span ref={line} aria-hidden="true" data-instant="" className="section-tabs-line" />
					{items.map((item) => {
						const Icon = item.icon
						const selected = item.key === current
						const inner = (
							<>
								{Icon && (
									<span className="relative">
										<Icon className="h-[1.05rem] w-[1.05rem] shrink-0" strokeWidth={selected ? 2.2 : 1.9} aria-hidden="true" />
										{item.incomplete && <span aria-hidden="true" className="absolute -end-1 -top-1 size-2 rounded-full bg-amber-500 ring-2 ring-white" />}
									</span>
								)}
								<span>{item.label}</span>
								{typeof item.count === 'number' && (
									<span className="font-medium tabular-nums text-[var(--text-muted)]">{new Intl.NumberFormat(numbers).format(item.count)}</span>
								)}
								{(item.badge ?? 0) > 0 && (
									<NavigationCountBadge
										count={item.badge!}
										active={selected}
										locale={numbers}
										label={fa ? 'منتظر شما' : 'Waiting for you'}
									/>
								)}
								{item.incomplete && <span className="sr-only">{fa ? '(کامل نیست)' : '(incomplete)'}</span>}
							</>
						)
						if (onSelect || !item.href) {
							return (
								<button
									key={item.key}
									type="button"
									role="tab"
									data-tab={item.key}
									aria-selected={selected}
									onClick={() => onSelect?.(item.key)}
									className="section-tab"
								>
									{inner}
								</button>
							)
						}
						return (
							<Link
								key={item.key}
								href={item.href}
								data-tab={item.key}
								aria-current={selected ? 'page' : undefined}
								onClick={(event) => {
									if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return
									if (!selected) setPending(item.key)
								}}
								className="section-tab"
							>
								{inner}
							</Link>
						)
					})}
				</div>
				{trailing && <div className="section-tabs-trail">{trailing}</div>}
				{edges.start && <span aria-hidden="true" className="section-tabs-edge" style={{ insetInlineStart: '0.125rem' }} />}
				{edges.end && <span aria-hidden="true" className="section-tabs-edge" style={{ insetInlineEnd: trailing ? '3rem' : '0.125rem' }} />}
			</div>
		</>
	)
}

/** A tab's content: fades in when the tab changes (ط۱۶). */
export function SectionPanel({ children, className }: { children: ReactNode; className?: string }) {
	const pathname = usePathname()
	return (
		<div key={pathname} className={cn('section-panel', className)}>
			{children}
		</div>
	)
}
