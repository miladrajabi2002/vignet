import Link from 'next/link'
import type { ReactNode } from 'react'
import { ArrowLeft, ArrowRight, CheckCircle2, type LucideIcon } from 'lucide-react'
import { cn } from '@/lib/utils'

/*
 * Overview "operations center" (redesign, 1405).
 *
 * Everything here is server-rendered from the workspace's real numbers; the
 * only motion is CSS (the site's `.vg-*` sequence), paused off-screen by
 * MotionPauser and frozen for reduced motion. The 7-day flow placed in it
 * is the client-side live stage (components/dashboard/live-stage.tsx).
 */

type Locale = 'fa' | 'en'


function fmt(locale: Locale, value: number) {
	return new Intl.NumberFormat(locale === 'fa' ? 'fa-IR' : 'en-US').format(value)
}

/* ── «چه چیزی منتظر من است؟» beside the live stage ─────────────────────── */

export type WaitingItem = {
	key: string
	/** «۲ گفتگو منتظر پاسخ شماست» */
	title: string
	detail: string
	href: string
	/** The one button on the row: «پاسخ بدهید». */
	action: string
	icon: LucideIcon
	/** Urgent rows (a person or a payment waiting) get the warm tint. */
	urgent: boolean
}

export function OpsCenter({
	locale,
	waiting,
	idleAction,
	flow,
}: {
	locale: Locale
	/** Already ordered by urgency; empty means nothing waits for the owner. */
	waiting: WaitingItem[]
	/** The quiet link shown when nothing is waiting. */
	idleAction: { href: string; label: string }
	flow: ReactNode
}) {
	const fa = locale === 'fa'
	const Arrow = fa ? ArrowLeft : ArrowRight

	return (
		<section aria-labelledby="ops-title" className="dashboard-arrival dashboard-intro relative overflow-hidden rounded-card border border-[var(--border-subtle)]">
			<div className="grid grid-cols-1 gap-0 xl:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)]">
				<div className="relative flex flex-col p-5 sm:p-6">
					<div className="flex items-center gap-2">
						<h1 id="ops-title" className="text-[17px] font-bold leading-7 text-[var(--text-primary)] sm:text-[19px]">
							{fa ? 'چه چیزی منتظر من است؟' : 'What is waiting for me?'}
						</h1>
						{waiting.length > 0 && (
							<span className="ui-chip ui-chip-warn tabular-nums">{fmt(locale, waiting.length)}</span>
						)}
					</div>

					{waiting.length ? (
						<ul className="mt-4 space-y-2">
							{waiting.map((item) => {
								const Icon = item.icon
								return (
									<li key={item.key}>
										<Link
											href={item.href}
											className={cn(
												'spatial-press group flex min-h-[4.25rem] items-center gap-3 rounded-2xl border p-3 transition-colors',
												item.urgent ? 'border-amber-300/70 bg-amber-50/80 hover:border-amber-400' : 'border-[var(--border-default)] bg-white hover:border-[var(--border-hover)]',
											)}
										>
											<span className={cn('grid h-10 w-10 shrink-0 place-items-center rounded-xl', item.urgent ? 'bg-white text-amber-800' : 'bg-[var(--bg-surface)] text-[var(--text-secondary)]')}>
												<Icon className="h-[1.1rem] w-[1.1rem]" aria-hidden="true" />
											</span>
											<span className="min-w-0 flex-1">
												<span className={cn('block text-[14px] font-bold leading-6', item.urgent ? 'text-amber-950' : 'text-[var(--text-primary)]')}>{item.title}</span>
												<span className={cn('block truncate text-[13px] leading-5', item.urgent ? 'text-amber-900/75' : 'text-[var(--text-muted)]')}>{item.detail}</span>
											</span>
											<span className={cn(
												'inline-flex min-h-9 min-w-9 shrink-0 items-center justify-center gap-1 rounded-xl px-2.5 text-[13px] font-semibold transition-colors sm:px-3',
												item.urgent ? 'bg-[#111] text-white group-hover:bg-black' : 'bg-[var(--bg-surface)] text-[var(--text-primary)] group-hover:bg-[var(--bg-muted)]',
											)}>
												<span className="hidden sm:inline">{item.action}</span>
												<Arrow className="h-3.5 w-3.5" aria-hidden="true" />
											</span>
										</Link>
									</li>
								)
							})}
						</ul>
					) : (
						<div className="mt-4 rounded-2xl bg-[var(--bg-surface)] px-4 py-5">
							<p className="flex items-center gap-2 text-[15px] font-bold text-[var(--text-primary)]">
								<CheckCircle2 className="h-5 w-5 shrink-0 text-[var(--ok)]" aria-hidden="true" />
								{fa ? 'چیزی منتظر شما نیست.' : 'Nothing is waiting for you.'}
							</p>
							<p className="mt-1 ps-7 text-[13px] leading-6 text-[var(--text-muted)]">
								{fa ? 'ایجنت به بقیهٔ گفتگوها جواب می‌دهد و هر چه به شما نیاز داشته باشد همین‌جا می‌آید.' : 'The agent is answering the rest; anything that needs you shows up here.'}
							</p>
							<Link href={idleAction.href} className="ui-link mt-3 ps-7 text-[13px]">
								{idleAction.label}
								<Arrow className="h-3.5 w-3.5" aria-hidden="true" />
							</Link>
						</div>
					)}
				</div>

				<div className="border-t border-[var(--border-subtle)] p-4 sm:p-6 xl:border-s xl:border-t-0">{flow}</div>
			</div>
		</section>
	)
}
