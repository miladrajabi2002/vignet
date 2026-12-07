import {
  DashboardHeaderSkeleton,
  KpiLineSkeleton,
  SectionTabStripSkeleton,
  DayPickerSkeleton,
  SlotRowSkeleton,
} from '@/components/dashboard/dashboard-skeletons'
import { Skeleton } from '@/components/ui/skeleton'

/**
 * Route-level skeleton for /appointments — mirrors the workspace: header,
 * the section tabs, the KPI line, the schedule card (toolbar, week strip, day list) and the
 * agent panel beside it on wide screens.
 */
export default function AppointmentsLoading() {
  return (
    <div
      role="status"
      aria-busy="true"
      className="mx-auto max-w-none space-y-5"
    >
      <span className="sr-only">در حال بارگذاری نوبت‌ها...</span>
      {/* Clean-up, the agent settings (until xl) and «ثبت نوبت» (from 768px; a floating button on phones). */}
      <DashboardHeaderSkeleton actions={3} compactOnMobile phoneActions={2} />

      {/* Schedule / services tabs, then the 4-number KPI line */}
      <SectionTabStripSkeleton delay={-60} tabs={2} />
      <KpiLineSkeleton delay={-120} count={4} />

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="spatial-surface min-w-0 rounded-card p-4 sm:p-5">
          {/* Week arrows, month, «today» and the service filter (its own row on phones). */}
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-1">
              <Skeleton className="h-10 w-10 rounded-full" />
              <Skeleton delay={-40} className="h-10 w-10 rounded-full" />
            </div>
            <div className="min-w-0 flex-1">
              <Skeleton delay={-90} className="h-4 w-32 max-w-full rounded-md" />
            </div>
            <Skeleton delay={-140} className="h-11 w-16 rounded-btn" />
            <Skeleton delay={-180} className="h-11 w-full rounded-control sm:w-48" />
          </div>
          <DayPickerSkeleton />
          <Skeleton delay={-200} className="mt-5 h-6 w-52 rounded-md" />
          <div className="mt-4 space-y-2">
            {Array.from({ length: 3 }).map((_, index) => (
              <SlotRowSkeleton key={index} delay={index * 60} />
            ))}
          </div>
        </div>
        <div className="space-y-4">
          <div className="spatial-surface space-y-3 rounded-card p-4">
            <Skeleton className="h-9 w-40 rounded-xl" />
            {Array.from({ length: 4 }).map((_, index) => (
              <Skeleton key={index} delay={index * 60} className="h-4 w-full rounded-md" />
            ))}
          </div>
          <div className="spatial-surface space-y-2 rounded-card p-4">
            <Skeleton className="h-4 w-32 rounded-md" />
            <Skeleton delay={-90} className="h-3 w-full rounded-md" />
            <Skeleton delay={-180} className="h-3 w-4/5 rounded-md" />
          </div>
        </div>
      </div>
    </div>
  )
}
