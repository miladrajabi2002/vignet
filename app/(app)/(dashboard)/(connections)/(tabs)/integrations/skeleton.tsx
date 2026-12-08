import { DashboardHeaderSkeleton, SectionTabStripSkeleton } from '@/components/dashboard/dashboard-skeletons'
import {
  ChannelTileSkeleton,
  SectionHeadingRowSkeleton,
  StoreLinkRowSkeleton,
} from '@/components/dashboard/pages-skeletons'

/**
 * Route-level skeleton for /integrations — an exact mirror of the page:
 * PageHeader (no actions), the «all connections · Instagram scenarios»
 * tabs, the store row that leads to /store, the channels heading with its
 * manage link, and the channel tiles (chat link + the messengers).
 */
export default function IntegrationsLoading() {
  return (
    <div role="status" aria-busy="true" className="mx-auto max-w-none space-y-5">
      <span className="sr-only">در حال بارگذاری اتصال‌ها…</span>
      <DashboardHeaderSkeleton actions={0} />

      {/* ChannelsTabs (D-9): all connections · Instagram scenarios */}
      <SectionTabStripSkeleton delay={-40} tabs={2} />

      {/* The store row (/store) */}
      <StoreLinkRowSkeleton delay={-80} />

      {/* «کانال‌ها» heading + manage-in-agent link */}
      <SectionHeadingRowSkeleton delay={-160} />

      {/* Channel tiles: 1 chat-link + 5 channels */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 6 }).map((_, index) => (
          <ChannelTileSkeleton key={index} delay={-200 + index * 60} />
        ))}
      </div>
    </div>
  )
}
