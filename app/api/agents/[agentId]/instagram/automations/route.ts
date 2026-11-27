import { dashboardInstagramChannelFilter } from '@/lib/instagram/accounts'
import { NextResponse } from 'next/server'
import { instagramAutomationCreateSchema as createSchema } from '@/lib/instagram/automation-schema'
import { getCurrentUser } from '@/lib/session'
import { prisma } from '@/lib/prisma'
import { checkWorkspaceActive } from '@/lib/billing/entitlements'

export const dynamic = 'force-dynamic'

type Params = { params: Promise<{ agentId: string }> }

/** List all automation scenarios for an agent's Instagram channel. */
export async function GET(req: Request, props: Params) {
  const params = await props.params
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: 'UNAUTHORIZED' }, { status: 401 })

  const agent = await prisma.agent.findFirst({
    where: { id: params.agentId, workspaceId: user.workspaceId },
    select: { id: true, channels: { where: dashboardInstagramChannelFilter(user.workspaceId, new URL(req.url).searchParams.get('channelId')), select: { id: true } } },
  })
  if (!agent) return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 })
  const igChannel = agent.channels[0]
  if (!igChannel) return NextResponse.json({ automations: [], connected: false })

  const automations = await prisma.instagramAutomation.findMany({
    where: { agentId: agent.id, channelId: igChannel.id },
    orderBy: [{ type: 'asc' }, { priority: 'desc' }, { createdAt: 'desc' }],
  })

  return NextResponse.json({ automations, connected: true, channelId: igChannel.id })
}

/** Create a new automation scenario. */
export async function POST(req: Request, props: Params) {
  const params = await props.params
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: 'UNAUTHORIZED' }, { status: 401 })
  if (!(await checkWorkspaceActive(user.workspaceId)).allowed) {
    return NextResponse.json({ error: 'PLAN_BLOCKED' }, { status: 402 })
  }

  const agent = await prisma.agent.findFirst({
    where: { id: params.agentId, workspaceId: user.workspaceId },
    select: { id: true, channels: { where: dashboardInstagramChannelFilter(user.workspaceId, new URL(req.url).searchParams.get('channelId')), select: { id: true } } },
  })
  if (!agent) return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 })
  const igChannel = agent.channels[0]
  if (!igChannel) return NextResponse.json({ error: 'IG_NOT_CONNECTED' }, { status: 400 })

  const json = await req.json().catch(() => null)
  const parsed = createSchema.safeParse(json)
  if (!parsed.success) {
    return NextResponse.json({ error: 'INVALID', details: parsed.error.flatten() }, { status: 400 })
  }

  const created = await prisma.instagramAutomation.create({
    data: {
      agentId: agent.id,
      channelId: igChannel.id,
      type: parsed.data.type,
      name: parsed.data.name,
      active: parsed.data.active,
      priority: parsed.data.priority,
      trigger: parsed.data.trigger,
      action: parsed.data.action,
    },
  })
  return NextResponse.json({ automation: created }, { status: 201 })
}
