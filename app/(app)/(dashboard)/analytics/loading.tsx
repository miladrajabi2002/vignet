import { DashboardHeaderSkeleton } from '@/components/dashboard/dashboard-skeletons'
import { Skeleton } from '@/components/ui/skeleton'

const CARD = 'rounded-card border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-[14px] shadow-[var(--elev-1)]'

/**
 * Route-level skeleton for /analytics — an exact mirror of the page:
 * PageHeader with the period switch, the 4-number KPI strip (2 × 2 on
 * phones), the conversations trend beside the message-to-payment funnel,
 * then busy hours, satisfaction and unanswered questions (three columns
 * from 1024px, stacked below).
 */
export default function AnalyticsLoading() {
  return (
    <div role="status" aria-busy="true" className="mx-auto flex max-w-none flex-col gap-2.5">
      <span className="sr-only">در حال بارگذاری تحلیل‌ها…</span>
      <DashboardHeaderSkeleton
        actionSlot={(
          <span className="ui-seg grid-flow-col" aria-hidden="true">
            {[0, 1, 2].map((index) => (
              <span key={index} className="ui-seg-tab min-h-8 px-3.5" data-active={index === 1 ? 'true' : undefined}>
                <Skeleton delay={-20 - index * 30} className="h-3 w-10 rounded-full" />
              </span>
            ))}
          </span>
        )}
      />

      {/* KpiStrip (components/dashboard/overview/kpi-strip.tsx) */}
      <Skeleton delay={-60} className="h-[128px] w-full rounded-[18px] sm:h-[72px] lg:h-[60px]" />

      <div className="grid gap-2.5 lg:grid-cols-[1.7fr_1fr]">
        <section className={CARD} aria-hidden="true">
          <div className="flex items-center gap-2">
            <Skeleton delay={-80} className="h-4 w-20 rounded-md" />
            <Skeleton delay={-90} className="ms-auto h-3 w-32 rounded-full" />
          </div>
          <div className="mb-1 mt-1.5 flex h-[42px] items-center gap-2.5">
            <Skeleton delay={-100} className="h-7 w-16 rounded-lg" />
            <Skeleton delay={-110} className="h-3 w-36 max-w-full rounded-full" />
          </div>
          <Skeleton delay={-120} className="aspect-[640/200] w-full rounded-xl" />
        </section>
        <section className={CARD} aria-hidden="true">
          <Skeleton delay={-140} className="h-4 w-32 rounded-md" />
          <div className="mt-4 space-y-3">
            {[100, 60, 30, 18].map((width, index) => (
              <div key={index}>
                <div className="flex items-center justify-between">
                  <Skeleton delay={-150 - index * 40} className="h-3 w-20 rounded-full" />
                  <Skeleton delay={-160 - index * 40} className="h-3 w-12 rounded-full" />
                </div>
                <div className="mt-1.5 h-2.5 overflow-hidden rounded-full bg-[var(--bg-muted)]">
                  <Skeleton delay={-170 - index * 40} className="h-full rounded-full" style={{ width: `${width}%` }} />
                </div>
              </div>
            ))}
          </div>
          <Skeleton delay={-320} className="mt-4 h-3 w-full rounded-full" />
          <Skeleton delay={-330} className="mt-2 h-3 w-2/3 rounded-full" />
        </section>
      </div>

      <div className="grid gap-2.5 lg:grid-cols-[1.45fr_1fr_1fr]">
        {/* Busy hours: a 24 × 7 grid of dots */}
        <section className={CARD} aria-hidden="true">
          <Skeleton delay={-200} className="h-4 w-24 rounded-md" />
          <Skeleton delay={-220} className="mt-3.5 aspect-[24/7] w-full rounded-xl" />
          <div className="mt-2 flex justify-between">
            <Skeleton delay={-240} className="h-3 w-32 rounded-full" />
            <Skeleton delay={-250} className="h-3 w-20 rounded-full" />
          </div>
        </section>
        {/* Satisfaction: five bars */}
        <section className={CARD} aria-hidden="true">
          <div className="flex items-center gap-2">
            <Skeleton delay={-260} className="h-4 w-24 rounded-md" />
            <Skeleton delay={-270} className="ms-auto h-3 w-14 rounded-full" />
          </div>
          <div className="mt-3.5 flex h-[130px] items-end gap-2.5">
            {[70, 45, 30, 20, 12].map((height, index) => (
              <Skeleton key={index} delay={-280 - index * 30} className="flex-1 rounded-lg" style={{ height: `${height}%` }} />
            ))}
          </div>
          <Skeleton delay={-420} className="mt-2 h-3 w-4/5 rounded-full" />
        </section>
        {/* Unanswered questions */}
        <section className={CARD} aria-hidden="true">
          <div className="flex items-center gap-2">
            <Skeleton delay={-300} className="h-4 w-28 rounded-md" />
            <Skeleton delay={-310} className="h-5 w-7 rounded-full" />
          </div>
          <div className="mt-1.5 divide-y divide-[var(--border-subtle)]">
            {[0, 1, 2, 3].map((index) => (
              <div key={index} className="flex items-center gap-3 py-2.5">
                <Skeleton delay={-320 - index * 40} className="h-3.5 min-w-0 flex-1 rounded-md" />
                <Skeleton delay={-330 - index * 40} className="h-3 w-10 shrink-0 rounded-full" />
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  )
}
