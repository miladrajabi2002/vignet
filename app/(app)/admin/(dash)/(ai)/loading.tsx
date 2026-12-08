import { LoadingByPath } from '@/components/ui/loading-by-path'
import { AdminLoadingShell, BlockSkeleton, PageHeaderSkeleton, SectionTabsSkeleton } from '@/app/(app)/admin/(dash)/admin-skeletons'
import AiSkeleton from './(tabs)/ai/skeleton'
import SkillsSkeleton from './(tabs)/skills/skeleton'

/**
 * Arriving at the AI tabs from elsewhere: the tab's own skeleton. Between
 * the tabs nothing here shows: the pages sit in (tabs), so the old one stays
 * until the next lands.
 */
export default function AdminAiLoading() {
	return (
		<LoadingByPath
			fallback={
				<AdminLoadingShell className="space-y-5">
					<PageHeaderSkeleton action={false} />
					<SectionTabsSkeleton count={3} />
					<BlockSkeleton className="min-h-[24rem]" />
				</AdminLoadingShell>
			}
			routes={[
				['/admin/ai', <AiSkeleton key="ai" />],
				['/admin/skills', <SkillsSkeleton key="skills" />],
			]}
		/>
	)
}
