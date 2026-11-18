import { requireUser } from '@/lib/session'
import { OrdersView, type OrdersSearchParams } from '@/components/products/orders-view'
import { dashboardTitle } from '@/lib/dashboard/page-title'

export const generateMetadata = dashboardTitle('سفارش‌ها', 'Orders')

export default async function OrdersPage({
  searchParams,
}: {
  searchParams: Promise<OrdersSearchParams>
}) {
  const params = await searchParams
  const user = await requireUser()

  return <OrdersView workspaceId={user.workspaceId} searchParams={params} />
}
