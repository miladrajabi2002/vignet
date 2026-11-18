import { SettingsFormCardSkeleton, TabPillsBarSkeleton } from '@/components/dashboard/agent-detail-skeletons'

/** Route-level skeleton for «عملکرد › پیشنهادهای بهبود». */
export default function AgentImproveLoading() {
  return (
    <div className="space-y-4">
      <TabPillsBarSkeleton tabs={2} />
      <SettingsFormCardSkeleton rows={2} />
      <SettingsFormCardSkeleton delay={-90} rows={2} />
    </div>
  )
}
