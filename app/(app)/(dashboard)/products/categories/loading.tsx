import { DashboardHeaderSkeleton } from '@/components/dashboard/dashboard-skeletons'
import { CategoryRowSkeleton } from '@/components/dashboard/pages-skeletons'
import { Skeleton } from '@/components/ui/skeleton'

/**
 * Route-level skeleton for /products/categories — mirrors the page:
 * PageHeader with its back control, the sticky count + «new category» bar
 * (the button from 768px; phones use the floating one), then the category
 * tree (roots and nested rows, indented 10px per level).
 */
export default function ProductCategoriesLoading() {
  return (
    <div role="status" aria-busy="true" className="mx-auto max-w-4xl space-y-5">
      <span className="sr-only">در حال بارگذاری دسته‌بندی‌ها…</span>
      <DashboardHeaderSkeleton back actions={0} />

      <div className="space-y-4">
        <div className="sticky-under-header z-20 -mx-1 flex items-center justify-between gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[color:color-mix(in_srgb,var(--bg-base)_95%,transparent)] p-3 md:mx-0 md:border-0 md:bg-transparent">
          <span className="flex h-5 items-center">
            <Skeleton delay={-60} className="h-3.5 w-24 rounded-full" />
          </span>
          <Skeleton delay={-90} className="hidden h-11 w-36 rounded-full md:block" />
        </div>
        <div className="space-y-2">
          <CategoryRowSkeleton delay={-120} />
          <CategoryRowSkeleton delay={-200} depth={1} />
          <CategoryRowSkeleton delay={-280} depth={1} />
          <CategoryRowSkeleton delay={-360} />
        </div>
      </div>
    </div>
  )
}
