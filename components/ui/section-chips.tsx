'use client'

import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { useEdgeFade } from '@/lib/hooks/use-edge-fade'
import { cn } from '@/lib/utils'
import { scrollBoxBy } from '@/lib/scroll-box'

/**
 * SH-I2 — the sections of a long form or page as one row of chips that
 * sticks under the header (and under the section tabs, when the page has
 * them). The chip of the section in view is ink; tapping a chip glides to
 * its section. From 1024px `desktop="side"` turns the row into a side list.
 *
 * Each section needs an element with the matching `id` and the class
 * `section-anchor` (its scroll margin clears the header and the bars).
 * Started in the agent's «رفتار و پاسخ» form; now shared.
 */
export interface SectionChip {
	key: string
	label: string
	/** A green dot once filled in, a grey one while empty. */
	filled?: boolean
	/** An amber dot: something here is missing (e.g. a product without a price). */
	incomplete?: boolean
}

export function SectionChips({
	sections,
	label,
	desktop = 'side',
	className,
}: {
	sections: SectionChip[]
	label: string
	/** From 1024px: a side list beside the form, or the same row. */
	desktop?: 'side' | 'row'
	className?: string
}) {
	const followed = useActiveSection(sections.map((section) => section.key))
	// A tapped section holds the marker while the page glides to it, so it
	// doesn't stop at every section on the way.
	const [pinned, setPinned] = useState<string | null>(null)
	const current = pinned ?? followed
	useEffect(() => {
		if (!pinned) return
		const release = () => setPinned(null)
		const timer = window.setTimeout(release, 1000)
		window.addEventListener('scrollend', release, { once: true })
		return () => {
			window.clearTimeout(timer)
			window.removeEventListener('scrollend', release)
		}
	}, [pinned])

	const list = useRef<HTMLOListElement>(null)
	const marker = useRef<HTMLLIElement>(null)
	useEdgeFade(list)
	useSectionMarker(list, marker, current)

	useEffect(() => {
		const ol = list.current
		const active = ol?.querySelector<HTMLAnchorElement>('[aria-current="location"]')
		if (!ol || !active || ol.scrollWidth <= ol.clientWidth) return
		const row = ol.getBoundingClientRect()
		const link = active.getBoundingClientRect()
		if (link.left < row.left + 6 || link.right > row.right - 6) {
			scrollBoxBy(ol, { left: (link.left + link.right - row.left - row.right) / 2 })
		}
	}, [current])

	const side = desktop === 'side'
	return (
		<nav aria-label={label} className={cn('section-chips z-20 -mx-1 rounded-2xl border border-[var(--border-subtle)] bg-white shadow-[var(--elev-1)]', side ? 'lg:mx-0 lg:shadow-none' : 'lg:mx-0', side && 'section-chips-side', className)}>
			<ol ref={list} className={cn('scrollbar-none relative flex gap-1.5 overflow-x-auto p-1.5', side && 'lg:flex-col lg:gap-0.5 lg:overflow-visible lg:p-2')}>
				<li ref={marker} aria-hidden="true" data-instant="" className="section-marker" />
				{sections.map((section) => (
					// The chips share the row's width when they fit (no empty tail
					// after the last one); when they don't, they keep their size
					// and the row scrolls.
					<li key={section.key} className={cn('flex-[1_0_auto]', side && 'lg:flex-none')}>
						<a
							href={`#${section.key}`}
							aria-current={current === section.key ? 'location' : undefined}
							onClick={() => setPinned(section.key)}
							className={cn(
								'relative z-[1] flex min-h-10 items-center justify-center gap-2 whitespace-nowrap rounded-xl px-3 text-[13px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]',
								current === section.key
									? 'font-bold text-[var(--bg-base)]'
									: 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]',
								side && 'lg:justify-start',
							)}
						>
							<span className={cn('min-w-0 truncate', side && 'lg:flex-1')}>{section.label}</span>
							{section.incomplete ? (
								<span aria-hidden="true" className="h-1.5 w-1.5 shrink-0 rounded-full bg-amber-500" />
							) : section.filled !== undefined ? (
								<span aria-hidden="true" className={cn('h-1.5 w-1.5 shrink-0 rounded-full', section.filled ? 'bg-emerald-500' : 'bg-black/15')} />
							) : null}
						</a>
					</li>
				))}
			</ol>
		</nav>
	)
}

/**
 * The ink marker behind the current section's link slides to it in the
 * phone's horizontal row and in the desktop's vertical list alike. It lives
 * inside the scrolling list, so it scrolls with the links.
 */
function useSectionMarker(list: RefObject<HTMLOListElement | null>, marker: RefObject<HTMLLIElement | null>, current: string) {
	useLayoutEffect(() => {
		const ol = list.current
		const el = marker.current
		if (!ol || !el) return
		const place = () => {
			const link = ol.querySelector<HTMLAnchorElement>(`a[href="#${CSS.escape(current)}"]`)
			if (!link) return
			el.style.width = `${link.offsetWidth}px`
			el.style.height = `${link.offsetHeight}px`
			el.style.transform = `translate(${link.offsetLeft}px, ${link.offsetTop}px)`
		}
		place()
		// The first placement lands without travelling.
		const frame = requestAnimationFrame(() => el.removeAttribute('data-instant'))
		const resize = new ResizeObserver(place)
		resize.observe(ol)
		return () => {
			cancelAnimationFrame(frame)
			resize.disconnect()
		}
	}, [list, marker, current])
}

/** Follow the last section whose heading has reached the upper viewport. */
export function useActiveSection(keys: string[]) {
	const [current, setCurrent] = useState<string>(keys[0] ?? '')
	const joined = keys.join(',')
	useEffect(() => {
		let frame = 0
		function update() {
			frame = 0
			// Looked up each time: a section can remount under the same id (the
			// scenario form swaps its message builder when the reply mode changes).
			const sections = joined.split(',').flatMap((id) => {
				const section = id ? document.getElementById(id) : null
				return section ? [section] : []
			})
			if (!sections.length) return
			const reversed = [...sections].reverse()
			const atBottom = window.scrollY > 0 && window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 2
			const active = atBottom
				? reversed[0]
				: reversed.find((section) => section.getBoundingClientRect().top <= window.innerHeight * 0.3)
			setCurrent((active ?? sections[0]).id)
		}
		function scheduleUpdate() {
			if (!frame) frame = requestAnimationFrame(update)
		}
		update()
		window.addEventListener('scroll', scheduleUpdate, { passive: true })
		window.addEventListener('resize', scheduleUpdate)
		return () => {
			cancelAnimationFrame(frame)
			window.removeEventListener('scroll', scheduleUpdate)
			window.removeEventListener('resize', scheduleUpdate)
		}
	}, [joined])
	return current
}
