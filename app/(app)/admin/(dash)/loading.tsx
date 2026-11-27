import { AdminLoadingShell, ChartSkeleton, PageHeaderSkeleton, PanelSkeleton, StatGridSkeleton } from './admin-skeletons'

/**
 * Dashboard placeholder for the header, KPIs, Vigento and plan reports,
 * and revenue and conversation charts.
 */
export default function AdminDashLoading() {
  return (
    <AdminLoadingShell>
      <PageHeaderSkeleton />
      <StatGridSkeleton count={8} />
      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(20rem,1fr)]">
        <PanelSkeleton delay={-140} rows={6} />
        <PanelSkeleton delay={-260} />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <ChartSkeleton delay={-80} />
        <ChartSkeleton delay={-200} />
      </div>
    </AdminLoadingShell>
  )
}
