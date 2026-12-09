'use client'

import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

/*
 * The panel's one tooltip (artifact «پنل طلایی»): a small white card above the
 * thing under the pointer that rises 4px as it fades in. Mount it once per
 * shell; styles are `.panel-tip` in app/panel.css.
 *
 *  - Any element with `data-tip` or a plain `title` gets it. A `title` is
 *    emptied while the pointer is on the element, so the browser's own tooltip
 *    never shows too, and put back on the way out.
 *  - On the rail, `data-tip` shows only while it is slim, unless the element
 *    says `data-tip-always`; menu rows and the slim rail show it at the side.
 *  - A `title` that only repeats text you can already read in full is skipped.
 *  - Mouse and keyboard focus only: touch has no hover.
 */

const OPEN_DELAY = 80
const WARM_MS = 300
const GAP = 8
const EDGE = 8

function railIsSlim(rail: Element) {
	return rail.getAttribute('data-collapsed') === 'true' || window.matchMedia('(max-width: 1023px)').matches
}

function ownerOf(node: EventTarget | null) {
	const el = node instanceof Element ? node.closest<HTMLElement>('[data-tip], [title]') : null
	if (!el || el.tagName === 'IFRAME') return null
	const rail = el.closest('.rail')
	if (rail && el.hasAttribute('data-tip') && !el.hasAttribute('data-tip-always') && !railIsSlim(rail)) return null
	return el
}

/** True when `text` is the element's own words and none of them are cut off. */
function repeatsVisibleText(el: HTMLElement, text: string) {
	if (el.textContent?.trim() !== text.trim()) return false
	const around = [el, el.parentElement, ...el.querySelectorAll<HTMLElement>('*')]
	return !around.some((node) =>
		node instanceof HTMLElement && node.clientWidth > 0 && (node.scrollWidth > node.clientWidth + 1 || node.scrollHeight > node.clientHeight + 4) && getComputedStyle(node).overflow !== 'visible',
	)
}

