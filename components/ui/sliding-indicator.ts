'use client'

import { useCallback, useEffect, useLayoutEffect, useRef, type RefObject } from 'react'
import { usePathname } from 'next/navigation'

/*
 * One card behind the current item of a group (the rail, the phone's bottom
 * bar, segmented tabs) that slides to the item you pick, on the section
 * tabs' curve (280ms, --ease-move). Shared by components/dashboard/
 * rail-motion.tsx and components/ui/segment-indicator.tsx.
 */

const CURRENT_ATTRS = ['aria-current', 'aria-selected', 'aria-checked', 'aria-pressed', 'data-active']

function isCurrent(row: HTMLElement) {
	return (
		row.getAttribute('aria-current') === 'page' ||
		row.getAttribute('aria-selected') === 'true' ||
		row.getAttribute('aria-checked') === 'true' ||
		row.getAttribute('aria-pressed') === 'true' ||
		row.getAttribute('data-active') === 'true'
	)
}

/**
 * Where `el` sits inside `box`, from layout offsets: transforms on the way
 * (a pressed row, a dialog still scaling in) and scrolling do not skew it.
 */
function offsetWithin(el: HTMLElement, box: HTMLElement) {
	let x = 0
	let y = 0
	let node: HTMLElement | null = el
	while (node && node !== box) {
		x += node.offsetLeft
		y += node.offsetTop
		const parent = node.offsetParent as HTMLElement | null
		if (parent && parent !== box) {
			x += parent.clientLeft
			y += parent.clientTop
		}
		node = parent
	}
	return node === box ? { x, y } : null
}

function reducedMotion() {
	return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

export type IndicatorOptions = {
	/** Rows that can be current: links (navigation) and, for the bar, its «more» button. */
	items: string
	/** The part of a row the card sits behind (the row itself when omitted). */
	anchor?: string
	/** Attribute marking the row the card is on, for its ink and weight. */
	onAttr: string
}

/**
 * One card behind the current row that slides to the row you pick as soon as
 * you pick it (280ms, --ease-move, the section tabs' curve), before the next
 * page has loaded. The container gets `data-indicator` once it is measured;
 * until then rows draw their own card. Pending rows carry `data-nav-pending`.
 */
export function useSlidingIndicator(containerRef: RefObject<HTMLElement | null>, cardRef: RefObject<HTMLElement | null>, { items, anchor, onAttr }: IndicatorOptions) {
	const pathname = usePathname()
	const placed = useRef(false)

	const place = useCallback((animate: boolean) => {
		const box = containerRef.current
		const card = cardRef.current
		if (!box || !card) return
		const rows = Array.from(box.querySelectorAll<HTMLElement>(items))
		const current = rows.filter(isCurrent)
		const pending = rows.find((row) => row.hasAttribute('data-nav-pending'))
		// One card stands for one choice: a group with several selected rows
		// (or none) keeps the rows' own look.
		const target = pending ?? (current.length === 1 ? current[0] : undefined)
		rows.forEach((row) => {
			if (row !== target) row.removeAttribute(onAttr)
		})
		const spot = target ? (anchor ? target.querySelector<HTMLElement>(anchor) : null) ?? target : null
		const at = spot ? offsetWithin(spot, box) : null
		if (!target || !spot || !at) {
			box.removeAttribute('data-indicator')
			return
		}
		target.setAttribute(onAttr, '')
		const { x, y } = at
		const still = !animate || !placed.current || reducedMotion()
		if (still) card.setAttribute('data-instant', '')
		card.style.width = `${spot.offsetWidth}px`
		card.style.height = `${spot.offsetHeight}px`
		card.style.transform = `translate(${x}px, ${y}px)`
		box.setAttribute('data-indicator', '')
		if (still) {
			void card.offsetWidth
			card.removeAttribute('data-instant')
		}
		placed.current = true
	}, [containerRef, cardRef, items, anchor, onAttr])

	// A new page: its row is current now, so nothing is pending any more.
	useLayoutEffect(() => {
		containerRef.current?.querySelectorAll('[data-nav-pending]').forEach((row) => row.removeAttribute('data-nav-pending'))
		place(true)
	}, [pathname, containerRef, place])

	useEffect(() => {
		const box = containerRef.current
		if (!box) return
		const rail = box.closest('.rail')
		let giveUp = 0
		const onClick = (event: MouseEvent) => {
			if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
			const link = (event.target as Element | null)?.closest<HTMLAnchorElement>('a')
			if (!link || !Array.from(box.querySelectorAll(items)).includes(link) || link.target === '_blank' || link.getAttribute('aria-current') === 'page') return
			box.querySelectorAll('[data-nav-pending]').forEach((other) => other.removeAttribute('data-nav-pending'))
			link.setAttribute('data-nav-pending', '')
			place(true)
			// A navigation that never lands (offline, cancelled) gives the card back.
			window.clearTimeout(giveUp)
			giveUp = window.setTimeout(() => {
				link.removeAttribute('data-nav-pending')
				place(true)
			}, 8000)
		}
		const replace = () => place(false)
		// A row turning current means the choice has landed: a button view
		// switch, the bar's «more», a link that only changes the query string,
		// or Back. Rows added or removed (a module switched on) re-measure.
		const watch = new MutationObserver((records) => {
			if (records.some((record) => record.type === 'attributes')) {
				window.clearTimeout(giveUp)
				box.querySelectorAll('[data-nav-pending]').forEach((row) => row.removeAttribute('data-nav-pending'))
			}
			place(true)
		})
		watch.observe(box, { subtree: true, childList: true, attributeFilter: CURRENT_ATTRS })
		box.addEventListener('click', onClick)
		rail?.addEventListener('rail:settled', replace)
		const resize = new ResizeObserver(replace)
		resize.observe(box)
		return () => {
			box.removeEventListener('click', onClick)
			rail?.removeEventListener('rail:settled', replace)
			resize.disconnect()
			watch.disconnect()
			window.clearTimeout(giveUp)
		}
	}, [containerRef, items, place])
}
