import { LoadingByPath } from '@/components/ui/loading-by-path'
import IntegrationsSkeleton from './(tabs)/integrations/skeleton'
import InstagramSkeleton from './(tabs)/instagram/skeleton'

/**
 * Arriving at «اتصال‌ها» from elsewhere: the tab's own skeleton. Between
 * «همهٔ اتصال‌ها» and «سناریوهای اینستاگرام» nothing here shows: both pages
 * sit in (tabs), so the old one stays until the next lands. A scenario's
 * own pages (/instagram/new, /instagram/[id]/edit) live outside this group
 * and keep their own skeletons.
 */
export default function ConnectionsLoading() {
	return <LoadingByPath fallback={<IntegrationsSkeleton />} routes={[['/instagram', <InstagramSkeleton key="instagram" />]]} />
}
