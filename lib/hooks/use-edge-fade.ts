'use client'

import { useEffect, type RefObject } from 'react'

const FADE = 24

/**
 * Fades the edges of a horizontal scroller where more content waits, and
 * squares an edge off once it has been reached. Writes `--fade-start` and
 * `--fade-end` (logical: start is the right edge in RTL) for `.edge-fade` in
 * app/globals.css. Works in both directions: in RTL `scrollLeft` runs from 0
 * down to a negative number, so the distance travelled is its absolute value.
 */
export function useEdgeFade(ref: RefObject<HTMLElement | null>) {
	useEffect(() => {
		const el = ref.current
		if (!el) return
		el.classList.add('edge-fade')
		let frame = 0
		let last = ''
		const update = () => {
			frame = 0
			const max = el.scrollWidth - el.clientWidth
			const travelled = Math.abs(el.scrollLeft)
			const start = max > 1 && travelled > 2 ? FADE : 0
			const end = max > 1 && travelled < max - 2 ? FADE : 0
			const key = `${start}|${end}`
			if (key === last) return
			last = key
			el.style.setProperty('--fade-start', `${start}px`)
			el.style.setProperty('--fade-end', `${end}px`)
		}
		const schedule = () => {
			if (!frame) frame = requestAnimationFrame(update)
		}
		update()
		el.addEventListener('scroll', schedule, { passive: true })
		const resize = new ResizeObserver(schedule)
		resize.observe(el)
		for (const child of Array.from(el.children)) resize.observe(child)
		return () => {
			cancelAnimationFrame(frame)
			el.removeEventListener('scroll', schedule)
			resize.disconnect()
		}
	}, [ref])
}
