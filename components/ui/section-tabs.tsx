'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import type { LucideIcon } from '@/components/ui/icons'
import { useLocale } from 'next-intl'
import { useEdgeFade } from '@/lib/hooks/use-edge-fade'
import { NavigationCountBadge } from '@/components/ui/navigation-count-badge'
import { revealTabContent, tabDirection } from '@/components/ui/tab-panel'
import { cn } from '@/lib/utils'
import { scrollBoxBy } from '@/lib/scroll-box'

/** The switch a tab click asked for, read by the row that shows the result. */
let lastSwitch: { to: string; dir: number; at: number } | null = null

function noteTabSwitch(to: string, dir: number) {
	lastSwitch = { to, dir, at: Date.now() }
}

/** The switch that brought `key` up, if it was asked for in the last 10s; read once. */
function takeTabSwitch(key: string) {
	const sw = lastSwitch
	if (!sw || sw.to !== key || Date.now() - sw.at > 10000) return null
	lastSwitch = null
	return sw
}

/**
 * The page under the row: what follows it in its parent or, when the row sits
 * alone in a wrapper, what follows the wrapper.
 */
function pageBelow(bar: HTMLElement) {
	let node: Element = bar
	while (!node.nextElementSibling && node.parentElement && !node.parentElement.classList.contains('dashboard-main')) node = node.parentElement
	const below: HTMLElement[] = []
	for (let el = node.nextElementSibling; el; el = el.nextElementSibling) {
		if (el instanceof HTMLElement) below.push(el)
	}
	return below
}

/**
 * A tab page that arrives with its own head: the panel's page entrance
 * (.dashboard-main > *, a fade from 55%) would replay on the whole page,
 * head and tabs included. A tab switch is not a new page, so it is skipped.
 */
function skipPageEntrance(bar: HTMLElement) {
	let node: HTMLElement = bar
	while (node.parentElement && !node.parentElement.classList.contains('dashboard-main')) node = node.parentElement
	if (node.parentElement) node.style.animation = 'none'
}

/** Tabs scrolled away (or stuck over the page): bring them back under the header. */
function keepTabsInView(anchor: HTMLElement, bar: HTMLElement) {
	const line = parseFloat(getComputedStyle(bar).scrollMarginTop) || 0
	const top = anchor.getBoundingClientRect().top
	if (top < line - 1) window.scrollBy({ top: top - line, behavior: 'instant' })
}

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
 *
 * Switching (artifact «جابه‌جایی بین تب‌ها», option ج): the page under the
 * tabs is everything after the row in the same parent (or after its wrapper).
 *  - While the next tab's page is on its way, the old one stays on screen,
 *    dimmed, and the line pulses (from 120ms; routes keep the old page
 *    because no loading.tsx sits between the tabs and their pages).
 *  - When it lands, it slides 14px in from the side of the tab you picked
 *    and fades in (260ms; opacity only under reduced motion). This works
 *    whether the row stays mounted (a layout, a view switch) or is rendered
 *    again by the new page: the switch is noted when the tab is clicked.
 *  - The page does not jump to the top: if the tabs had scrolled away or
 *    were stuck, they come back to just under the header.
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
	const [waiting, setWaiting] = useState(false)
	const [edges, setEdges] = useState<{ start: boolean; end: boolean }>({ start: false, end: false })
	useEdgeFade(row)

	const fromPath = items.find((item) => {
		if (!item.href) return false
		const path = item.href.split('?')[0]
		if (item.exact) return pathname === path
		return [path, ...(item.also ?? [])].some((p) => pathname === p || pathname.startsWith(`${p}/`))
	})?.key
	// No match (a page outside the tabs): no tab is current and the line hides.
	const shown = active ?? fromPath
	const current = pending ?? shown

	// The page arrived: the URL speaks again.
	useEffect(() => {
		setPending(null)
		setWaiting(false)
	}, [pathname, active])

	// The next page is slow: the old one dims and the line pulses. A page
	// that never lands (offline, cancelled) gives the row back.
	useEffect(() => {
		if (!pending) return
		const dim = window.setTimeout(() => setWaiting(true), 120)
		const giveUp = window.setTimeout(() => {
			setPending(null)
			setWaiting(false)
		}, 8000)
		return () => {
			window.clearTimeout(dim)
			window.clearTimeout(giveUp)
		}
	}, [pending])

	// Waiting: the page under the row dims and stops taking taps (app/globals.css).
	useEffect(() => {
		const el = bar.current
		if (!waiting || !el) return
		const below = pageBelow(el)
		for (const part of below) part.setAttribute('data-tab-wait', '')
		return () => {
			for (const part of below) part.removeAttribute('data-tab-wait')
		}
	}, [waiting])

	// The tab you picked is showing: its page slides in, and the tabs stay in view.
	const revealed = useRef<string | undefined>(undefined)
	useLayoutEffect(() => {
		const before = revealed.current
		revealed.current = shown
		if (!shown || before === shown) return
		const sw = takeTabSwitch(shown)
		const el = bar.current
		if (!sw || !el) return
		skipPageEntrance(el)
		keepTabsInView(sentinel.current ?? el, el)
		for (const part of pageBelow(el)) revealTabContent(part, sw.dir)
	}, [shown])

	const noteSwitch = (key: string) => noteTabSwitch(key, current ? tabDirection(items.map((item) => item.key), current, key) : 0)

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
				scrollBoxBy(scroller, { left: (b.left + b.right - a.left - a.right) / 2 }, el.hasAttribute('data-instant') ? 'auto' : 'smooth')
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

	// Stuck under the header (phones): the row joins the header's solid strip. (Read on
	// scroll, not with an observer: the sticking line moves with the header.)
	useEffect(() => {
		const mark = sentinel.current
		const el = bar.current
		if (!sticky || !mark || !el) return
		let frame = 0
		const check = () => {
			frame = 0
			// Desktop keeps the row in the page (position is not sticky there).
			const style = getComputedStyle(el)
			const line = parseFloat(style.top) || 0
			el.toggleAttribute('data-stuck', style.position === 'sticky' && mark.getBoundingClientRect().top < line - 1)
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
			<div ref={bar} data-static={sticky ? undefined : ''} data-wait={waiting ? '' : undefined} className={cn('section-tabs flex min-w-0 items-stretch', sticky ? '!-mt-px' : tight && '!mt-1', className)}>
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
									onClick={() => {
										if (!selected) noteSwitch(item.key)
										onSelect?.(item.key)
									}}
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
								scroll={false}
								data-tab={item.key}
								aria-current={selected ? 'page' : undefined}
								onClick={(event) => {
									if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return
									if (selected) return
									noteSwitch(item.key)
									setPending(item.key)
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
