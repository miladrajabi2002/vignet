import { Skeleton } from '@/components/ui/skeleton'

/** Route skeleton for /conversations: the inbox (and, on desktop, the empty conversation pane). */
export default function ConversationsLoading() {
	const rows = Array.from({ length: 8 }, (_, index) => (
		<div key={index} className="flex items-center gap-3 px-3 py-2.5">
			<Skeleton delay={-80 - index * 20} className="h-10 w-10 shrink-0 rounded-full" />
			<div className="min-w-0 flex-1 space-y-1.5">
				<Skeleton delay={-90 - index * 20} className="h-3.5 w-28 rounded" />
				<Skeleton delay={-100 - index * 20} className="h-3 w-48 max-w-full rounded" />
			</div>
		</div>
	))
	return (
		<div className="flex min-w-0 flex-col gap-3 lg:-mb-6">
			<div className="flex items-center gap-3 pb-3 lg:hidden">
				<Skeleton delay={-20} className="h-10 w-10 rounded-[13px]" />
				<Skeleton delay={-40} className="h-6 w-28 rounded-lg" />
			</div>
			<div className="cv-screen" data-route="list">
				<section className="cv-inbox" aria-busy="true">
					<div className="cv-inbox-head"><Skeleton delay={-40} className="h-6 w-24 rounded-lg" /></div>
					<div className="p-3 lg:px-3 lg:py-0"><Skeleton delay={-60} className="h-10 w-full rounded-full lg:h-[2.375rem]" /></div>
					{/* Desktop pane: the status tabs under the search. */}
					<div className="hidden items-center gap-4 border-b border-[var(--border-subtle)] px-4 pb-3.5 pt-4 lg:flex">
						{[10, 16, 9, 13].map((w, index) => <Skeleton key={index} delay={-70 - index * 10} className="h-3 rounded" style={{ width: `${w * 4}px` }} />)}
					</div>
					<div className="pb-2 lg:pt-1">{rows}</div>
				</section>
				<section className="cv-thread cv-thread-empty" aria-hidden="true">
					<Skeleton delay={-120} className="h-12 w-12 rounded-full" />
					<Skeleton delay={-140} className="h-4 w-36 rounded" />
				</section>
			</div>
		</div>
	)
}
