import {
  ContactCardSkeleton,
  ContactsListSkeleton,
  CrmFiltersSkeleton,
  DashboardHeaderSkeleton,
} from '@/components/dashboard/dashboard-skeletons'
import { Skeleton } from '@/components/ui/skeleton'

/**
 * Route-level skeleton for /contacts — an exact mirror of the page:
 * PageHeader (4 compact actions), the right-aligned list/pipeline toggle,
 * the panel with filters, result count, and rows, then pagination and the
 * collapsed metrics explainer.
 */
export default function ContactsLoading() {
  return (
    <div
      role="status"
      aria-busy="true"
      className="mx-auto max-w-none space-y-6"
    >
      <span className="sr-only">در حال بارگذاری مشتری‌ها…</span>
      <DashboardHeaderSkeleton actions={4} compactOnMobile />

      {/* List / pipeline view toggle — right-aligned segmented control */}
      <div className="flex flex-wrap items-center justify-end gap-2">
        <div className="ui-seg grid-flow-col" role="group">
          <span className="ui-seg-tab gap-1.5 px-3" data-active="true">
            <Skeleton className="h-4 w-4 rounded" />
            <Skeleton delay={-90} className="h-3.5 w-12 rounded-full" />
          </span>
          <span className="ui-seg-tab gap-1.5 px-3">
            <Skeleton delay={-180} className="h-4 w-4 rounded" />
            <Skeleton delay={-270} className="h-3.5 w-16 rounded-full" />
          </span>
        </div>
      </div>

      <div className="spatial-surface min-w-0 rounded-card md:overflow-hidden">
        <CrmFiltersSkeleton delay={-60} selects={3} />
        <div className="flex min-h-11 flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-3 py-1.5 md:min-h-9 md:px-5">
          <span className="inline-flex items-center gap-1.5">
            <Skeleton className="h-3.5 w-3.5 rounded-full" />
            <Skeleton delay={-90} className="h-3 w-16 rounded-full" />
          </span>
          <Skeleton delay={-130} className="h-7 w-24 rounded-full" />
        </div>
        <div className="divide-y divide-[var(--border-subtle)] md:hidden">
          {Array.from({ length: 4 }).map((_, index) => (
            <ContactCardSkeleton key={index} delay={-160 - index * 110} />
          ))}
        </div>
        <ContactsListSkeleton className="hidden md:block" rows={6} delay={-160} />
      </div>

      {/* Pagination (list view) */}
      <div className="flex items-center justify-center gap-1.5 pt-2 sm:gap-2">
        <Skeleton className="h-9 w-9 rounded-control" />
        <Skeleton delay={-90} className="h-9 min-w-9 rounded-control" />
        <Skeleton delay={-180} className="h-9 min-w-9 rounded-control" />
        <Skeleton delay={-270} className="h-9 min-w-9 rounded-control" />
        <Skeleton delay={-360} className="h-9 w-9 rounded-control" />
      </div>

      {/* Collapsed metrics explainer («این مشتریان از کجا می‌آیند؟») */}
      <div className="rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] px-5">
        <div className="flex min-h-12 items-center justify-between gap-3">
          <Skeleton className="h-3.5 w-52 max-w-full rounded-full" />
          <Skeleton delay={-90} className="h-4 w-4 shrink-0 rounded" />
        </div>
      </div>
    </div>
  )
}
