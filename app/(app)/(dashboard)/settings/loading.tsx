import { DashboardHeaderSkeleton } from '@/components/dashboard/dashboard-skeletons'
import { BusinessProfileSkeleton } from '@/components/dashboard/pages-skeletons'
import { Skeleton } from '@/components/ui/skeleton'

/**
 * Route-level skeleton for /settings — mirrors SettingsMobileTabs: under
 * 1024px the list of sections (business, capabilities, notifications,
 * account) and the plan / sign-out list; from 1024px the side list of
 * sections (`.improve-nav`) beside the business panel.
 */
export default function SettingsLoading() {
  return (
    <div role="status" aria-busy="true" className="mx-auto max-w-none space-y-6">
      <span className="sr-only">در حال بارگذاری تنظیمات…</span>
      <DashboardHeaderSkeleton actions={0} />

      <div className="space-y-4 lg:grid lg:grid-cols-[13rem_minmax(0,1fr)] lg:items-start lg:gap-4 lg:space-y-0">
        {/* Phones and tablets: the sections as a list */}
        <div className="space-y-4 lg:hidden" aria-hidden="true">
          <div className="spatial-surface divide-y divide-[var(--border-subtle)] overflow-hidden rounded-card">
            {[0, 1, 2, 3].map((index) => (
              <div key={index} className="flex min-h-[4.25rem] items-center gap-3 px-4 py-2.5">
                <Skeleton delay={-80 - index * 60} className="h-9 w-9 shrink-0 rounded-xl" />
                <span className="min-w-0 flex-1 space-y-2">
                  <Skeleton delay={-80 - index * 60} className="h-3.5 w-20 rounded-md" />
                  <Skeleton delay={-100 - index * 60} className="h-3 w-44 max-w-full rounded-full" />
                </span>
                <Skeleton delay={-120 - index * 60} className="h-4 w-4 shrink-0 rounded" />
              </div>
            ))}
          </div>
          <div className="spatial-surface divide-y divide-[var(--border-subtle)] overflow-hidden rounded-card">
            {[0, 1].map((index) => (
              <div key={index} className="flex min-h-14 items-center gap-3 px-4">
                <Skeleton delay={-320 - index * 60} className="h-9 w-9 shrink-0 rounded-xl" />
                <Skeleton delay={-340 - index * 60} className="h-3.5 w-28 rounded-md" />
              </div>
            ))}
          </div>
        </div>

        {/* From 1024px: the side list of sections */}
        <div className="max-lg:hidden" aria-hidden="true">
          <div className="ui-seg ui-seg-solid improve-nav grid-cols-4">
            {[0, 1, 2, 3].map((index) => (
              <span key={index} className="ui-seg-tab min-h-12 gap-1 px-1 lg:flex-row" aria-selected={index === 0}>
                <Skeleton delay={-80 - index * 60} className="h-4 w-4 shrink-0 rounded-md" />
                <Skeleton delay={-100 - index * 60} className="h-3.5 w-16 rounded-full" />
              </span>
            ))}
          </div>
        </div>

        <div className="min-w-0 max-lg:hidden">
          <BusinessProfileSkeleton delay={-120} />
        </div>
      </div>
    </div>
  )
}
