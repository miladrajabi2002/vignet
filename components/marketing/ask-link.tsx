'use client'

import Link from '@/components/marketing/marketing-link'
import { useEffect, useState, type MouseEvent } from 'react'
import { Sparkles } from 'lucide-react'
import { cn } from '@/lib/utils'

/** What the visitor tapped: a sample question to put in the box, or the mic. */
export type AskIntent = { q?: string; voice?: boolean }

/** Off the homepage the link goes to /#ask; the intent waits here for the chat. */
export const ASK_INTENT_KEY = 'vg-ask-intent'

/** Sample questions the ask field cycles through. The first one is the label. */
export const ASK_QUESTIONS = {
	fa: ['از من بپرس…', 'قیمت پلن‌ها چقدره؟', 'اینستاگرامم وصل میشه؟', 'با ووکامرس کار می‌کنه؟', 'پیام صوتی هم جواب میده؟'],
	en: ['Ask me anything…', 'How much are the plans?', 'Does it connect Instagram?', 'Works with WooCommerce?', 'Does it answer voice notes?'],
} as const

/**
 * Opens «از ویجنت بپرس» (components/marketing/site/home/ask-vigent.tsx). On the
 * homepage it opens in place; elsewhere the link navigates to /#ask and the
 * intent rides along in sessionStorage.
 */
export function openAskVigent(event: MouseEvent<HTMLAnchorElement>, onHome: boolean, intent: AskIntent = {}) {
	if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
	if (!onHome) {
		try {
			if (intent.q) sessionStorage.setItem(ASK_INTENT_KEY, JSON.stringify({ q: intent.q }))
		} catch {
			/* storage blocked: the chat just opens empty */
		}
		return
	}
	event.preventDefault()
	window.dispatchEvent(new CustomEvent<AskIntent>('vg:ask', { detail: intent }))
}

/** Moves to the next sample question every 4s; holds while hovered or focused. */
export function useAskCycle(count: number, paused: boolean) {
	const [state, setState] = useState({ i: 0, prev: -1 })
	useEffect(() => {
		if (paused || count < 2) return
		if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
		const id = window.setInterval(() => {
			if (document.hidden) return
			setState((s) => ({ i: (s.i + 1) % count, prev: s.i }))
		}, 4000)
		return () => window.clearInterval(id)
	}, [count, paused])
	return state
}

/**
 * The cycling line: the old question slides up and out while the next one
 * rises in (transform + opacity only, fixed-height slot, so nothing reflows).
 * Screen readers get the link's own label instead.
 */
export function AskCycleText({ items, state, className }: { items: readonly string[]; state: { i: number; prev: number }; className?: string }) {
	return (
		<span aria-hidden className={cn('relative block min-w-0 flex-1 overflow-hidden', className)}>
			{state.prev >= 0 ? (
				<span key={`out-${state.prev}-${state.i}`} className="vg-ask-out absolute inset-0 truncate">{items[state.prev]}</span>
			) : null}
			<span key={`in-${state.i}`} className={cn('absolute inset-0 truncate', state.prev >= 0 && 'vg-ask-in')}>{items[state.i]}</span>
		</span>
	)
}

/**
 * The header's «از من بپرس»: a compact field-like pill. From lg up it cycles
 * sample questions; a click opens the chat with the question on screen typed
 * in (never sent). Tablets keep the short label so the row stays clear of the
 * centred logo.
 */
export function AskLink({
	href,
	onHome,
	label,
	ariaLabel,
	locale,
	className,
}: {
	href: string
	onHome: boolean
	label: string
	ariaLabel: string
	locale: 'fa' | 'en'
	className?: string
}) {
	const items = ASK_QUESTIONS[locale]
	const [paused, setPaused] = useState(false)
	// Only the lg field shows the questions; tablets show the static label.
	const [wide, setWide] = useState(false)
	useEffect(() => {
		const query = window.matchMedia('(min-width: 1024px)')
		const sync = () => setWide(query.matches)
		sync()
		query.addEventListener('change', sync)
		return () => query.removeEventListener('change', sync)
	}, [])
	const cycle = useAskCycle(items.length, paused || !wide)
	return (
		<Link
			href={href}
			prefetch={false}
			aria-label={ariaLabel}
			onClick={(event) => openAskVigent(event, onHome, { q: wide && cycle.i > 0 ? items[cycle.i] : undefined })}
			onPointerEnter={() => setPaused(true)}
			onPointerLeave={() => setPaused(false)}
			onFocus={() => setPaused(true)}
			onBlur={() => setPaused(false)}
			className={cn('vg-ask-field vg-press group inline-flex h-10 min-h-10 items-center gap-2 rounded-xl px-3 text-[13px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] lg:w-[12rem] lg:text-[14px]', className)}
		>
			<span key={cycle.i} aria-hidden className={cn('vg-ask-spark grid size-4 shrink-0 place-items-center', cycle.prev >= 0 && 'vg-ask-tick')}>
				<Sparkles className="size-[15px]" strokeWidth={2} />
			</span>
			<span className="font-medium lg:hidden">{label}</span>
			<AskCycleText items={items} state={cycle} className="hidden h-5 leading-5 lg:block" />
		</Link>
	)
}
