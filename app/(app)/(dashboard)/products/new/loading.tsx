import { DashboardHeaderSkeleton } from '@/components/dashboard/dashboard-skeletons'
import { ProductFormSkeleton } from '@/components/dashboard/pages-skeletons'

/**
 * Route-level skeleton for /products/new — mirrors the page: the page header
 * (back button, icon, title) and the product form.
 */
export default function NewProductLoading() {
  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <DashboardHeaderSkeleton actions={0} />
      <ProductFormSkeleton delay={-80} />
    </div>
  )
}
