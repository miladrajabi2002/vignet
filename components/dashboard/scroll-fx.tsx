'use client'

import { useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { usePathname } from 'next/navigation'
import { useLocale } from 'next-intl'
import { ArrowUp } from '@/components/ui/icons'
import { useEdgeFade } from '@/lib/hooks/use-edge-fade'
import { cn } from '@/lib/utils'

/*
 * Scroll choreography for the user dashboard and the admin panel. The CSS
 * that consumes all of this lives in app/globals.css under "Scroll
 * choreography".
 *
 * Every effect is opt-in per page; a page that asks for nothing gets nothing
 * but the phone's bottom bar stepping aside on the way down:
 *
 *   <PageHeader collapse />   long lists: the big title fades as it scrolls
 *                             away and its small copy takes the header's
 *                             start slot (PageTitleBridge)
 *   <ShellTitle anchor=… />   any other block: once `anchor` has gone under
 *                             the header, `children` take the slot (the
 *                             conversation page uses it for back + who)
 *
 * One passive scroll listener and one requestAnimationFrame per layout, and
 * nothing re-renders React while the page scrolls:
 *
 *   --sfx-title on [data-sfx]  0→1 over the first 56px (the big title only)
 *   html[data-shell-title]     this page hands a title to the header
 *   html[data-sfx-mini]        …and it is showing now. A state, not a
 *                              scrubbed value: the swap runs as one short
 *                              transition, so it never rests half-way.
 *   html[data-shell-hidden]    phones: on the way down. The bottom bar
 *                              gets smaller (labels fade, icons stay), the
 *                              «new …» button folds into its +.
 *   html[data-shell-head-hidden]  phones: on the way down the header steps
 *                              up out of view and comes back on the way up
 *                              (artifact «هدر چسبان و جستجو», option A).
 *                              Unlike the bottom bar it stays away while
 *                              the owner types in a search bar.
 *   [data-stuck] on a list's search bar (.sticky-under-header,
 *                              .admin-toolbar): phones, while it is stuck.
 *                              It then joins the section tabs as one
 *                              edge-to-edge strip.
 *   html[data-shell-compact]   user panel: the page has left the top, so
 *                              the header frame is compact (SH-A2 / SH-F2).
 *                              The header keeps its place in the page.
 */

const TITLE_RANGE = 56
/** The small title shows once the big one is nearly gone… */
const MINI_ON = 44
/** …and leaves once it is clearly back, so a slow scroll near the line never flickers. */
const MINI_OFF = 24
/** Phones: hide the bottom bar after this much continuous downward travel… */
const HIDE_AFTER = 12
/** …and bring it back after this much upward travel. */
const SHOW_AFTER = 8
/** Never hidden this close to the top of the page. */
const HIDE_FLOOR = 120
/** The header gets compact past this offset… */
const COMPACT_ON = 12
/** …and returns to full height only back at the top. */
const COMPACT_OFF = 4
/** A page that barely scrolls keeps the full header. */
const COMPACT_ROOM = 160
const PHONE = '(max-width: 767px)'
const REDUCE = '(prefers-reduced-motion: reduce)'
/** Pages where the owner types (a conversation thread): the bottom bar is not there. */
const STILL_ROUTES = [/^\/conversations\/[^/]+/, /^\/admin\/conversations\/[^/]+/]
/** A list's search bar that sticks under the header (or under the section tabs). */
const STICKY_BARS = '.sticky-under-header, .admin-toolbar'
/** Everything that sticks under the phone header and follows it when it goes. */
const FOLLOWERS = `.section-tabs, .section-chips, ${STICKY_BARS}`
/** The header's own slide (app/panel.css, .mhead). */
const HEAD_MS = 320

const clamp01 = (value: number) => (value < 0 ? 0 : value > 1 ? 1 : value)
const round = (value: number) => Math.round(value * 1000) / 1000

function typingFocus() {
	const el = document.activeElement
	if (!(el instanceof HTMLElement)) return false
	return el.matches('input:not([type=checkbox]):not([type=radio]):not([type=button]):not([type=submit]), textarea, select, [contenteditable=""], [contenteditable="true"]')
}

function scrollLocked() {
	return document.body.style.overflow === 'hidden' || document.documentElement.style.overflow === 'hidden'
}

export function scrollToPageTop() {
	const reduce = window.matchMedia(REDUCE).matches
	window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' })
}

/** Ask the controller for a fresh frame (a bridge mounted, the layout changed). */
function nudge() {
	window.dispatchEvent(new Event('sfx:measure'))
}

/** Mounted once in each panel layout. */
export function ScrollFx() {
	const pathname = usePathname()
	const pathRef = useRef(pathname)
	const resetRef = useRef<() => void>(() => {})
	const [showTop, setShowTop] = useState(false)
	const locale = useLocale() === 'en' ? 'en' : 'fa'

	useEffect(() => {
		const root = document.documentElement
		const phone = window.matchMedia(PHONE)
		const reduce = window.matchMedia(REDUCE)
		const written = new WeakMap<HTMLElement, string>()

		let frame = 0
		let lastY = window.scrollY
		let travel = 0
		let hidden = false
		let topShown = false
		// Where the small title switches, for a page with an anchor: the
		// scroll offset at which the anchor's bottom meets the header's.
		// Measured only when asked (mount, resize, a bridge mounting).
		let anchorLine = -1
		// Only the user panel's header has a compact form (.shell-slot).
		let compactable = false

		const measure = () => {
			compactable = document.querySelector('.shell-slot, .mhead') !== null
			const anchor = document.querySelector<HTMLElement>('[data-sfx-anchor]')
			const header = document.querySelector<HTMLElement>('.dashboard-shell-header, .mhead, .topbar')
			if (!anchor || !header) {
				anchorLine = -1
				return
			}
			const headerBottom = header.getBoundingClientRect().bottom
			anchorLine = Math.max(0, anchor.getBoundingClientRect().bottom + window.scrollY - headerBottom)
		}

		const setHidden = (next: boolean) => {
			if (next === hidden) return
			hidden = next
			root.toggleAttribute('data-shell-hidden', next)
		}
		// The header slides with a transform; what sticks under it must move
		// the same way, not by animating `top` (that relayouts the page every
		// frame and stutters on phones). So the sticky lines change at once and
		// each piece that moved plays the distance back as a transform, on the
		// header's clock (FLIP). A reversal mid-way starts from where it is.
		const followers = new WeakMap<HTMLElement, Animation>()
		const setHeadHidden = (next: boolean) => {
			if (next === root.hasAttribute('data-shell-head-hidden')) return
			const pieces = reduce.matches ? [] : Array.from(document.querySelectorAll<HTMLElement>(FOLLOWERS))
			const before = pieces.map((el) => el.getBoundingClientRect().top)
			for (const el of pieces) followers.get(el)?.cancel()
			root.toggleAttribute('data-shell-head-hidden', next)
			if (pieces.length === 0) return
			const easing = getComputedStyle(root).getPropertyValue('--sfx-ease').trim() || 'cubic-bezier(0.23, 1, 0.32, 1)'
			pieces.forEach((el, i) => {
				const shift = before[i] - el.getBoundingClientRect().top
				if (Math.abs(shift) < 0.5) return
				followers.set(el, el.animate(
					[{ transform: `translateY(${shift}px)` }, { transform: 'translateY(0)' }],
					{ duration: HEAD_MS, easing, composite: 'add' },
				))
			})
		}
		// A list's search bar is stuck when it rests exactly on its sticky line.
		const markStuck = (y: number) => {
			for (const bar of document.querySelectorAll<HTMLElement>(STICKY_BARS)) {
				let stuck = false
				if (phone.matches && y > 0) {
					const style = getComputedStyle(bar)
					const line = parseFloat(style.top)
					// Mid-slide the bar is still stuck: read its place without the slide.
					const slide = style.transform && style.transform !== 'none' ? new DOMMatrixReadOnly(style.transform).m42 : 0
					stuck = style.position === 'sticky' && Number.isFinite(line) && Math.abs(bar.getBoundingClientRect().top - slide - line) < 1.5
				}
				if (stuck !== bar.hasAttribute('data-stuck')) bar.toggleAttribute('data-stuck', stuck)
			}
		}
		// Read back from <html>, not cached: a page's title bridge clears the
		// attribute when it unmounts, and the next page must be able to set it.
		const setMini = (next: boolean) => {
			if (next === root.hasAttribute('data-sfx-mini')) return
			root.toggleAttribute('data-sfx-mini', next)
		}

		const read = () => {
			frame = 0
			const max = Math.max(0, document.documentElement.scrollHeight - window.innerHeight)
			// iOS rubber-banding reports negative and past-the-end offsets.
			const y = Math.min(max, Math.max(0, window.scrollY))

			// ── the page title (opt-in pages only) ─────────────────────────
			if (root.hasAttribute('data-shell-title')) {
				const title = String(round(clamp01(y / TITLE_RANGE)))
				for (const el of document.querySelectorAll<HTMLElement>('.page-header-lead[data-sfx]')) {
					if (written.get(el) === title) continue
					written.set(el, title)
					el.style.setProperty('--sfx-title', title)
				}
				const on = anchorLine >= 0 ? anchorLine - 4 : MINI_ON
				const off = anchorLine >= 0 ? anchorLine - 20 : MINI_OFF
				setMini(root.hasAttribute('data-sfx-mini') ? y > off : y > on)
			} else {
				setMini(false)
			}

			// ── the header (user panel, every width) ───────────────────────
			const compact = root.hasAttribute('data-shell-compact')
			const wantCompact = compactable && (compact ? y > COMPACT_OFF : y > COMPACT_ON && max > COMPACT_ROOM)
			if (wantCompact !== compact) root.toggleAttribute('data-shell-compact', wantCompact)

			// ── the bottom bar (phones) ────────────────────────────────────
			const dy = y - lastY
			lastY = y
			// The header goes and comes back with it, but stays away while the
			// owner types (the keyboard is up and the search bar is in use).
			const still = STILL_ROUTES.some((route) => route.test(pathRef.current))
			const typing = typingFocus()
			if (!phone.matches || reduce.matches || still || y < HIDE_FLOOR) {
				travel = 0
				setHidden(false)
				setHeadHidden(false)
			} else if (scrollLocked()) {
				// A sheet is open: the bar comes back, the header holds still.
				travel = 0
				setHidden(false)
			} else if (Math.abs(dy) > window.innerHeight / 2) {
				// A jump, not a swipe (scroll restoration on Back, an anchor):
				// the bars stay as they were.
				travel = 0
			} else if (dy !== 0) {
				travel = dy > 0 === travel > 0 ? travel + dy : dy
				if (travel > HIDE_AFTER) {
					setHeadHidden(true)
					if (!typing) setHidden(true)
				} else if (travel < -SHOW_AFTER) {
					setHidden(false)
					setHeadHidden(false)
				}
			}
			if (typing) setHidden(false)
			markStuck(y)

			// Phones: "back to top" after two screens, once the owner starts
			// back up (the bar returning is that signal).
			const wantTop = phone.matches && !still && !hidden && y > window.innerHeight * 2
			if (wantTop !== topShown) {
				topShown = wantTop
				setShowTop(wantTop)
			}
		}

		const schedule = () => {
			if (!frame) frame = requestAnimationFrame(read)
		}
		const remeasure = () => {
			measure()
			schedule()
		}
		const onFocusIn = () => {
			if (typingFocus()) setHidden(false)
		}
		// Tapping the small title in the header goes back to the top (a link
		// or button inside it, like the conversation's back, does its own thing).
		const onClick = (event: MouseEvent) => {
			if (!(event.target instanceof Element)) return
			if (!event.target.closest('[data-shell-title-slot]')) return
			if (event.target.closest('a, button')) return
			if (!root.hasAttribute('data-sfx-mini')) return
			scrollToPageTop()
		}

		// Look again once the header has settled.
		const onTransitionEnd = (event: TransitionEvent) => {
			if (event.target instanceof Element && event.target.matches('.mhead')) schedule()
		}

		resetRef.current = () => {
			travel = 0
			lastY = window.scrollY
			setHidden(false)
			setHeadHidden(false)
			remeasure()
		}

		measure()
		read()
		window.addEventListener('scroll', schedule, { passive: true })
		window.addEventListener('resize', remeasure)
		window.addEventListener('sfx:measure', remeasure)
		document.addEventListener('focusin', onFocusIn)
		document.addEventListener('click', onClick)
		document.addEventListener('transitionend', onTransitionEnd)
		return () => {
			cancelAnimationFrame(frame)
			window.removeEventListener('scroll', schedule)
			window.removeEventListener('resize', remeasure)
			window.removeEventListener('sfx:measure', remeasure)
			document.removeEventListener('focusin', onFocusIn)
			document.removeEventListener('click', onClick)
			document.removeEventListener('transitionend', onTransitionEnd)
			for (const bar of document.querySelectorAll(STICKY_BARS)) bar.removeAttribute('data-stuck')
			root.removeAttribute('data-shell-head-hidden')
			root.removeAttribute('data-shell-hidden')
			root.removeAttribute('data-shell-compact')
			root.removeAttribute('data-sfx-mini')
		}
	}, [])

	// A new page starts with the bar in place.
	useEffect(() => {
		pathRef.current = pathname
		resetRef.current()
	}, [pathname])

	return (
		<button
			type="button"
			onClick={scrollToPageTop}
			data-show={showTop || undefined}
			aria-hidden={!showTop}
			tabIndex={showTop ? 0 : -1}
			className="sfx-pill sfx-top-pill md:hidden"
		>
			<ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
			{locale === 'fa' ? 'برگشت به بالا' : 'Back to top'}
		</button>
	)
}

/**
 * Claims the header's title slots for this page while mounted: `phone` is
 * the phone's start slot, `wide` the greeting line from 640px up. Only a
 * swap whose slot was claimed (`data-sfx-live`) changes on scroll, so a
 * page that fills just the phone slot never blanks the greeting.
 */
function useShellTitle(kinds: ReadonlyArray<'phone' | 'wide'>, enabled: () => boolean) {
	const [slots, setSlots] = useState<Element[]>([])
	const kindsRef = useRef(kinds)
	const enabledRef = useRef(enabled)
	useEffect(() => {
		if (!enabledRef.current()) return
		const selector = kindsRef.current.map((kind) => `[data-shell-title-slot="${kind}"]`).join(', ')
		const found = Array.from(document.querySelectorAll(selector))
		if (found.length === 0) return
		const swaps = found.map((slot) => slot.closest('.sfx-swap')).filter((swap): swap is Element => swap !== null)
		for (const swap of swaps) swap.setAttribute('data-sfx-live', '')
		const root = document.documentElement
		root.setAttribute('data-shell-title', '')
		setSlots(found)
		// Measure now, so a page opened mid-scroll (Back) starts in the right state.
		nudge()
		return () => {
			for (const swap of swaps) swap.removeAttribute('data-sfx-live')
			root.removeAttribute('data-shell-title')
			root.removeAttribute('data-sfx-mini')
			setSlots([])
		}
	}, [])
	return slots
}

/**
 * Rendered by `<PageHeader collapse>`. The first page header of the page
 * hands its title to the header slots (`[data-shell-title-slot]`) and its
 * title block fades as it scrolls away; any other PageHeader stays as it is.
 */
export function PageTitleBridge({ title, live }: { title: ReactNode; live?: string }) {
	const anchor = useRef<HTMLSpanElement>(null)
	const slots = useShellTitle(['phone', 'wide'], () => {
		const header = anchor.current?.closest('.dashboard-page-header')
		const main = document.querySelector('#dashboard-main, #admin-main')
		if (!header || !main || !main.contains(header)) return false
		if (main.querySelector('.dashboard-page-header') !== header) return false
		if (header.closest('[role="dialog"]')) return false
		return true
	})

	useEffect(() => {
		if (slots.length === 0) return
		const header = anchor.current?.closest('.dashboard-page-header')
		const parts = header ? Array.from(header.querySelectorAll<HTMLElement>('.page-header-lead')) : []
		for (const part of parts) part.setAttribute('data-sfx', '')
		nudge()
		return () => {
			for (const part of parts) {
				part.removeAttribute('data-sfx')
				part.style.removeProperty('--sfx-title')
			}
		}
	}, [slots.length])

	return (
		<>
			<span ref={anchor} hidden />
			{slots.map((slot, index) =>
				createPortal(
					<span className="sfx-mini-title">
						<span className="truncate">{title}</span>
						{live && <span aria-hidden="true" className="ui-live-dot shrink-0" />}
					</span>,
					slot,
					`shell-title-${index}`,
				),
			)}
		</>
	)
}

/**
 * Phones: puts `children` in the header's start slot once the element marked
 * `data-sfx-anchor` on this page has scrolled under the header. Mount it
 * once per page. A control inside should take tabIndex={-1} and have a twin
 * in the page: the slot is aria-hidden, the page copy is the one that counts.
 */
export function ShellTitle({ children }: { children: ReactNode }) {
	const slots = useShellTitle(['phone'], () => document.querySelector('[data-sfx-anchor]') !== null)
	return (
		<>
			{slots.map((slot, index) =>
				createPortal(
					<span className="sfx-mini-title sfx-mini-rich">{children}</span>,
					slot,
					`shell-rich-${index}`,
				),
			)}
		</>
	)
}

/**
 * A horizontal scroller whose edges fade where more content waits. Put the
 * scrolling classes on it; borders and backgrounds belong on a parent, since
 * the mask fades everything this element paints.
 */
export function EdgeFade({ className, children }: { className?: string; children: ReactNode }) {
	const ref = useRef<HTMLDivElement>(null)
	useEdgeFade(ref)
	return (
		<div ref={ref} className={cn('edge-fade', className)}>
			{children}
		</div>
	)
}