export function PanelTips() {
	const ref = useRef<HTMLSpanElement>(null)
	const [mounted, setMounted] = useState(false)

	useEffect(() => setMounted(true), [])

	useEffect(() => {
		const tip = ref.current
		if (!tip) return

		let current: HTMLElement | null = null
		/** The `title` taken off `current` while it is hovered. */
		let held: string | null = null
		let labelled = false
		let openTimer = 0
		let watchTimer = 0
		let hiddenAt = 0

		const shown = () => tip.hasAttribute('data-show')
		const textOf = (el: HTMLElement) => el.getAttribute('data-tip') ?? held ?? ''

		const hide = () => {
			window.clearTimeout(openTimer)
			if (!shown()) return
			hiddenAt = performance.now()
			tip.removeAttribute('data-show')
		}

		const show = () => {
			window.clearTimeout(openTimer)
			const el = current
			if (!el?.isConnected) return
			const text = textOf(el)
			const rect = el.getBoundingClientRect()
			if (!text.trim() || (!rect.width && !rect.height) || (!el.hasAttribute('data-tip') && repeatsVisibleText(el, text))) {
				hide()
				return
			}
			const rail = el.closest('.rail')
			const beside = rail !== null && (el.classList.contains('rail-link') || railIsSlim(rail))

			// Keep «⌘I» in its own order inside a right-to-left sentence.
			tip.textContent = text.replace(/⌘\S+/g, '\u2066$&\u2069')
			tip.style.left = '0px'
			tip.style.top = '0px'
			const width = tip.offsetWidth
			const height = tip.offsetHeight
			const viewport = document.documentElement.clientWidth

			let left: number
			let top: number
			let place: 'above' | 'below' | 'side' = 'above'
			if (beside) {
				place = 'side'
				const towardLeft = rect.left + rect.width / 2 > viewport / 2
				left = towardLeft ? rect.left - GAP - width : rect.right + GAP
				top = rect.top + rect.height / 2 - height / 2
			} else {
				left = Math.max(EDGE, Math.min(rect.left + rect.width / 2 - width / 2, viewport - width - EDGE))
				top = rect.top - GAP - height
				if (top < EDGE) {
					place = 'below'
					top = rect.bottom + GAP
				}
			}
			tip.setAttribute('data-place', place)
			tip.style.left = `${Math.round(left)}px`
			tip.style.top = `${Math.round(top)}px`
			// Settle the resting offset first, so the rise has somewhere to start.
			void tip.offsetWidth
			tip.setAttribute('data-show', '')
		}

		// React may rewrite `title` while it is held (the theme button's label).
		const observer = new MutationObserver(() => {
			if (!current) return
			const title = current.getAttribute('title')
			if (title) {
				held = title
				current.setAttribute('title', '')
				if (labelled) current.setAttribute('aria-label', title)
			} else if (title === null) {
				held = null
			}
			if (shown()) show()
		})

		const release = () => {
			observer.disconnect()
			window.clearInterval(watchTimer)
			if (current) {
				if (held !== null && current.getAttribute('title') === '') current.setAttribute('title', held)
				if (labelled) current.removeAttribute('aria-label')
			}
			current = null
			held = null
			labelled = false
		}

		const leave = () => {
			hide()
			release()
		}

		const enter = (el: HTMLElement, now: boolean) => {
			const warm = shown() || performance.now() - hiddenAt < WARM_MS
			window.clearTimeout(openTimer)
			release()
			current = el
			held = el.getAttribute('title')
			if (held !== null) {
				// An icon button may have no other name than its title.
				if (held && !el.hasAttribute('aria-label') && !el.hasAttribute('aria-labelledby') && !el.textContent?.trim()) {
					el.setAttribute('aria-label', held)
					labelled = true
				}
				el.setAttribute('title', '')
			}
			observer.observe(el, { attributes: true, attributeFilter: ['title', 'data-tip'] })
			// A page change can take the element away without a pointer event.
			watchTimer = window.setInterval(() => {
				if (!el.isConnected) leave()
			}, 200)
			if (now || warm) show()
			else {
				hide()
				openTimer = window.setTimeout(show, OPEN_DELAY)
			}
		}

		const onOver = (event: PointerEvent) => {
			if (event.pointerType !== 'mouse') return
			const el = ownerOf(event.target)
			if (el === current) return
			if (el) enter(el, false)
			else leave()
		}
		const onOut = (event: PointerEvent) => {
			if (event.pointerType === 'mouse' && !event.relatedTarget) leave()
		}
		const onFocus = (event: FocusEvent) => {
			const el = ownerOf(event.target)
			if (!el || el !== event.target || !el.matches(':focus-visible')) return
			if (el === current) show()
			else enter(el, true)
		}
		const onBlur = (event: FocusEvent) => {
			if (event.target === current) leave()
		}
		const onScroll = (event: Event) => {
			if (current && event.target instanceof Node && event.target.contains(current)) hide()
		}
		const onKey = (event: KeyboardEvent) => {
			if (event.key === 'Escape') hide()
		}

		// Capture phase: menus and cards that stop propagation still get a tooltip.
		document.addEventListener('pointerover', onOver, true)
		document.addEventListener('pointerout', onOut, true)
		document.addEventListener('pointerdown', hide, true)
		document.addEventListener('focusin', onFocus, true)
		document.addEventListener('focusout', onBlur, true)
		document.addEventListener('scroll', onScroll, true)
		document.addEventListener('keydown', onKey, true)
		return () => {
			leave()
			document.removeEventListener('pointerover', onOver, true)
			document.removeEventListener('pointerout', onOut, true)
			document.removeEventListener('pointerdown', hide, true)
			document.removeEventListener('focusin', onFocus, true)
			document.removeEventListener('focusout', onBlur, true)
			document.removeEventListener('scroll', onScroll, true)
			document.removeEventListener('keydown', onKey, true)
		}
	}, [mounted])

	if (!mounted) return null
	return createPortal(<span ref={ref} role="tooltip" dir="auto" className="panel-tip" data-place="above" />, document.body)
}
