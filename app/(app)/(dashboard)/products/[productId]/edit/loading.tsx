import { DashboardHeaderSkeleton } from '@/components/dashboard/dashboard-skeletons'
import { ProductFormSkeleton } from '@/components/dashboard/pages-skeletons'

/**
 * Route-level skeleton for /products/[productId]/edit. Without it the edit
 * page borrowed the product page's skeleton (a different layout).
 */
export default function EditProductLoading() {
  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <DashboardHeaderSkeleton actions={0} />
      <ProductFormSkeleton delay={-80} edit />
    </div>
  )
}
