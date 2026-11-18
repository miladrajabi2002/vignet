import { DashboardPanelSkeleton } from '@/components/dashboard/dashboard-skeletons'
import { Skeleton } from '@/components/ui/skeleton'

/**
 * Route-level skeleton for /overview, mirroring the page: the title and sentence,
 * the hero beside «منتظر من», the KPI strip, then cards / credit
 * and the trend beside the connections.
 */
export default function OverviewLoading() {
  return (
    <div role="status" aria-busy="true" className="mx-auto flex w-full max-w-[1240px] flex-col gap-3.5 lg:gap-4">
      <span className="sr-only">در حال بارگذاری داشبورد...</span>

      <div className="space-y-2.5 px-0.5 pb-1.5 pt-1">
        <Skeleton className="h-7 w-40 rounded-md" />
        <Skeleton className="h-4 w-full max-w-[520px] rounded-md" />
      </div>

      <section className="grid gap-4 lg:grid-cols-12">
        <DashboardPanelSkeleton rows={6} className="lg:col-span-8 lg:min-h-[480px]" />
        <DashboardPanelSkeleton delay={-130} rows={4} className="lg:col-span-4" />
      </section>

      <Skeleton delay={-200} className="h-[72px] w-full rounded-[18px] lg:h-[60px]" />

      <section className="grid gap-4 lg:grid-cols-12">
        <DashboardPanelSkeleton rows={3} className="lg:col-span-5" />
        <DashboardPanelSkeleton delay={-110} rows={2} className="lg:col-span-4" />
        <DashboardPanelSkeleton delay={-220} chartHeight={150} className="lg:col-span-3" />
        <DashboardPanelSkeleton delay={-130} chartHeight={190} className="lg:col-span-7" />
        <DashboardPanelSkeleton delay={-240} rows={4} className="lg:col-span-5" />
      </section>
    </div>
  )
}
