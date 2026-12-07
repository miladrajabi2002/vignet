import { cookies } from 'next/headers'
import {
  CommerceTabsSkeleton,
  DashboardPanelSkeleton,
  ProductCardSkeleton,
} from '@/components/dashboard/dashboard-skeletons'
import { Skeleton } from '@/components/ui/skeleton'
import { PRODUCTS_VIEW_COOKIE } from '@/lib/products/view-preference'

/**
 * Route-level skeleton for /products — an exact mirror of the page: the
 * sales head (New from 768px, categories, bulk delete) and its tabs, the
 * toolbar card (desktop stock tabs on its top edge; search + filters + store
 * on phones, search + two selects + store chip + view toggle from 768px),
 * the list in the view this browser last picked (table by default, cards
 * on request; phones always get the compact 56px rows for cards), the
 * pager, and the trend + top-products panels under the list.
 */
export default async function ProductsLoading() {
  const view = (await cookies()).get(PRODUCTS_VIEW_COOKIE)?.value === 'cards' ? 'cards' : 'table'
  return (
    <div
      role="status"
      aria-busy="true"
      className="mx-auto max-w-none space-y-4 sm:space-y-5"
    >
      <span className="sr-only">در حال بارگذاری محصولات...</span>

      {/* Sales head + products / orders / requests tabs */}
      <CommerceTabsSkeleton delay={-80} actions={['desktop', 'label', 'label']} />

      {/* Toolbar (ProductsToolbar) */}
      <div className="sticky-under-header z-20">
        <div className="spatial-surface rounded-card p-2.5 shadow-[var(--elev-1)] md:p-4 md:shadow-[var(--shadow-card)]">
          {/* Stock filter tabs on the card's top edge (desktop only) */}
          <div className="-mx-4 -mt-4 mb-4 hidden items-center gap-4 border-b border-[var(--border-subtle)] pe-4 ps-1 md:flex">
            {Array.from({ length: 4 }).map((_, index) => (
              <span key={index} className="inline-flex min-h-12 shrink-0 items-center gap-2 px-3">
                <Skeleton delay={-200 + index * 60} className="h-3.5 w-14 rounded-full" />
                <Skeleton delay={-230 + index * 60} className="h-3 w-6 rounded-full" />
              </span>
            ))}
          </div>
          <div className="flex items-center gap-2 md:hidden">
            <Skeleton className="h-11 min-w-0 flex-1 rounded-control" />
            <Skeleton delay={-90} className="h-11 w-11 shrink-0 rounded-btn" />
            <Skeleton delay={-150} className="h-11 w-11 shrink-0 rounded-btn" />
          </div>
          <div className="hidden flex-wrap items-center gap-2 md:flex">
            <Skeleton className="h-11 min-w-[12rem] flex-1 rounded-control" />
            <Skeleton delay={-90} className="h-11 min-w-40 rounded-control" />
            <Skeleton delay={-180} className="h-11 min-w-40 rounded-control" />
            <span className="ms-auto flex items-center gap-2">
              <Skeleton delay={-270} className="h-11 w-36 rounded-control" />
              <span className="flex shrink-0 rounded-control border border-[var(--border-default)] bg-white p-0.5">
                <Skeleton delay={-320} className="h-10 w-10 rounded-[calc(var(--radius-control)-2px)]" />
                <span className="h-10 w-10" />
              </span>
            </span>
          </div>
        </div>
      </div>

      {view === 'table' ? <ProductTableSkeleton /> : <ProductCardsSkeleton />}

      {/* Pagination */}
      <nav className="flex items-center justify-center gap-1.5 pt-2 sm:gap-2">
        <Skeleton className="h-9 w-9 rounded-control" />
        <Skeleton delay={-90} className="h-9 min-w-9 rounded-control" />
        <Skeleton delay={-180} className="h-9 min-w-9 rounded-control" />
        <Skeleton delay={-270} className="h-9 min-w-9 rounded-control" />
        <Skeleton delay={-360} className="h-9 w-9 rounded-control" />
      </nav>

      {/* Trend chart + top products — under the list, like the page */}
      <div className="grid gap-4 lg:grid-cols-2">
        <DashboardPanelSkeleton>
          <Skeleton className="h-[12.5rem] w-full rounded-xl sm:h-60" />
        </DashboardPanelSkeleton>
        <DashboardPanelSkeleton delay={-130} action={false}>
          <div className="space-y-3.5">
            {Array.from({ length: 4 }).map((_, index) => (
              <div key={index} className="flex items-center justify-between gap-3">
                <Skeleton delay={-130 + index * 60} className="h-3.5 w-32 max-w-full rounded-full" />
                <Skeleton delay={-130 + index * 60} className="h-4 w-10 shrink-0 rounded-md" />
              </div>
            ))}
          </div>
        </DashboardPanelSkeleton>
      </div>
    </div>
  )
}

