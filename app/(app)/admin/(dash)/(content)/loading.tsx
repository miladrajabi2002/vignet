import { LoadingByPath } from '@/components/ui/loading-by-path'
import BlogSkeleton from './(tabs)/blog/skeleton'
import ShowcaseSkeleton from './(tabs)/showcase/skeleton'

/**
 * Arriving at the content tabs from elsewhere: the tab's own skeleton.
 * Between the tabs nothing here shows: the pages sit in (tabs), so the old
 * one stays until the next lands.
 */
export default function AdminContentLoading() {
	return <LoadingByPath fallback={<BlogSkeleton />} routes={[['/admin/showcase', <ShowcaseSkeleton key="showcase" />]]} />
}
