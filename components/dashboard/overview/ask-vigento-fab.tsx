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
 * A tap turns the pill into Vigento's composer (morphIntoComposer below).
 * Reduced motion, or a modified click (new tab), is a plain link.
 * Styles: app/panel.css «Ask Vigento».
 */

const MORPH_MS = 520
const SETTLE_MS = 180
const REVEAL_MS = 200
// The route can be slow; past this the layer gives way whatever is there.
const HOLD_MAX_MS = 6000
// Vigento's composer field: 40px button, 6px padding and a 1px border each side.
const FIELD_H = 54
// iOS-like sheet curve: fast out of the button, long settle into place.
const EASE_SHEET = 'cubic-bezier(0.32, 0.72, 0, 1)'
const EASE_OUT = 'cubic-bezier(0.23, 1, 0.32, 1)'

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
		morphIntoComposer(surface, fa ? 'بپرسید یا بگویید چه کار کنم…' : 'Ask, or tell me what to do…')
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
 * Design 1 (.design/fab-open-options.html): the pill becomes Vigento's
 * composer. It stretches along the bottom of the screen into the exact
 * spot of the message box, turns from ink to the field's white, and the
 * spark hands over to the mic. A page-coloured layer and the dock rise
 * behind it, so the screen never goes dark or blank.
 *
 * The layer lives on <body>, outside React, because the overview (and this
 * button) unmounts as soon as /vigento commits. While the route loads, the
 * ghost composer sits on the skeleton's composer; once the real field is in
 * the DOM it settles onto it and the layer fades away.
 */
function morphIntoComposer(surface: HTMLElement, placeholder: string) {
	// Folded (scrolling down), only the mark's square shows: the clip-path hides
	// the rest of the pill, which getBoundingClientRect still counts.
	const markBox = (surface.querySelector('.create-fab-btn') as HTMLElement | null)?.getBoundingClientRect()
	const folded = document.documentElement.hasAttribute('data-shell-hidden')
	const from = folded && markBox ? markBox : surface.getBoundingClientRect()
	const style = getComputedStyle(surface)

	// Where the field will be: «.vigento-dock» is 12px from the sides and
	// max(12px, safe area) from the bottom, 10px of dock above a 54px pill.
	const probe = document.createElement('div')
	probe.style.cssText = 'position:fixed;bottom:0;height:max(0.75rem, env(safe-area-inset-bottom));visibility:hidden;pointer-events:none'
	document.body.appendChild(probe)
	const below = probe.getBoundingClientRect().height
	probe.remove()
	const vw = window.innerWidth
	const vh = window.innerHeight
	const to = { left: 12, top: vh - below - FIELD_H, width: vw - 24, height: FIELD_H }

	const make = (className: string) => {
		const node = document.createElement('div')
		node.className = className
		return node
	}
	const root = make('ask-morph')
	root.setAttribute('aria-hidden', 'true')
	const page = make('ask-morph-page')
	const dock = make('ask-morph-dock')
	dock.style.height = `${FIELD_H + 10 + below}px`
	const ghost = make('ask-morph-ghost')
	const ink = make('ask-morph-ink')
	ink.style.backgroundColor = style.backgroundColor
	ink.style.backgroundImage = style.backgroundImage
	ink.style.boxShadow = style.boxShadow
	const face = make('ask-morph-face')
	face.style.color = style.color
	for (const child of Array.from(surface.children)) face.appendChild(child.cloneNode(true))
	const hint = make('ask-morph-hint')
	hint.textContent = placeholder
	const mic = make('ask-morph-mic')
	mic.innerHTML = MIC_SVG
	ghost.append(ink, face, hint, mic)
	root.append(page, dock, ghost)
	document.body.appendChild(root)
	surface.style.visibility = 'hidden'

	const box = (r: { left: number; top: number; width: number; height: number }) => ({
		left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px`,
	})
	const grow = ghost.animate(
		[{ ...box(from), borderRadius: style.borderTopLeftRadius || '18px' }, { ...box(to), borderRadius: '24px' }],
		{ duration: MORPH_MS, easing: EASE_SHEET, fill: 'both' },
	)
	ink.animate([{ opacity: 1 }, { opacity: 1, offset: 0.2 }, { opacity: 0 }], { duration: MORPH_MS, easing: 'ease-in-out', fill: 'both' })
	face.querySelector('.create-fab-label')?.animate(
		[{ opacity: 1, filter: 'blur(0px)', transform: 'none' }, { opacity: 0, filter: 'blur(3px)', transform: 'translateX(-10px)' }],
		{ duration: 150, easing: 'ease-out', fill: 'both' },
	)
	face.querySelector('.create-fab-btn')?.animate(
		[{ opacity: 1, transform: 'scale(1)' }, { opacity: 0, transform: 'scale(0.7)' }],
		{ duration: 200, delay: MORPH_MS - 200, easing: 'ease-in', fill: 'both' },
	)
	mic.animate([{ opacity: 0, transform: 'scale(0.7)' }, { opacity: 1, transform: 'scale(1)' }], { duration: 220, delay: MORPH_MS - 220, easing: EASE_OUT, fill: 'both' })
	hint.animate([{ opacity: 0, transform: 'translateX(-8px)' }, { opacity: 1, transform: 'none' }], { duration: 240, delay: MORPH_MS - 60, easing: EASE_OUT, fill: 'both' })
	page.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 260, delay: 60, easing: 'ease-out', fill: 'both' })
	dock.animate([{ transform: 'translateY(100%)' }, { transform: 'none' }], { duration: 420, delay: 80, easing: EASE_OUT, fill: 'both' })

	let done = false
	const finish = (field: Element | null) => {
		if (done) return
		done = true
		const fade = () => {
			const out = root.animate([{ opacity: 1 }, { opacity: 0 }], { duration: REVEAL_MS, easing: 'ease-out', fill: 'forwards' })
			out.onfinish = () => {
				root.remove()
				surface.style.visibility = ''
			}
		}
		const r = field?.getBoundingClientRect()
		if (!r || (Math.abs(r.top - to.top) < 1 && Math.abs(r.left - to.left) < 1 && Math.abs(r.width - to.width) < 1 && Math.abs(r.height - to.height) < 1)) return fade()
		ghost.animate([box(to), box(r)], { duration: SETTLE_MS, easing: EASE_OUT, fill: 'forwards' }).finished.then(fade, fade)
	}
	grow.finished.then(() => {
		const started = performance.now()
		let skeletonShown = false
		const wait = () => {
			if (done) return
			const field = document.querySelector('.vigento-dock-field')
			if (field) return finish(field)
			// The route's skeleton is up (it mirrors the chat): let it show, the
			// ghost stays on its composer until the real one arrives.
			if (!skeletonShown && location.pathname.endsWith('/vigento')) {
				skeletonShown = true
				for (const layer of [page, dock]) layer.animate([{ opacity: 1 }, { opacity: 0 }], { duration: REVEAL_MS, easing: 'ease-out', fill: 'forwards' })
			}
			if (performance.now() - started > HOLD_MAX_MS) return finish(null)
			requestAnimationFrame(wait)
		}
		wait()
	}).catch(() => finish(null))
}

const MIC_SVG =
	'<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.25" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><path d="M12 19v3"/></svg>'
