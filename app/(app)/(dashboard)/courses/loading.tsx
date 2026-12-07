import { DashboardHeaderSkeleton, KpiLineSkeleton } from '@/components/dashboard/dashboard-skeletons'
import { Skeleton } from '@/components/ui/skeleton'

/**
 * Route-level skeleton for /courses — an exact mirror of the page:
 * PageHeader (1 action), the 4-number KPI line, the status chips, the 2-column course cards, and the agent enrollment strip.
 */
export default function CoursesLoading() {
  return (
    <div
      role="status"
      aria-busy="true"
      className="mx-auto max-w-none space-y-5"
    >
      <span className="sr-only">در حال بارگذاری دوره‌ها...</span>
      {/* «دوره جدید» beside the title from 768px; a floating button on phones. */}
      <DashboardHeaderSkeleton actions={1} phoneActions={0} />

      {/* The 4-number KPI line, then the status chips */}
      <KpiLineSkeleton count={4} />
      <div className="flex gap-1.5 overflow-hidden py-0.5">
        {[10, 14, 12].map((width, index) => (
          <Skeleton key={index} delay={-160 - index * 60} className="h-9 shrink-0 rounded-full" style={{ width: `${width * 4 + 28}px` }} />
        ))}
      </div>

      {/* Course cards */}
      <div className="grid gap-4 md:grid-cols-2">
        {Array.from({ length: 4 }).map((_, index) => (
          <article key={index} className="spatial-surface flex flex-col gap-3 rounded-card p-4 sm:p-5">
            <div className="flex items-start gap-3">
              <Skeleton delay={index * 60} className="h-10 w-10 shrink-0 rounded-2xl" />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <Skeleton delay={index * 60} className="h-[15px] w-32 max-w-full rounded-md" />
                  <Skeleton delay={index * 60 - 60} className="h-5 w-16 shrink-0 rounded-full" />
                </div>
                <div className="mt-1.5 flex items-center gap-3">
                  <Skeleton delay={index * 60 - 120} className="h-3 w-14 rounded-full" />
                  <Skeleton delay={index * 60 - 160} className="h-3 w-16 rounded-full" />
                  <Skeleton delay={index * 60 - 200} className="h-3 w-12 rounded-full" />
                </div>
              </div>
            </div>
            <div>
              <div className="flex items-center justify-between">
                <Skeleton delay={index * 60 - 240} className="h-3 w-20 rounded-full" />
                <Skeleton delay={index * 60 - 280} className="h-3 w-14 rounded-full" />
              </div>
              <Skeleton delay={index * 60 - 320} className="mt-1.5 h-2 w-full rounded-full" />
            </div>
            <Skeleton delay={index * 60 - 360} className="h-9 w-full rounded-xl" />
            <div className="mt-auto flex gap-2">
              <Skeleton delay={index * 60 - 400} className="h-11 flex-1 rounded-xl" />
              <Skeleton delay={index * 60 - 440} className="h-11 w-24 rounded-xl" />
            </div>
          </article>
        ))}
      </div>

      {/* Agent enrollment strip */}
      <section className="spatial-surface rounded-card p-4 sm:p-5">
        <div className="flex items-center gap-2.5">
          <Skeleton className="h-9 w-9 shrink-0 rounded-xl" />
          <Skeleton delay={-90} className="h-5 w-36 rounded-md" />
        </div>
        <ol className="mt-3 grid gap-2 sm:grid-cols-4">
          {Array.from({ length: 4 }).map((_, index) => (
            <li key={index} className="flex items-start gap-2 rounded-xl bg-[var(--bg-subtle)] px-3 py-2">
              <Skeleton delay={index * 60} className="mt-0.5 h-5 w-5 shrink-0 rounded-full" />
              <Skeleton delay={index * 60 - 60} className="h-3.5 w-full max-w-[9rem] rounded-full" />
            </li>
          ))}
        </ol>
      </section>
    </div>
  )
}
