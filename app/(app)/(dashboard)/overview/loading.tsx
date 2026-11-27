import { DashboardPanelSkeleton, OverviewLowerSkeleton } from '@/components/dashboard/dashboard-skeletons'
import { Skeleton } from '@/components/ui/skeleton'

/**
 * Route-level skeleton for /overview, mirroring the page: the title and sentence,
 * the hero beside «منتظر من», the KPI strip, then the bank card, the trend
 * beside the connections and the activity beside the permissions.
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

      <OverviewLowerSkeleton delay={-240} />
    </div>
  )
}
