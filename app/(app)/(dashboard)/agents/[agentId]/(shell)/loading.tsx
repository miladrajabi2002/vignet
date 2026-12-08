import { LoadingByPath } from '@/components/ui/loading-by-path'
import OverviewSkeleton from './(tabs)/(overview)/skeleton'
import SettingsSkeleton from './(tabs)/settings/skeleton'
import KnowledgeSkeleton from './(tabs)/knowledge/skeleton'
import CatalogSkeleton from './(tabs)/catalog/skeleton'
import ChannelsSkeleton from './(tabs)/channels/skeleton'
import ImproveSkeleton from './(tabs)/improve/skeleton'
import AnalyticsSkeleton from './(tabs)/analytics/skeleton'

/**
 * Opening an agent: the head and tabs (layout.tsx) arrive with the tab's own
 * skeleton under them. Between the tabs nothing here shows: the pages sit in
 * (tabs), so the old tab stays until the next lands (SectionTabs dims it and
 * slides the new one in). The Instagram scenario pages live outside (shell)
 * and keep their own skeletons.
 */
export default function AgentTabLoading() {
	return (
		<LoadingByPath
			fallback={<OverviewSkeleton />}
			routes={[
				['/agents/*/settings', <SettingsSkeleton key="settings" />],
				['/agents/*/knowledge', <KnowledgeSkeleton key="knowledge" />],
				['/agents/*/catalog', <CatalogSkeleton key="catalog" />],
				['/agents/*/channels', <ChannelsSkeleton key="channels" />],
				['/agents/*/improve', <ImproveSkeleton key="improve" />],
				['/agents/*/analytics', <AnalyticsSkeleton key="analytics" />],
			]}
		/>
	)
}
