'use client'

import { useCallback, useLayoutEffect, useRef, type RefObject } from 'react'
import { EASE } from '@/lib/motion'
import { useSlidingIndicator } from '@/components/ui/sliding-indicator'

/*
 * Motion for the desktop rail, shared by the user panel (components/dashboard/
 * sidebar.tsx) and the owner console (app/(app)/admin/(dash)/admin-nav.tsx).
 * Styles: `.rail*` in app/panel.css.
 *
 *  - Folding: the rail's width and every row move on one 280ms curve in CSS.
 *    The workspace mark and the fold button change rows (side by side ↔
 *    stacked), which CSS cannot interpolate, so they FLIP from where they
 *    were; the header changes height with them, so the assistant pill and
 *    the menu below FLIP too instead of jumping. While a fold runs the rail
 *    carries `data-rail-fold`.
 *  - The open page's card is one element that slides to the row you pick as
 *    soon as you pick it (280ms, --ease-move, like SectionTabs' line), before
 *    the next page has loaded.
 *  - On the slim rail, names show in the panel's tooltip
 *    (components/ui/panel-tips.tsx), beside the icon.
 */

const FOLD_MS = 280
const SPATIAL = `cubic-bezier(${EASE.enter.join(', ')})`

function reducedMotion() {
	return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

/**
 * Returns `capture`: call it right before the rail folds or unfolds, so the
 * mark and the fold button can travel from where they were.
 */
export function useRailFold(railRef: RefObject<HTMLElement | null>, collapsed: boolean) {
	const before = useRef<Map<HTMLElement, DOMRect> | null>(null)
	const mounted = useRef(false)

	const capture = useCallback(() => {
		const rail = railRef.current
		if (!rail) return
		const rects = new Map<HTMLElement, DOMRect>()
		rail.querySelectorAll<HTMLElement>('.rail-mark, .rail-toggle, .rail-ask, .rail-nav').forEach((el) => rects.set(el, el.getBoundingClientRect()))
		before.current = rects
	}, [railRef])

	useLayoutEffect(() => {
		if (!mounted.current) {
			mounted.current = true
			return
		}
		const rail = railRef.current
		const rects = before.current
		before.current = null
		if (!rail || reducedMotion()) return
		rail.setAttribute('data-rail-fold', '')
		const flights: Animation[] = []
		rects?.forEach((from, el) => {
			const to = el.getBoundingClientRect()
			const dx = from.left - to.left
			const dy = from.top - to.top
			if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) return
			flights.push(el.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], { duration: FOLD_MS, easing: SPATIAL }))
		})
		// Settled when the width has arrived (a timer backs it up).
		let done = false
		const settle = () => {
			if (done) return
			done = true
			window.clearTimeout(backup)
			rail.removeEventListener('transitionend', onEnd)
			rail.removeAttribute('data-rail-fold')
			rail.dispatchEvent(new Event('rail:settled'))
		}
		const onEnd = (event: TransitionEvent) => {
			if (event.target === rail && event.propertyName === 'width') settle()
		}
		rail.addEventListener('transitionend', onEnd)
		const backup = window.setTimeout(settle, FOLD_MS + 200)
		return () => {
			done = true
			window.clearTimeout(backup)
			rail.removeEventListener('transitionend', onEnd)
			flights.forEach((flight) => flight.cancel())
			rail.removeAttribute('data-rail-fold')
		}
	}, [collapsed, railRef])

	return capture
}

/** The open page's card on the desktop rail. Render it inside `.rail-nav`. */
export function RailIndicator({ navRef }: { navRef: RefObject<HTMLElement | null> }) {
	const cardRef = useRef<HTMLSpanElement>(null)
	useSlidingIndicator(navRef, cardRef, { items: '.rail-link', onAttr: 'data-rail-on' })
	return <span ref={cardRef} className="rail-indicator" aria-hidden="true" />
}

/**
 * The pill behind the current icon on the phone's bottom bar. Render it as
 * the bar's last child, so the bar's :nth-child slots stay as they are.
 */
export function BarIndicator({ barRef }: { barRef: RefObject<HTMLElement | null> }) {
	const cardRef = useRef<HTMLSpanElement>(null)
	useSlidingIndicator(barRef, cardRef, { items: ':scope > a, :scope > button', anchor: '.shell-bar-icon', onAttr: 'data-bar-on' })
	return <span ref={cardRef} className="shell-bar-indicator" aria-hidden="true" />
}
