import { SettingsFormCardSkeleton, TabPillsBarSkeleton } from '@/components/dashboard/agent-detail-skeletons'

/**
 * Route-level skeleton for /agents/[agentId]/settings («رفتار و پاسخ»):
 * the section list and the first section cards.
 */
export default function AgentSettingsLoading() {
  return (
    <div className="space-y-4">
      <TabPillsBarSkeleton tabs={4} />
      <SettingsFormCardSkeleton rows={1} switchRow />
      <SettingsFormCardSkeleton delay={-90} rows={2} />
      <SettingsFormCardSkeleton delay={-180} rows={2} />
    </div>
  )
}
