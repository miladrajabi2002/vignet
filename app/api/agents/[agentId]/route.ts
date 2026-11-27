import { NextResponse } from 'next/server'
import { Prisma } from '@prisma/client'
import { getCurrentUser } from '@/lib/session'
import { prisma, prismaRaw } from '@/lib/prisma'
import { agentUpdateSchema } from '@/lib/validations/agent'
import { syncOnboarding } from '@/lib/onboarding'
import { getPlatformAiConfig } from '@/lib/ai/platform-config'
import { invalidateWidgetConfig } from '@/lib/widget/cache'
import {
  AGENT_MAX_RESPONSE_TOKENS,
  AGENT_RESPONSE_TEMPERATURE,
} from '@/lib/ai/agent-runtime'

type Params = { params: Promise<{ agentId: string }> }

async function getOwnedAgent(workspaceId: string, agentId: string) {
  return prisma.agent.findFirst({ where: { id: agentId, workspaceId } })
}

export async function GET(_req: Request, props: Params) {
  const params = await props.params;
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: 'UNAUTHORIZED' }, { status: 401 })
  const agent = await prisma.agent.findFirst({
    where: { id: params.agentId, workspaceId: user.workspaceId },
    include: {
      channels: {
        select: {
          id: true,
          type: true,
          active: true,
          lastInboundAt: true,
          createdAt: true,
          // A20 — real periodic health check results for the dashboard badge.
          healthStatus: true,
          healthCheckedAt: true,
          healthError: true,
        },
      },
      _count: { select: { conversations: { where: { deletedAt: null } }, knowledgeBases: true, catalogItems: true } },
    },
  })
  if (!agent) return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 })
  return NextResponse.json({ agent })
}

export async function PATCH(req: Request, props: Params) {
  const params = await props.params;
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: 'UNAUTHORIZED' }, { status: 401 })

  const existing = await getOwnedAgent(user.workspaceId, params.agentId)
  if (!existing) return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 })

  const json = await req.json().catch(() => null)
  const parsed = agentUpdateSchema.safeParse(json)
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'INVALID', issues: parsed.error.flatten() },
      { status: 400 },
    )
  }

  if (parsed.data.model) {
    const [workspace, policy] = await Promise.all([
      prisma.workspace.findUnique({ where: { id: user.workspaceId }, select: { plan: true } }),
      getPlatformAiConfig(),
    ])
    const allowed = workspace?.plan === 'TRIAL'
      ? [policy.trialModel]
      : policy.enabledModels
    if (!allowed.includes(parsed.data.model)) {
      return NextResponse.json({ error: 'MODEL_DISABLED' }, { status: 400 })
    }
  }

  // Prisma requires JsonNull (not JS null) when explicitly clearing a nullable
  // JSON column. Convert null/undefined promptConfig to the proper sentinel.
  // Only the fields the request actually sent: a schema default must never
  // stand in for a value the owner didn't touch.
  const sent = json && typeof json === 'object' ? new Set(Object.keys(json as object)) : new Set<string>()
  const data: Record<string, unknown> = Object.fromEntries(
    Object.entries(parsed.data).filter(([key]) => sent.has(key)),
  )
  // Generation controls are platform-managed and deliberately absent from the
  // public form/API contract. Also normalize legacy rows on every edit.
  data.temperature = AGENT_RESPONSE_TEMPERATURE
  data.maxTokens = AGENT_MAX_RESPONSE_TOKENS
  if (data.promptConfig === null) {
    data.promptConfig = Prisma.JsonNull
  }
  if (parsed.data.productAccessEnabled !== undefined) data.productAccessConfigured = true
  if (parsed.data.orderTrackingEnabled !== undefined) data.orderTrackingConfigured = true
  if (parsed.data.orderCaptureEnabled !== undefined) data.orderCaptureConfigured = true
  if (parsed.data.payLinkEnabled !== undefined) data.payLinkConfigured = true

  const agent = await prisma.agent.update({
    where: { id: params.agentId },
    data: data as Prisma.Args<typeof prisma.agent, 'update'>['data'],
  })
  await invalidateWidgetConfig(agent.id)
  return NextResponse.json({ agent })
}

export async function DELETE(_req: Request, props: Params) {
  const params = await props.params;
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: 'UNAUTHORIZED' }, { status: 401 })

  const existing = await getOwnedAgent(user.workspaceId, params.agentId)
  if (!existing) return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 })

  // Every table that points at an agent (conversations → messages, channels,
  // knowledge, catalog, drafts, …) cascades at the database level, so one
  // physical delete removes it all. It goes through the raw client on purpose:
  // the soft-delete extension turns conversation deletes into a separate
  // UPDATE that never joins a batch `$transaction([...])`, which left the old
  // batched version of this request hanging until the proxy gave up.
  await prismaRaw.agent.delete({ where: { id: existing.id } })
  await invalidateWidgetConfig(existing.id).catch(() => {})

  await syncOnboarding(user.workspaceId)
  return NextResponse.json({ ok: true })
}
