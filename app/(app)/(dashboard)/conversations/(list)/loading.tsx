import { InboxCardSkeleton, Skeleton } from '@/components/ui/skeleton'
import {
  CrmFiltersSkeleton,
  DashboardHeaderSkeleton,
} from '@/components/dashboard/dashboard-skeletons'

/**
 * Route-level skeleton for /conversations — an exact mirror of the inbox:
 * PageHeader (2 compact actions), then one wrapper card holding the sticky
 * filter bar, the "N conversations" strip, and either the mobile card feed
 * or the desktop row list.
 */
export default function ConversationsLoading() {
  return (
    <div
      role="status"
      aria-busy="true"
      className="mx-auto flex min-w-0 max-w-none flex-col gap-3"
    >
      <span className="sr-only">در حال بارگذاری گفتگوها…</span>
      <DashboardHeaderSkeleton actions={2} compactOnMobile />

      <div className="spatial-surface min-w-0 rounded-card md:overflow-hidden">
        {/* Filter bar — same sticky wrapper + ui-fbar swap point as the page */}
        <CrmFiltersSkeleton delay={-60} />
        {/* Result count strip */}
        <div className="flex min-h-11 items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-3 py-1.5 md:min-h-0 md:gap-3">
          <Skeleton delay={-120} className="h-3.5 w-20 rounded-full" />
          <Skeleton delay={-160} className="h-7 w-24 rounded-full" />
        </div>
        {/* Mobile: card feed */}
        <div className="divide-y divide-[var(--border-subtle)] md:hidden md:[@media(hover:none)_and_(pointer:coarse)]:block">
          {Array.from({ length: 4 }).map((_, index) => (
            <InboxCardSkeleton key={index} delay={-240 - index * 130} />
          ))}
        </div>
        {/* Tablet and up: row list */}
        <div className="hidden divide-y divide-[var(--border-subtle)] md:block md:[@media(hover:none)_and_(pointer:coarse)]:hidden">
          {Array.from({ length: 8 }).map((_, index) => (
            <div key={index} className="flex min-w-0 items-center">
              {/* The row's select checkbox: invisible until hover, but it takes its place. */}
              <span aria-hidden className="ms-4 h-[18px] w-[18px] shrink-0 sm:ms-5" />
              <div className="grid min-w-0 flex-1 grid-cols-[auto_auto_minmax(0,1fr)] items-center gap-3 px-3 py-3 sm:px-5">
                <Skeleton delay={-index * 90} className="h-2 w-2 shrink-0 rounded-full" />
                <Skeleton delay={-index * 90} className="h-9 w-9 shrink-0 rounded-full" />
                <div className="min-w-0">
                  <div className="flex min-w-0 items-center gap-1.5">
                    <Skeleton delay={-index * 90} className="h-4 w-28 max-w-full rounded-md" />
                    <Skeleton delay={-index * 90 - 40} className="h-5 w-20 rounded-full" />
                    <Skeleton delay={-index * 90 - 80} className="h-5 w-16 rounded-md" />
                    <Skeleton delay={-index * 90 - 120} className="ms-auto h-3 w-12 shrink-0 rounded-full" />
                  </div>
                  <Skeleton delay={-index * 90 - 60} className="mt-0.5 h-[13px] w-2/3 max-w-full rounded-full" />
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
