import { DashboardPanelSkeleton, OverviewLowerSkeleton } from '@/components/dashboard/dashboard-skeletons'
import { Skeleton } from '@/components/ui/skeleton'

/**
 * Route-level skeleton for /overview, mirroring the page: the card-less
 * header (ink tile, greeting, today's sentence; export + test from 640px),
 * the hero beside the «today» card and «منتظر من», the KPI strip, then the
 * bank card beside the permissions and the trend beside the connections.
 */
export default function OverviewLoading() {
  return (
    <div role="status" aria-busy="true" className="mx-auto flex w-full max-w-[1240px] flex-col gap-3.5 lg:gap-4">
      <span className="sr-only">در حال بارگذاری داشبورد...</span>

      {/* OverviewHeader (.pageh) */}
      <div className="pageh mb-0" aria-hidden="true">
        <Skeleton className="h-10 w-10 shrink-0 rounded-[13px] sm:h-11 sm:w-11 sm:rounded-[14px]" />
        <div className="pageh-main">
          <div className="flex h-[29px] items-center sm:h-[35px]">
            <Skeleton className="h-6 w-40 rounded-lg sm:h-7" />
          </div>
          <div className="mt-0.5 flex h-[22px] items-center sm:h-[23px]">
            <Skeleton delay={-60} className="h-3 w-full max-w-[420px] rounded-full" />
          </div>
        </div>
        <div className="pageh-acts max-sm:hidden">
          <Skeleton delay={-90} className="h-[2.375rem] w-24 rounded-full" />
          <Skeleton delay={-150} className="h-[2.375rem] w-32 rounded-full" />
        </div>
      </div>

      <section className="grid gap-4 max-lg:contents lg:grid-cols-12 lg:items-stretch">
        <DashboardPanelSkeleton rows={6} className="max-lg:order-1 lg:col-span-8 lg:min-h-[480px]" />
        <div className="flex min-w-0 flex-col gap-3.5 max-lg:order-2 lg:col-span-4 lg:self-start lg:gap-4">
          {/* «گفتگوهای امروز» (.ov-today) */}
          <Skeleton delay={-100} className="h-[10.5rem] w-full rounded-card lg:h-[9.5rem]" />
          <DashboardPanelSkeleton delay={-130} rows={3} />
        </div>
      </section>

      <Skeleton delay={-200} className="h-[72px] w-full rounded-[18px] max-lg:order-3 lg:h-[60px]" />

      <OverviewLowerSkeleton delay={-240} className="max-lg:order-4" />
    </div>
  )
}
