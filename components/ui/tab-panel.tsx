'use client'

import { forwardRef, useLayoutEffect, useRef, type HTMLAttributes, type MutableRefObject } from 'react'

/*
 * How a tab's content arrives (artifact «جابه‌جایی بین تب‌ها», option ج):
 * it slides 14px in from the side of the tab you picked and fades in, 260ms
 * on the panel's enter curve (--ease-enter); under reduced motion it only fades (120ms). A later
 * tab sits to the left in RTL, so its content comes in from the left.
 *
 * Route tabs (SectionTabs) run this on the page under the row; view tabs
 * inside one page wrap their content in <TabPanel>.
 */

const SLIDE_PX = 14

/**
 * Moves with `left` on a relative box, not a transform, so a fixed button or
 * bar inside the content stays pinned to the screen while it moves.
 * `dir` is +1 for a later tab, -1 for an earlier one, 0 to only fade.
 */
export function revealTabContent(el: HTMLElement, dir: number) {
	const position = getComputedStyle(el).position
	if (position !== 'static' && position !== 'relative') return
	if (el.offsetHeight === 0) return
	const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
	const rtl = getComputedStyle(el).direction === 'rtl'
	const dx = reduce || !dir ? 0 : dir * (rtl ? -1 : 1) * SLIDE_PX
	const lift = position === 'static'
	if (lift) el.style.position = 'relative'
	const motion = el.animate(
		[{ opacity: 0, left: `${dx}px` }, { opacity: 1, left: '0px' }],
		{ duration: reduce ? 120 : 260, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' },
	)
	const done = () => {
		if (lift) el.style.position = ''
	}
	motion.onfinish = done
	motion.oncancel = done
}

/** Direction from one tab to another in the row's order (0 when either is unknown). */
export function tabDirection(order: readonly string[], from: string, to: string) {
	const a = order.indexOf(from)
	const b = order.indexOf(to)
	return a < 0 || b < 0 ? 0 : Math.sign(b - a)
}

/**
 * View tabs whose panels are already on the page (each its own element,
 * hidden or not): when `tabKey` changes, `target()` (the new tab's panel)
 * slides in. Nothing moves on first render.
 */
export function useTabReveal(tabKey: string, order: readonly string[], target: () => HTMLElement | null) {
	const shown = useRef(tabKey)
	useLayoutEffect(() => {
		const before = shown.current
		shown.current = tabKey
		if (before === tabKey) return
		const el = target()
		if (el) revealTabContent(el, tabDirection(order, before, tabKey))
		// `order` and `target` belong to the row; only a new tab should move anything.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [tabKey])
}

/**
 * The content of view tabs inside one page. When `tabKey` changes, the new
 * content slides in from the side of the tab that was picked (by its place
 * in `order`). Nothing moves on first render.
 */
export const TabPanel = forwardRef<HTMLDivElement, HTMLAttributes<HTMLDivElement> & { tabKey: string; order: readonly string[] }>(
	function TabPanel({ tabKey, order, children, ...rest }, forwarded) {
		const ref = useRef<HTMLDivElement | null>(null)
		useTabReveal(tabKey, order, () => ref.current)
		return (
			<div
				{...rest}
				ref={(node) => {
					ref.current = node
					if (typeof forwarded === 'function') forwarded(node)
					else if (forwarded) (forwarded as MutableRefObject<HTMLDivElement | null>).current = node
				}}
			>
				{children}
			</div>
		)
	},
)
