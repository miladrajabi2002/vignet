'use client'

import { useRef, useState } from 'react'
import Link from 'next/link'
import { AnimatePresence, motion, useReducedMotion, type PanInfo } from 'framer-motion'
import { EASE } from '@/lib/motion'
import { cn } from '@/lib/utils'

export type DeckTone = 'warn' | 'bad' | 'neutral'

export interface DeckRow {
	key: string
	title: string
	detail: string
	href: string
	action: string
	tone: DeckTone
	primary?: boolean
}

/** The same dots as the desktop rows (waiting.tsx keeps its own copy: it is a server module). */
const DOT_TONE: Record<DeckTone, string> = { warn: 'bg-[#d97706]', bad: 'bg-[#dc2626]', neutral: 'bg-[#c9c5bf]' }

/** How the cards under the top one peek out: lower, smaller, quieter. */
const DEPTH = [
	{ y: 0, scale: 1, opacity: 1 },
	{ y: 8, scale: 0.96, opacity: 1 },
	{ y: 16, scale: 0.92, opacity: 1 },
] as const

/**
 * W5 (owner's pick): on a phone, «منتظر شما» is a small deck instead of a
 * list. The most urgent thing is on top with its action; «بعدی» (or a swipe)
 * sends it to the bottom and brings the next one up. Nothing is dismissed:
 * the deck only changes which card is on top. Desktop keeps the list.
 */
export function WaitingDeck({ rows, lang }: { rows: DeckRow[]; lang: 'fa' | 'en' }) {
	const fa = lang === 'fa'
	const reduce = useReducedMotion()
	const [top, setTop] = useState(0)
	const [leaving, setLeaving] = useState<string | null>(null)
	// A swipe that starts on the action must not also open it.
	const dragged = useRef(false)
	const nf = new Intl.NumberFormat(fa ? 'fa-IR' : 'en-US')
	const count = rows.length
	const at = top % count
	const visible = Array.from({ length: Math.min(3, count) }, (_, depth) => ({ row: rows[(at + depth) % count], depth }))
	// The top card leaves toward the reading direction's end.
	const away = fa ? -56 : 56

	const next = () => {
		if (leaving) return
		if (reduce) setTop((value) => value + 1)
		else setLeaving(rows[at].key)
	}
	const onDragEnd = (_: unknown, info: PanInfo) => {
		window.requestAnimationFrame(() => { dragged.current = false })
		if (Math.abs(info.offset.x) > 72 || Math.abs(info.velocity.x) > 500) next()
	}

	return (
		<div className="px-3.5 pb-3.5" role="group" aria-roledescription={fa ? 'دستهٔ کارت' : 'card deck'} aria-label={fa ? 'منتظر شما' : 'Waiting for you'}>
			<div className="relative h-[124px]">
				<AnimatePresence initial={false}>
					{visible.slice().reverse().map(({ row, depth }) => {
						const isTop = depth === 0
						const goingAway = leaving === row.key
						return (
							<motion.div
								key={row.key}
								aria-hidden={!isTop || undefined}
								inert={!isTop || undefined}
								className={cn(
									'absolute inset-x-0 top-0 flex h-[108px] flex-col justify-between rounded-card border border-[var(--border-subtle)] px-3.5 py-2.5',
									isTop ? 'bg-[var(--bg-elevated)] shadow-[var(--elev-1)]' : 'bg-[var(--bg-muted)]',
								)}
								style={{ zIndex: 3 - depth, transformOrigin: 'top center' }}
								initial={{ ...DEPTH[Math.min(2, depth + 1)], opacity: 0 }}
								animate={goingAway ? { x: away, opacity: 0, y: 0, scale: 1 } : { x: 0, ...DEPTH[depth] }}
								exit={{ opacity: 0, transition: { duration: 0.12, ease: EASE.exit } }}
								transition={reduce ? { duration: 0 } : goingAway ? { duration: 0.2, ease: EASE.exit } : { duration: 0.28, ease: EASE.enter }}
								onAnimationComplete={() => {
									if (goingAway) {
										setLeaving(null)
										setTop((value) => value + 1)
									}
								}}
								drag={isTop && !leaving && !reduce ? 'x' : false}
								dragSnapToOrigin
								onDragStart={() => { dragged.current = true }}
								dragElastic={0.5}
								onDragEnd={isTop ? onDragEnd : undefined}
							>
								<span className={cn('flex min-w-0 items-center gap-2', !isTop && 'opacity-0')}>
									<span aria-hidden className={cn('h-2 w-2 shrink-0 rounded-full', DOT_TONE[row.tone])} />
									<span className="min-w-0 flex-1">
										<b className="block truncate text-[13px] leading-[21px] text-[var(--text-primary)]">{row.title}</b>
										<span className="block truncate text-[12px] leading-[19px] text-[var(--text-muted)]">{row.detail}</span>
									</span>
								</span>
								<span className={cn('flex items-center justify-between gap-2', !isTop && 'opacity-0')}>
									<span className="text-[12px] tabular-nums text-[var(--text-muted)]">
										{fa ? `${nf.format(at + 1)} از ${nf.format(count)}` : `${at + 1} of ${count}`}
									</span>
									<span className="flex items-center gap-1.5">
										<button
											type="button"
											onClick={() => { if (!dragged.current) next() }}
											className="spatial-press inline-flex min-h-10 items-center rounded-chip px-3 text-[13px] font-semibold text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
										>
											{fa ? 'بعدی' : 'Next'}
										</button>
										<Link
											href={row.href}
											draggable={false}
											onClick={(event) => { if (dragged.current) event.preventDefault() }}
											className={cn(
												'spatial-press inline-flex min-h-10 items-center rounded-chip px-3.5 text-[13px] font-bold',
												row.primary ? 'bg-black text-white' : 'bg-[var(--bg-hover)] text-[var(--text-primary)]',
											)}
										>
											{row.action}
										</Link>
									</span>
								</span>
							</motion.div>
						)
					})}
				</AnimatePresence>
			</div>
			<p className="sr-only" aria-live="polite">
				{fa ? `${nf.format(at + 1)} از ${nf.format(count)}: ${rows[at].title}` : `${at + 1} of ${count}: ${rows[at].title}`}
			</p>
		</div>
	)
}
