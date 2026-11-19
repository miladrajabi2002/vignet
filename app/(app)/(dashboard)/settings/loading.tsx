import { DashboardHeaderSkeleton } from '@/components/dashboard/dashboard-skeletons'
import {
  BusinessProfileSkeleton,
  NotificationSettingsSkeleton,
  SettingsMobileTabsSkeleton,
} from '@/components/dashboard/pages-skeletons'

export default function SettingsLoading() {
  return (
    <div className="mx-auto max-w-none space-y-6">
      <DashboardHeaderSkeleton />

      <SettingsMobileTabsSkeleton delay={-80} />

      <BusinessProfileSkeleton delay={-120} />

      <NotificationSettingsSkeleton delay={-180} />
    </div>
  )
}
