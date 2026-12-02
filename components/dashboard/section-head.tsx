import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

export type SectionLight = 'live' | 'on' | 'off' | 'warn' | 'idle'

const LIGHT: Record<SectionLight, string> = {
	live: 'bg-emerald-500',
	on: 'bg-emerald-500',
	off: 'bg-red-500',
	warn: 'bg-amber-500',
	idle: 'bg-zinc-400',
}

/**
 * SH-D2 — the head card of a section that has tabs (agent, payment gateway,
 * sales, connections, a customer). An ink tile whose light is the section's
 * state, the title, an optional status pill and a one-line summary, and the
 * section's own actions at the end. The section's <SectionTabs> follow the
 * card (outside it, so they can stick under the header).
 *
 * Plain pages without tabs keep <PageHeader>.
 */
export function SectionHead({
	icon,
	title,
	light,
	lightLabel,
	status,
	summary,
	actions,
	back,
	titleExtra,
	className,
}: {
	icon: ReactNode
	title: ReactNode
	light?: SectionLight
	/** Screen readers: what the light means. */
	lightLabel?: string
	/** A short state pill beside the title. */
	status?: ReactNode
	/** One line under the title (hidden on phones unless `summaryOnPhones`). */
	summary?: ReactNode
	actions?: ReactNode
	/** A round back control before the tile (AG-x2, CV-E2, PY-x5). */
	back?: ReactNode
	/** Beside the title: a rename button, a live dot. */
	titleExtra?: ReactNode
	className?: string
}) {
	return (
		<section className={cn('spatial-surface rounded-card', className)}>
			<div className="flex items-center gap-3 px-3 py-3 sm:gap-3.5 sm:px-4">
				{back}
				<div className="relative shrink-0" title={lightLabel}>
					<div className="grid h-10 w-10 place-items-center rounded-[0.875rem] bg-[var(--text-primary)] text-white [&_svg]:h-[1.15rem] [&_svg]:w-[1.15rem]">
						{icon}
					</div>
					{light && (
						<span className="absolute -end-0.5 -top-0.5 flex h-3 w-3">
							{light === 'live' && <span className="ui-live-ring text-emerald-500" />}
							<span className={cn('relative inline-flex h-3 w-3 rounded-full border-2 border-white', LIGHT[light])} />
						</span>
					)}
					{lightLabel && <span className="sr-only">{lightLabel}</span>}
				</div>
				<div className="min-w-0 flex-1">
					<div className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1">
						<h1 className="line-clamp-2 min-w-0 text-[17px] font-extrabold leading-6 tracking-tight text-[var(--text-primary)] [overflow-wrap:anywhere] sm:text-lg sm:leading-7">
							{title}
						</h1>
						{titleExtra}
						{status}
					</div>
					{summary && <div className="truncate text-[12.5px] leading-5 text-[var(--text-muted)] sm:text-[13px]">{summary}</div>}
				</div>
				{/* Phones: icon actions become quiet round buttons (app/globals.css). */}
				{actions && <div className="section-head-actions flex shrink-0 items-center gap-1.5 sm:gap-2">{actions}</div>}
			</div>
		</section>
	)
}
