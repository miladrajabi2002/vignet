import { DashboardHeaderSkeleton, KpiLineSkeleton } from '@/components/dashboard/dashboard-skeletons'
import { Skeleton } from '@/components/ui/skeleton'

/**
 * Route-level skeleton for /services — an exact mirror of the page:
 * PageHeader (1 action), the KPI line, the search over the status chips,
 * then the service card grid with its dashed "add service" tile.
 */
export default function ServicesLoading() {
  return (
    <div
      role="status"
      aria-busy="true"
      className="mx-auto max-w-none space-y-5"
    >
      <span className="sr-only">در حال بارگذاری خدمات...</span>
      {/* «خدمت جدید» beside the title from 768px; a floating button on phones. */}
      <DashboardHeaderSkeleton actions={1} phoneActions={0} />

      {/* The KPI line, then the search over the status chips */}
      <KpiLineSkeleton count={3} />
      <div className="space-y-2">
        <Skeleton delay={-180} className="h-11 w-full rounded-control" />
        <div className="flex gap-1.5 overflow-hidden py-0.5">
          {[10, 10, 14].map((width, index) => (
            <Skeleton key={index} delay={-240 - index * 60} className="h-9 shrink-0 rounded-full" style={{ width: `${width * 4 + 28}px` }} />
          ))}
        </div>
      </div>

      {/* Service cards + dashed add tile */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {Array.from({ length: 3 }).map((_, index) => (
          <article key={index} className="spatial-surface flex flex-col rounded-card p-4">
            <div className="flex items-start gap-3">
              <div className="min-w-0 flex-1">
                <Skeleton delay={index * 60} className="h-4 w-1/2 max-w-full rounded-md" />
                <Skeleton delay={index * 60 - 60} className="mt-1.5 h-3 w-3/4 max-w-full rounded-full" />
                <Skeleton delay={index * 60 - 120} className="mt-1 h-3 w-2/3 max-w-full rounded-full" />
              </div>
              <Skeleton delay={index * 60 - 180} className="h-5 w-9 shrink-0 rounded-full" />
            </div>
            <Skeleton delay={index * 60 - 240} className="mt-2 h-3 w-2/3 max-w-full rounded-full" />
            <div className="mt-2.5 flex items-center gap-1.5">
              {Array.from({ length: 7 }).map((_, dot) => (
                <Skeleton key={dot} delay={index * 60 - 280 - dot * 30} className="h-2 w-2 rounded-full" />
              ))}
            </div>
            <div className="mt-auto flex items-center gap-1.5 pt-3">
              <Skeleton delay={index * 60 - 340} className="h-3 w-12 rounded-full" />
              <Skeleton delay={index * 60 - 380} className="ms-auto h-11 w-24 rounded-btn" />
              <Skeleton delay={index * 60 - 420} className="h-10 w-10 shrink-0 rounded-btn" />
              <Skeleton delay={index * 60 - 460} className="h-11 w-20 shrink-0 rounded-btn" />
            </div>
          </article>
        ))}
        <div className="grid min-h-[9rem] place-items-center rounded-card border-2 border-dashed border-[var(--border-default)] p-6 text-center">
          <span className="flex flex-col items-center gap-2">
            <Skeleton className="h-12 w-12 rounded-2xl" />
            <Skeleton delay={-90} className="h-4 w-24 rounded-md" />
          </span>
        </div>
      </div>
    </div>
  )
}
