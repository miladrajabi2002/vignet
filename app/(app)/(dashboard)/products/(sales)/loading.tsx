import { LoadingByPath } from '@/components/ui/loading-by-path'
import ProductsSkeleton from './(tabs)/skeleton'
import OrdersSkeleton from './(tabs)/orders/skeleton'

/**
 * Arriving at «فروش» from elsewhere: the tab's own skeleton. Between the
 * tabs nothing here shows: the pages sit in (tabs), one level down, so the
 * old tab stays on screen until the next one lands (SectionTabs dims it).
 */
export default function SalesLoading() {
	return (
		<LoadingByPath
			fallback={<ProductsSkeleton />}
			routes={[
				['/products/orders', <OrdersSkeleton key="orders" />],
				['/products/requests', <OrdersSkeleton key="requests" />],
			]}
		/>
	)
}
