import { LoadingByPath } from '@/components/ui/loading-by-path'
import RevenueSkeleton from './(tabs)/revenue/skeleton'
import PaymentsSkeleton from './(tabs)/payments/skeleton'
import UsageSkeleton from './(tabs)/usage/skeleton'

/**
 * Arriving at the finance tabs from elsewhere: the tab's own skeleton.
 * Between the tabs nothing here shows: the pages sit in (tabs), so the old
 * one stays until the next lands. A payment's own page (/admin/payments/[id])
 * lives outside this group and keeps its skeleton.
 */
export default function AdminFinanceLoading() {
	return (
		<LoadingByPath
			fallback={<RevenueSkeleton />}
			routes={[
				['/admin/payments', <PaymentsSkeleton key="payments" />],
				['/admin/usage', <UsageSkeleton key="usage" />],
			]}
		/>
	)
}
