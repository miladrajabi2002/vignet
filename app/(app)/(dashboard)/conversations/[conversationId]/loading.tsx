import { Skeleton } from '@/components/ui/skeleton'

/**
 * Route-level skeleton for /conversations/[conversationId]: the same surface
 * as the page (artifact «پنل طلایی» · note 2) — the inbox pane on desktop, and
 * the conversation with its one-line bar and a few bubbles.
 */
export default function ConversationDetailLoading() {
	return (
		<div className="mx-auto flex min-w-0 flex-col max-md:-mb-[calc(6rem+env(safe-area-inset-bottom))] lg:-mb-6">
			<div className="cv-screen" data-route="thread" data-info="false" data-tab="thread">
				<section className="cv-inbox cv-inbox-pane" aria-busy="true">
					<div className="cv-inbox-head">
						<Skeleton delay={-40} className="h-6 w-24 rounded-lg" />
					</div>
					<div className="px-3"><Skeleton delay={-60} className="h-[2.375rem] w-full rounded-full" /></div>
					{/* The status tabs under the search (underline tabs in the pane, app/panel.css). */}
					<div className="filter-chips mt-2">
						{[8, 16, 8, 12].map((width, index) => (
							<span key={index} className="filter-chip" aria-pressed={index === 0}>
								<Skeleton delay={-70 - index * 10} className="h-3 rounded-full" style={{ width: `${width * 4}px` }} />
							</span>
						))}
					</div>
					<div className="space-y-1 px-2 pt-1">
						{Array.from({ length: 7 }, (_, index) => (
							<div key={index} className="flex items-center gap-3 rounded-[14px] px-2 py-2.5">
								<Skeleton delay={-80 - index * 20} className="h-10 w-10 shrink-0 rounded-full" />
								<div className="min-w-0 flex-1 space-y-1.5">
									<Skeleton delay={-90 - index * 20} className="h-3.5 w-24 rounded" />
									<Skeleton delay={-100 - index * 20} className="h-3 w-40 max-w-full rounded" />
								</div>
							</div>
						))}
					</div>
				</section>
				<section className="cv-thread" aria-busy="true">
					<div className="flex min-h-[3.75rem] items-center gap-3 border-b border-[var(--border-subtle)] px-4">
						<Skeleton delay={-60} className="h-10 w-10 shrink-0 rounded-full" />
						<div className="space-y-1.5">
							<Skeleton delay={-80} className="h-4 w-28 rounded" />
							<Skeleton delay={-100} className="h-3 w-20 rounded" />
						</div>
					</div>
					<div className="flex flex-1 flex-col gap-3 p-4" dir="ltr">
						<Skeleton delay={-120} className="h-10 w-56 max-w-[70%] self-start rounded-[18px]" />
						<Skeleton delay={-140} className="h-14 w-64 max-w-[74%] self-end rounded-[18px]" />
						<Skeleton delay={-160} className="h-10 w-48 max-w-[70%] self-start rounded-[18px]" />
						<Skeleton delay={-180} className="h-16 w-72 max-w-[78%] self-end rounded-[18px]" />
					</div>
				</section>
			</div>
		</div>
	)
}
