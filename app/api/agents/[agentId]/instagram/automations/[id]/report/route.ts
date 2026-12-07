import { NextResponse } from 'next/server'
import { getCurrentUser } from '@/lib/session'
import { prisma } from '@/lib/prisma'
import { getAutomationReportDetail } from '@/lib/instagram/automation-report-detail'

export const dynamic = 'force-dynamic'

type Params = { params: Promise<{ agentId: string; id: string }> }

/** One scenario's 30-day report: trend, busy hours, what people wrote, latest people. */
export async function GET(_req: Request, props: Params) {
  const params = await props.params
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: 'UNAUTHORIZED' }, { status: 401 })

  const row = await prisma.instagramAutomation.findFirst({
    where: { id: params.id, agentId: params.agentId, agent: { workspaceId: user.workspaceId } },
    select: { id: true },
  })
  if (!row) return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 })

  const detail = await getAutomationReportDetail({ workspaceId: user.workspaceId, automationId: row.id })
  return NextResponse.json({ detail })
}
