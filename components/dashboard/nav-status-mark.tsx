import { cn } from '@/lib/utils'
import type { NavStatus } from '@/lib/dashboard/nav-status'

/**
 * The mark beside a menu item: a breathing green dot while a connection is
 * live, an amber dot while it is half set up, a quiet grey count when work
 * waits for the owner (the rail's .rail-count.quiet, opaque here because it
 * sits on an icon), a red dot when something failed. The label goes to
 * screen readers; the item's own title carries it as a tooltip.
 */
export function NavStatusMark({ status, locale, className }: { status: NavStatus; locale: string; className?: string }) {
	return (
		<span className={cn('inline-flex shrink-0 items-center', className)}>
			<span className="sr-only">{status.label}</span>
			{status.tone === 'alert' && status.count ? (
				<span aria-hidden className="num-center grid h-5 min-w-5 place-items-center rounded-full bg-[var(--bg-muted)] px-1.5 text-[12px] font-semibold leading-none text-[var(--text-secondary)]">
					{status.count.toLocaleString(locale === 'en' ? 'en-US' : 'fa-IR')}
				</span>
			) : (
				<span aria-hidden className={cn('nav-status-dot', `nav-status-${status.tone}`)} />
			)}
		</span>
	)
}