/** ProductTable (`.ui-ptable`, app/ui-system.css): the column grid narrows with the card, and under 34rem each product is two lines with a ⋮ menu. */
function ProductTableSkeleton() {
  return (
    <div className="ui-ptable rounded-card border border-[var(--border-subtle)] bg-white shadow-[var(--elev-1)]">
      <div className="ui-ptable-row ui-ptable-head border-b border-[var(--border-subtle)] px-3 py-2.5 sm:px-4">
        <span className="flex items-center gap-3">
          <span className="hidden h-[18px] w-[18px] md:block" />
          <span className="w-11" />
        </span>
        {['w-12', 'w-20', 'w-12'].map((width, index) => (
          <Skeleton key={index} delay={-180 - index * 30} className={`h-3 rounded-full ${width}`} />
        ))}
        <span className="ui-ptable-ask"><Skeleton delay={-280} className="h-3 w-20 rounded-full" /></span>
        <Skeleton delay={-310} className="mx-auto h-3 w-10 rounded-full" />
        <span />
      </div>
      <ul className="divide-y divide-[var(--border-subtle)]">
        {Array.from({ length: 8 }).map((_, index) => {
          const delay = -200 + index * 60
          return (
            <li key={index} className="ui-ptable-row px-3 py-2 sm:px-4">
              <span className="flex items-center gap-3">
                {/* The row's select box: in flow from 768px (it only shows on hover). */}
                <span className="hidden h-[18px] w-[18px] shrink-0 md:block" />
                <Skeleton delay={delay} className="h-11 w-11 shrink-0 rounded-xl" />
              </span>
              <div className="ui-ptable-name min-w-0 space-y-1.5 py-0.5">
                <Skeleton delay={delay} className="h-3.5 w-32 max-w-full rounded-md" />
                <Skeleton delay={delay - 40} className="h-3 w-20 max-w-full rounded-full" />
              </div>
              <div className="ui-ptable-price min-w-0">
                <Skeleton delay={delay - 60} className="h-4 w-20 max-w-full rounded-md" />
              </div>
              <div className="ui-ptable-stock min-w-0">
                <Skeleton delay={delay - 80} className="h-4 w-14 max-w-full rounded-md" />
              </div>
              <div className="ui-ptable-ask flex min-w-0 items-center gap-2">
                <Skeleton delay={delay - 100} className="h-1.5 flex-1 rounded-full" />
                <Skeleton delay={delay - 100} className="h-3 w-5 shrink-0 rounded-full" />
              </div>
              <div className="ui-ptable-switch flex justify-center">
                <Skeleton delay={delay - 120} className="h-6 w-11 rounded-full" />
              </div>
              <div className="ui-ptable-menu">
                <div className="ui-ptable-actions">
                  <Skeleton delay={delay - 140} className="m-2.5 h-5 w-5 rounded-md" />
                  <Skeleton delay={delay - 160} className="m-2.5 h-5 w-5 rounded-md" />
                </div>
                <div className="ui-ptable-more">
                  <Skeleton delay={delay - 140} className="mx-auto h-5 w-1.5 rounded-full" />
                </div>
              </div>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

/** ProductGrid: one card of 56px rows on phones, the card grid from 640px. */
function ProductCardsSkeleton() {
  return (
    <>
      <div className="spatial-surface divide-y divide-[var(--border-subtle)] overflow-hidden rounded-card sm:hidden">
        {Array.from({ length: 8 }).map((_, index) => {
          const delay = -200 + index * 60
          return (
            <div key={index} className="flex min-h-14 items-center gap-3 px-3.5 py-2">
              <Skeleton delay={delay} className="size-10 shrink-0 rounded-xl" />
              <span className="min-w-0 flex-1 space-y-1.5">
                <Skeleton delay={delay} className="h-3.5 w-36 max-w-full rounded-md" />
                <Skeleton delay={delay - 40} className="h-3 w-24 max-w-full rounded-full" />
              </span>
              <Skeleton delay={delay - 80} className="h-3.5 w-16 shrink-0 rounded-md" />
            </div>
          )
        })}
      </div>
      <div className="grid grid-cols-1 gap-3 max-sm:hidden sm:grid-cols-2 sm:gap-4 lg:grid-cols-3">
        {Array.from({ length: 6 }).map((_, index) => (
          <ProductCardSkeleton key={index} delay={index * 60} />
        ))}
      </div>
    </>
  )
}
