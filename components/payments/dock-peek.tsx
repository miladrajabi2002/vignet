'use client'

import { forwardRef, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { buttonClass } from '@/components/ui/button-styles'
import { cn } from '@/lib/utils'

/*
 * What waits for the owner inside a conversation, one look everywhere:
 *
 * - AttentionBar: a quiet row at the top of the thread (desktop, tablet):
 *   a tinted icon, what it is, its code, the amount and «بررسی» in the
 *   shared secondary button's look (owner: default buttons). The same
 *   row carries the decision afterwards and folds away.
 * - DockPeek: phones dock it over the reply box as a tab instead
 *   (artifact «پنل طلایی», .mcomposer.has-peek): it slides in, swaps in place
 *   when one item follows another, and folds down when nothing is left.
 */

export type AttentionTone = 'amber' | 'gold' | 'ok' | 'bad' | 'quiet'

/** Phones dock what waits for the owner above the reply box. */
const PEEK_QUERY = '(max-width: 767px)'
const useIsoLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect

/**
 * The reply box's peek slot on phones, found before paint so a tab that
 * replaces another (a confirmed payment becoming a paid order) never leaves
 * a frame without one.
 */
export function usePeekSlot(enabled: boolean): HTMLElement | null {
	const [slot, setSlot] = useState<HTMLElement | null>(null)
	useIsoLayoutEffect(() => {
		if (!enabled) return
		const media = window.matchMedia(PEEK_QUERY)
		const update = () => setSlot(media.matches ? document.querySelector<HTMLElement>('[data-composer-peek]') : null)
		update()
		media.addEventListener('change', update)
		return () => media.removeEventListener('change', update)
	}, [enabled])
	return enabled ? slot : null
}

/** When the last tab left the slot: a new one within a beat swaps in place instead of sliding in. */
let lastPeekGone = 0
const SWAP_WINDOW_MS = 400

export const FOLD_MS = 260

function reducedMotion() {
	return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

/**
 * The tab over the reply box. `leaving` folds it down (with the white sheet
 * behind the reply box fading back to the canvas); call the refresh after
 * FOLD_MS.
 */
export const DockPeek = forwardRef<HTMLButtonElement, {
	slot: HTMLElement
	tone: AttentionTone
	icon: ReactNode
	title: ReactNode
	meta?: ReactNode
	label: string
	onClick?: () => void
	disabled?: boolean
	expanded?: boolean
	leaving?: boolean
	/** Changes when the tab's content changes (a stamp), to replay its line in. */
	stateKey?: string
}>(function DockPeek({ slot, tone, icon, title, meta, label, onClick, disabled, expanded, leaving = false, stateKey }, forwardedRef) {
	const ref = useRef<HTMLButtonElement | null>(null)

	// In: a swap only refreshes the line; a first tab rises in, and the
	// thread keeps its last message above it when it was at the bottom.
	useIsoLayoutEffect(() => {
		const node = ref.current
		if (!node) return
		const swap = performance.now() - lastPeekGone < SWAP_WINDOW_MS
		if (!swap) {
			const below = document.documentElement.scrollHeight - (window.scrollY + window.innerHeight)
			if (below < node.offsetHeight + 160) window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'auto' })
			if (!reducedMotion()) node.animate([{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }], { duration: 280, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' })
		}
		return () => { lastPeekGone = performance.now() }
	}, [])

	// Out: fold to nothing while the sheet behind fades (CSS, [data-leaving]).
	useEffect(() => {
		const node = ref.current
		if (!leaving || !node) return
		if (reducedMotion()) {
			node.style.display = 'none'
			return
		}
		const height = node.offsetHeight
		node.style.overflow = 'hidden'
		node.animate(
			[
				{ height: `${height}px`, opacity: 1, marginBottom: '0.25rem' },
				{ height: `${height}px`, opacity: 0, marginBottom: '0.25rem', offset: 0.35 },
				{ height: '0px', opacity: 0, marginBottom: '0px', paddingTop: '0px', paddingBottom: '0px' },
			],
			{ duration: FOLD_MS, easing: 'cubic-bezier(0.55, 0, 1, 0.45)', fill: 'forwards' },
		)
	}, [leaving])

	return createPortal(
		<button
			ref={(node) => {
				ref.current = node
				if (typeof forwardedRef === 'function') forwardedRef(node)
				else if (forwardedRef) forwardedRef.current = node
			}}
			type="button"
			data-tone={tone}
			data-leaving={leaving ? '' : undefined}
			onClick={onClick}
			disabled={disabled || leaving}
			aria-haspopup={onClick ? 'dialog' : undefined}
			aria-expanded={onClick ? expanded : undefined}
			aria-label={label}
			className="conv-peek"
		>
			<span aria-hidden className="conv-peek-grab" />
			<span key={stateKey} className="conv-peek-line">
				{icon}
				<b>{title}</b>
				{meta ? <span className="conv-peek-amt tabular-nums">{meta}</span> : null}
			</span>
		</button>,
		slot,
	)
})

/**
 * The row at the top of the thread. A button while it waits; with `stamp`
 * it states the decision. `dock` marks a row that phones show as a DockPeek
 * instead (hidden there by CSS, so it never paints before hydration);
 * `leaving` folds it away before the page refreshes.
 */
export const AttentionBar = forwardRef<HTMLButtonElement, {
	tone: AttentionTone
	icon: ReactNode
	title: ReactNode
	detail?: ReactNode
	amount?: ReactNode
	cta?: string
	fa: boolean
	onClick?: () => void
	expanded?: boolean
	dock?: boolean
	leaving?: boolean
	stamp?: boolean
	end?: ReactNode
}>(function AttentionBar({ tone, icon, title, detail, amount, cta, onClick, expanded, dock = false, leaving = false, stamp = false, end }, ref) {
	const body = (
		<>
			<span className="cv-attn-ic" aria-hidden>{icon}</span>
			<span className="cv-attn-tx">
				<b>{title}</b>
				{detail ? <small>{detail}</small> : null}
			</span>
			{amount ? <span className="cv-attn-amt">{amount}</span> : null}
			{end}
			{cta && onClick ? (
				// The whole row is the control; the action wears the shared button's look.
				<span className={buttonClass('secondary', 'sm', 'cv-attn-cta shrink-0')}>{cta}</span>
			) : null}
		</>
	)
	return (
		<div className="cv-attn-wrap" data-dock={dock ? '' : undefined} data-leaving={leaving ? '' : undefined}>
			<div>
				{onClick && !stamp ? (
					<button ref={ref} type="button" data-tone={tone} onClick={onClick} aria-haspopup="dialog" aria-expanded={expanded} className="cv-attn">
						{body}
					</button>
				) : (
					<div role={stamp ? 'status' : undefined} data-tone={tone} className={cn('cv-attn', stamp && 'cv-attn-stamp')}>
						{body}
					</div>
				)}
			</div>
		</div>
	)
})
