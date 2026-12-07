import { CommerceTabsSkeleton } from '@/components/dashboard/dashboard-skeletons'
import {
  MobileOrderCardSkeleton,
  OrdersSearchSkeleton,
  OrdersTableSkeleton,
} from '@/components/dashboard/pages-skeletons'

/**
 * Route-level skeleton for /products/orders — an exact mirror of the page:
 * the sales head (bulk-delete + total-count actions) and its tabs, the
 * search card with the status chips, the desktop order rows and the phone
 * order cards.
 */
export default function ProductOrdersLoading() {
  return (
    <div className="mx-auto max-w-none space-y-4 sm:space-y-5">

      {/* Products / orders tabs */}
      <CommerceTabsSkeleton delay={-80} actions={['label', 'label']} />

      {/* Search + status filter form */}
      <OrdersSearchSkeleton delay={-160} />

      {/* Desktop order rows */}
      <OrdersTableSkeleton delay={-200} rows={8} />

      {/* Mobile order cards */}
      <div className="grid gap-3 md:hidden">
        {Array.from({ length: 4 }).map((_, index) => (
          <MobileOrderCardSkeleton key={index} delay={-200 + index * 60} />
        ))}
      </div>
    </div>
  )
}
