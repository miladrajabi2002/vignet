import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

export type SectionLight = 'live' | 'on' | 'off' | 'warn' | 'idle'

/**
 * SH-D2 — the head of a section that has tabs (artifact «پنل طلایی» · note 6:
 * no card; the title sits on the canvas and the tabs' own line closes it) (agent, payment gateway,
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
		<header className={cn('pageh tabbed', className)}>
			{back}
			<div className="pageh-tile" title={lightLabel}>
				{icon}
				{light && (
					<span className={cn('pageh-light', light === 'live' && 'ui-live-host')} style={{ background: light === 'live' || light === 'on' ? 'var(--green)' : light === 'warn' ? 'var(--amber)' : light === 'off' ? 'var(--red)' : '#a1a1aa' }}>
						{light === 'live' && <span className="ui-live-ring text-emerald-500" />}
					</span>
				)}
				{lightLabel && <span className="sr-only">{lightLabel}</span>}
			</div>
			<div className="pageh-main">
				{/* With a rename button the row never wraps: a long name clamps to
				    two lines and the pencil stays beside it instead of dropping
				    onto a line of its own under the title. */}
				<div className={cn('pageh-ttl', titleExtra && 'pageh-ttl--inline')}>
					<h1 className="line-clamp-2">{title}</h1>
					{titleExtra}
					{status}
				</div>
				{summary && <div className="pageh-sub line-clamp-2">{summary}</div>}
			</div>
			{/* Phones: icon actions become quiet round buttons (app/globals.css). */}
			{actions && <div className="pageh-acts section-head-actions">{actions}</div>}
		</header>
	)
}
