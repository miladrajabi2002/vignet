import {
  ContactsListSkeleton,
  DashboardHeaderSkeleton,
} from '@/components/dashboard/dashboard-skeletons'
import { Skeleton } from '@/components/ui/skeleton'

/**
 * Route-level skeleton for /contacts — an exact mirror of the default page
 * (customers, page 1, no filter), components/crm/contacts-view.tsx:
 * PageHeader (add + export; bulk delete from 768px), the summary cards
 * (only the gold «active this month» card under 1024px), the customers /
 * audience tabs, the list card (phones: search + filters on the page colour,
 * the stage row, rows as their own card; md+: the filter row with the
 * list/funnel toggle, the column table), the range + round
 * pager, then the collapsed metrics explainer.
 */
export default function ContactsLoading() {
  return (
    <div
      role="status"
      aria-busy="true"
      className="mx-auto max-w-none space-y-6"
    >
      <span className="sr-only">در حال بارگذاری مشتری‌ها…</span>
      <div className="space-y-3">
        <DashboardHeaderSkeleton actions={3} compactOnMobile phoneActions={2} />

        {/* ContactsSummary (.ct-sum, app/panel.css) */}
        <div className="ct-sum" aria-hidden="true">
          <Skeleton className="ct-sum-hero rounded-card" />
          <div className="ct-sum-card">
            <Skeleton delay={-60} className="h-3.5 w-20 rounded-full" />
            <div className="mt-1 flex h-[100px] items-center gap-1.5">
              {[64, 54, 46, 38].map((size, index) => (
                <Skeleton key={index} delay={-80 - index * 30} className="shrink-0 rounded-full" style={{ width: size, height: size }} />
              ))}
            </div>
            <Skeleton delay={-200} className="h-3 w-40 max-w-full rounded-full" />
          </div>
          <div className="grid gap-2.5" style={{ gridTemplateRows: '1fr 1fr' }}>
            {[0, 1].map((index) => (
              <div key={index} className="ct-sum-card ct-sum-mini">
                <Skeleton delay={-120 - index * 60} className="h-3.5 w-20 rounded-full" />
                <Skeleton delay={-150 - index * 60} className="mt-2 h-6 w-12 rounded-md" />
              </div>
            ))}
          </div>
        </div>

        {/* Customers / audience (SectionTabs) */}
        <div data-static="" className="section-tabs flex min-w-0 items-stretch" aria-hidden="true">
          <div className="section-tabs-row flex-1">
            {[16, 14].map((width, index) => (
              <span key={index} className="section-tab">
                <Skeleton delay={-90 - index * 60} className="h-3.5 rounded-full" style={{ width: `${width * 4}px` }} />
                <Skeleton delay={-110 - index * 60} className="h-3 w-6 rounded-full" />
              </span>
            ))}
          </div>
        </div>

        {/* Phones (ct-list / cv-mlist, app/panel.css): the conversations inbox's
            look — search and stage tabs on the page colour, rows in their own card. */}
        <div className="ct-list spatial-surface min-w-0 rounded-card">
          <div className="ct-filters sticky-under-header z-20 md:rounded-t-card md:border-b md:border-[var(--border-subtle)] md:bg-white md:p-3">
            <div className="ui-fbar">
              <div className="ui-fbar-compact flex items-center gap-2">
                <Skeleton delay={-60} className="h-[2.875rem] min-w-0 flex-1 rounded-control md:h-11" />
                <Skeleton delay={-150} className="h-[2.875rem] w-[2.875rem] shrink-0 rounded-control md:h-11 md:w-11 md:rounded-btn" />
                <Skeleton delay={-200} className="hidden h-11 w-11 shrink-0 rounded-btn md:block" />
              </div>
              <div className="md:hidden">
                <div className="ui-seg grid-cols-4" aria-hidden="true">
                  {[12, 14, 8, 12].map((width, index) => (
                    <span key={index} className="ui-seg-tab" data-active={index === 0 ? 'true' : undefined}>
                      <Skeleton delay={-90 - index * 60} className="h-3 rounded-full" style={{ width: `${width * 4}px` }} />
                    </span>
                  ))}
                </div>
              </div>
              <div className="ui-fbar-full flex-wrap items-center gap-2">
                <Skeleton delay={-60} className="h-11 min-w-[12rem] flex-1 rounded-control" />
                <Skeleton delay={0} className="h-11 min-w-40 rounded-control" />
                <Skeleton delay={-60} className="h-11 min-w-40 rounded-control" />
                <Skeleton delay={-120} className="h-11 w-11 shrink-0 rounded-btn" />
              </div>
            </div>
          </div>
          <div className="cv-mlist divide-y divide-[var(--border-subtle)] overflow-hidden md:hidden">
            {Array.from({ length: 6 }).map((_, index) => {
              const delay = -160 + index * 60
              return (
                <div key={index} className="flex min-w-0 items-center gap-3 px-4 py-[0.6875rem]">
                  <span className="cv-row-av relative shrink-0">
                    <Skeleton delay={delay} className="h-10 w-10 rounded-full" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex min-w-0 items-center justify-between gap-3">
                      <Skeleton delay={delay} className="h-[15px] w-28 max-w-full rounded-md" />
                      <Skeleton delay={delay - 90} className="h-3 w-12 shrink-0 rounded-full" />
                    </span>
                    <span className="mt-2 flex min-w-0 items-center justify-between gap-3">
                      <Skeleton delay={delay - 130} className="h-3 w-40 max-w-full rounded-full" />
                      <Skeleton delay={delay - 170} className="h-5 w-12 shrink-0 rounded-full" />
                    </span>
                  </span>
                </div>
              )
            })}
          </div>
          <ContactsListSkeleton className="hidden overflow-hidden rounded-b-card md:block" rows={6} delay={-160} />
        </div>

        {/* Pagination with the range line («نمایش ۱–۲۰ از …») */}
        <div className="grid grid-cols-1 items-center gap-2 pt-3 md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
          <span className="flex justify-center md:justify-start">
            <Skeleton className="h-3.5 w-40 rounded-full" />
          </span>
          <span className="flex items-center justify-center gap-1.5">
            {[0, 1, 2, 3, 4].map((index) => (
              <Skeleton key={index} delay={-90 * index} className="h-10 w-10 rounded-full" />
            ))}
          </span>
          <span aria-hidden="true" className="hidden md:block" />
        </div>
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
