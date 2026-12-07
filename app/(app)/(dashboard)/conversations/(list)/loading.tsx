import { DashboardHeaderSkeleton } from '@/components/dashboard/dashboard-skeletons'
import { Skeleton } from '@/components/ui/skeleton'

/**
 * Route skeleton for /conversations. It wears the inbox's own classes
 * (`cv-inbox`, `cv-inbox-filters`, `filter-chips`, `cv-mlist`, `cv-rows`;
 * app/panel.css), so every width gets the page's own layout:
 *  - phones: the page header, then on the page colour the search with the
 *    filters button and the four statuses as one segmented row, then the
 *    rows as their own card (46px pictures);
 *  - tablets: the inbox card — search, status chips, the count line, rows;
 *  - from 1024px: the two-pane surface — the pane head (title + bulk menu),
 *    an inset search, underline status tabs, rows — beside the empty thread.
 */
export default function ConversationsLoading() {
	const statuses = [8, 16, 8, 12]
	return (
		<div className="flex min-w-0 flex-col gap-3 lg:-mb-6" role="status" aria-busy="true">
			<span className="sr-only">در حال بارگذاری گفتگوها…</span>
			<div className="lg:hidden">
				<DashboardHeaderSkeleton actions={1} compactOnMobile />
			</div>
			<div className="cv-screen" data-route="list">
				<section className="cv-inbox" aria-hidden="true">
					<div className="cv-inbox-filters">
						<div className="ui-fbar">
							<div className="cv-inbox-head">
								<Skeleton delay={-40} className="h-5 w-20 rounded-md" />
								<Skeleton delay={-50} className="h-3 w-16 rounded-full" />
								<span className="flex-1" />
								<Skeleton delay={-60} className="h-8 w-8 rounded-full" />
							</div>
							<div className="ui-fbar-compact">
								<div className="flex items-center gap-2">
									<Skeleton delay={-60} className="h-[2.875rem] min-w-0 flex-1 rounded-control md:h-11 lg:h-[2.375rem]" />
									<Skeleton delay={-90} className="h-[2.875rem] w-[2.875rem] shrink-0 rounded-control md:hidden" />
								</div>
							</div>
							<div className="ui-fbar-full flex-wrap items-center gap-2">
								<Skeleton delay={-60} className="h-11 min-w-[12rem] flex-1 rounded-control lg:h-[2.375rem]" />
							</div>
							<div className="filter-chips mt-2">
								{statuses.map((width, index) => (
									<span key={index} className="filter-chip" aria-pressed={index === 0}>
										<Skeleton delay={-70 - index * 20} className="h-3 rounded-full" style={{ width: `${width * 4}px` }} />
									</span>
								))}
							</div>
						</div>
					</div>
					<div className="cv-inbox-meta">
						<Skeleton delay={-80} className="h-3 w-16 rounded-full" />
					</div>
					<div className="cv-inbox-list">
						{/* Phones (and touch tablets): the rows as their own card. */}
						<div className="cv-mlist divide-y divide-[var(--border-subtle)] overflow-hidden rounded-b-card md:hidden md:[@media(hover:none)_and_(pointer:coarse)]:block">
							{Array.from({ length: 8 }, (_, index) => <InboxRowSkeleton key={index} index={index} phone />)}
						</div>
						<div className="cv-rows">
							{Array.from({ length: 8 }, (_, index) => <InboxRowSkeleton key={index} index={index} />)}
						</div>
					</div>
				</section>
				<section className="cv-thread cv-thread-empty" aria-hidden="true">
					<Skeleton delay={-120} className="h-12 w-12 rounded-full" />
					<Skeleton delay={-140} className="h-4 w-36 rounded" />
				</section>
			</div>
		</div>
	)
}

/** One inbox row (ConversationRowBody): picture, name + time, then the preview. */
function InboxRowSkeleton({ index, phone = false }: { index: number; phone?: boolean }) {
	const delay = -80 - index * 20
	return (
		<div className={phone ? 'flex items-center gap-3 px-4 py-[0.6875rem]' : 'cv-row flex items-center px-3 py-2.5 lg:px-2.5'}>
			<span className="flex min-w-0 flex-1 items-center gap-3">
				<Skeleton delay={delay} className={phone ? 'h-[2.875rem] w-[2.875rem] shrink-0 rounded-full' : 'h-10 w-10 shrink-0 rounded-full'} />
				<span className="min-w-0 flex-1">
					<span className="flex min-w-0 items-center justify-between gap-2">
						<Skeleton delay={delay - 10} className="h-3.5 w-28 max-w-full rounded" />
						<Skeleton delay={delay - 20} className="h-2.5 w-9 shrink-0 rounded-full" />
					</span>
					<Skeleton delay={delay - 30} className="mt-2 h-3 w-48 max-w-full rounded" />
				</span>
			</span>
		</div>
	)
}
