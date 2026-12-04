'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useRef, useState, type MouseEvent } from 'react'
import { createPortal } from 'react-dom'
import { Sparkles } from '@/components/ui/icons'

/**
 * Phones, overview only: Vigento (the panel's own assistant) sits where
 * other sections float their «new …» button (SH-G2, .create-fab). It used
 * to be a row at the bottom of «بیشتر»; here it is one tap from home.
 *
 * One surface, like every create button: the mark and the words share the
 * gradient, hairline and sheen, and scrolling down folds the pill onto the
 * mark. The label takes turns between a few short invitations (a vertical
 * text swap every 3.6s) at the widest line's width, so the pill never jumps.
 *
 * A tap grows the pill itself into the page: a layer starts at the pill's
 * exact outline and colour, opens to the full screen while /vigento loads
 * under it, then fades to reveal the assistant. Reduced motion, or a
 * modified click (new tab), is a plain link. Styles: app/panel.css «Ask Vigento».
 */

const OPEN_MS = 440
const REVEAL_MS = 220
// iOS-like sheet curve: fast out of the button, long settle into the screen.
const EASE_SHEET = 'cubic-bezier(0.32, 0.72, 0, 1)'

export function AskVigentoFab({ fa }: { fa: boolean }) {
	const lines = fa
		? ['سوالی داری؟', 'دستیار هوشمند تو', 'از ویجنتو بپرس']
		: ['Got a question?', 'Your smart assistant', 'Ask Vigento']
	const router = useRouter()
	const surfaceRef = useRef<HTMLAnchorElement>(null)
	const [mounted, setMounted] = useState(false)
	const [index, setIndex] = useState(0)
	useEffect(() => {
		setMounted(true)
		if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
		const timer = window.setInterval(() => setIndex((current) => (current + 1) % lines.length), 3600)
		return () => window.clearInterval(timer)
	}, [lines.length])

	function open(event: MouseEvent<HTMLAnchorElement>) {
		const surface = surfaceRef.current
		if (!surface || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
		if (window.matchMedia('(prefers-reduced-motion: reduce)').matches || typeof surface.animate !== 'function') return
		event.preventDefault()
		growIntoPage(surface)
		router.push('/vigento')
	}

	if (!mounted) return null

	return createPortal(
		<div className="create-fab ask-fab md:hidden">
			<Link
				ref={surfaceRef}
				href="/vigento"
				onClick={open}
				aria-label={fa ? 'ویجنتو، دستیار پنل: سوالتان را بپرسید' : 'Vigento, the panel assistant: ask a question'}
				className="create-fab-surface ask-fab-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--g-lite)]"
			>
				<span className="create-fab-btn">
					<Sparkles className="ask-fab-spark h-5 w-5" strokeWidth={2.2} aria-hidden="true" />
				</span>
				<span className="create-fab-label ask-fab-label" aria-hidden="true">
					<span className="ask-fab-lines">
						{lines.map((line) => <span key={line} className="ask-fab-sizer">{line}</span>)}
						<span key={index} className="ask-fab-line">{lines[index]}</span>
					</span>
					<span className="ask-fab-name">{fa ? 'ویجنتو' : 'Vigento'}</span>
				</span>
			</Link>
		</div>,
		document.body,
	)
}

/**
 * The layer lives on <body>, outside React, because the overview (and this
 * button) unmounts as soon as /vigento commits; it removes itself once the
 * new page is there.
 */
function growIntoPage(surface: HTMLElement) {
	// Folded (scrolling down), only the mark's square shows: the clip-path hides
	// the rest of the pill, which getBoundingClientRect still counts.
	const markBox = (surface.querySelector('.create-fab-btn') as HTMLElement | null)?.getBoundingClientRect()
	const folded = document.documentElement.hasAttribute('data-shell-hidden')
	const rect = folded && markBox ? markBox : surface.getBoundingClientRect()
	const style = getComputedStyle(surface)
	const radius = style.borderTopLeftRadius || '18px'
	const ink = style.backgroundColor
	const page = getComputedStyle(document.documentElement).getPropertyValue('--bg-base').trim() || getComputedStyle(document.body).backgroundColor
	const vw = window.innerWidth
	const vh = window.innerHeight
	const from = `inset(${rect.top}px ${vw - rect.right}px ${vh - rect.bottom}px ${rect.left}px round ${radius})`

	const layer = document.createElement('div')
	layer.className = 'ask-fab-morph'
	layer.setAttribute('aria-hidden', 'true')
	// The mark rides along from the pill's own spot to the middle of the screen.
	const mark = surface.querySelector('svg')?.cloneNode(true) as SVGElement | undefined
	if (mark) {
		mark.removeAttribute('class')
		layer.appendChild(mark)
	}
	document.body.appendChild(layer)

	const grow = layer.animate(
		[
			{ clipPath: from, backgroundColor: ink },
			{ clipPath: 'inset(0px 0px 0px 0px round 0px)', backgroundColor: ink, offset: 0.55 },
			{ clipPath: 'inset(0px 0px 0px 0px round 0px)', backgroundColor: page },
		],
		{ duration: OPEN_MS, easing: EASE_SHEET, fill: 'forwards' },
	)
	if (mark) {
		const origin = markBox ?? rect
		const dx = origin.left + origin.width / 2 - vw / 2
		const dy = origin.top + origin.height / 2 - vh / 2
		mark.animate(
			[
				{ transform: `translate(${dx}px, ${dy}px) scale(0.72)`, opacity: 1 },
				{ transform: 'translate(0, 0) scale(1)', opacity: 1, offset: 0.6 },
				{ transform: 'translate(0, 0) scale(0.92)', opacity: 0 },
			],
			{ duration: OPEN_MS, easing: EASE_SHEET, fill: 'forwards' },
		)
	}

	let done = false
	const reveal = () => {
		if (done) return
		done = true
		const fade = layer.animate([{ opacity: 1 }, { opacity: 0 }], { duration: REVEAL_MS, easing: 'ease-out', fill: 'forwards' })
		fade.onfinish = () => layer.remove()
	}
	// Reveal once the layer is open and the route has changed; never hold the screen longer than 2.5s.
	grow.finished.then(() => {
		const started = performance.now()
		const wait = () => {
			if (location.pathname.endsWith('/vigento') || performance.now() - started > 2500) reveal()
			else requestAnimationFrame(wait)
		}
		wait()
	}).catch(reveal)
}
