import { redirect } from 'next/navigation'
import { AgentWizard } from '@/components/agent-builder/agent-wizard'
import { requireUser } from '@/lib/session'
import { prisma } from '@/lib/prisma'
import { getPlatformAiConfig } from '@/lib/ai/platform-config'
import { getEffectivePlanReplyPricesIRR } from '@/lib/billing/plans'
import { dashboardTitle } from '@/lib/dashboard/page-title'
import { toBusinessType } from '@/lib/verticals/registry'

export const generateMetadata = dashboardTitle('ایجنت جدید', 'New agent')

const BUSINESSES = new Set([
  'instagram',
  'commerce',
  'store',
  'appointments',
  'services',
  'education',
  'support',
  'messaging',
  'custom',
])

export default async function NewAgentPage({
  searchParams,
}: {
  searchParams: Promise<{ business?: string }>
}) {
  const query = await searchParams
  const business = query.business && BUSINESSES.has(query.business)
    ? query.business
    : undefined
  const user = await requireUser()
  // One agent per business: the wizard is only for a workspace without one.
  const existing = await prisma.agent.findMany({
    where: { workspaceId: user.workspaceId },
    orderBy: { createdAt: 'asc' },
    select: { id: true },
    take: 2,
  })
  if (existing.length > 0) redirect(existing.length === 1 ? `/agents/${existing[0].id}` : '/agents')
  const [workspace, policy, workspaceProductCount] = await Promise.all([
    prisma.workspace.findUnique({
      where: { id: user.workspaceId },
      select: { plan: true, aiCreditBalanceIRR: true, onboardingCompleted: true, businessType: true },
    }),
    getPlatformAiConfig(),
    prisma.product.count({ where: { workspaceId: user.workspaceId, active: true } }),
  ])

  return (
    <div className="py-4">
      <AgentWizard
        initialBusiness={business}
        businessType={toBusinessType(workspace?.businessType)}
        workspaceProductCount={workspaceProductCount}
        onboardingMode={!workspace?.onboardingCompleted}
        modelPolicy={{
          plan: workspace?.plan ?? 'TRIAL',
          enabledModels: policy.enabledModels,
          trialModel: policy.trialModel,
          creditBalanceIRR: workspace?.aiCreditBalanceIRR ?? 0,
          replyPricesIRR: await getEffectivePlanReplyPricesIRR(workspace?.plan ?? 'TRIAL'),
        }}
      />
    </div>
  )
}
