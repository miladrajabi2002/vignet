import { BackRowSkeleton } from '@/components/dashboard/agent-detail-skeletons'
import { Skeleton } from '@/components/ui/skeleton'
import {
  AsideCardsSkeleton,
  MobileTabBar2Skeleton,
  ThreadCardSkeleton,
} from '@/components/dashboard/pages-skeletons'

/**
 * Route-level skeleton for /conversations/[conversationId] — an exact
 * mirror of the page: back button (phones), the one-line contact header, the mobile
 * 2-tab bar (گفتگو / جزئیات) and the thread + details grid. The source
 * grid class carries an `inmax` typo whose rule arrives with the page's
 * CSS chunk, so the loading file uses the equivalent well-formed class —
 * same 21rem aside beside the thread at lg+.
 */
export default function ConversationDetailLoading() {
  return (
    <div className="mx-auto flex h-full max-w-none flex-col gap-3 max-md:-mb-[calc(6rem+env(safe-area-inset-bottom))] lg:-mb-6 lg:h-[calc(100dvh-8.5rem)] lg:min-h-[36rem]">
      <BackRowSkeleton delay={-40} className="w-fit self-start shrink-0 lg:hidden" />

      {/* Contact header: one quiet line — back icon (lg), avatar, name with
          the live dot and badges, then resolve / delete. */}
      <div data-conv-head className="spatial-surface flex shrink-0 items-center gap-3 rounded-card p-3 lg:py-2.5">
        <Skeleton delay={-80} className="hidden h-10 w-10 shrink-0 rounded-full lg:block" />
        <Skeleton delay={-80} className="h-10 w-10 shrink-0 rounded-full" />
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <Skeleton delay={-80} className="h-6 w-32 max-w-full rounded-lg" />
          <Skeleton delay={-100} className="h-2 w-2 shrink-0 rounded-full" />
          <Skeleton delay={-120} className="h-5 w-16 shrink-0 rounded-full" />
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <Skeleton delay={-140} className="h-10 w-16 rounded-control sm:w-20" />
          <Skeleton delay={-160} className="h-10 w-10 rounded-control" />
        </div>
      </div>

      {/* Mobile thread/details tabs */}
      <MobileTabBar2Skeleton delay={-120} />

      {/* Thread + details (2 columns at lg, mirrors the real grid) */}
      <div className="grid min-h-[calc(100dvh-11rem)] gap-4 lg:min-h-0 lg:flex-1 lg:grid-cols-[minmax(0,1fr)_21rem]">
        <ThreadCardSkeleton delay={-160} />
        <AsideCardsSkeleton delay={-220} cards={3} />
      </div>
    </div>
  )
}
