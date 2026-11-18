import { NextResponse } from 'next/server'
import { z } from 'zod'
import type { Prisma } from '@prisma/client'
import { getCurrentUser } from '@/lib/session'
import { prisma } from '@/lib/prisma'
import { invalidateWidgetConfig } from '@/lib/widget/cache'

type Params = { params: Promise<{ agentId: string }> }

/**
 * O-2: the one agent choice left in setup — formal or casual — changed next
 * to the test chat. Everything else in promptConfig is kept as it is.
 */
export async function PATCH(req: Request, props: Params) {
  const { agentId } = await props.params
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: 'UNAUTHORIZED' }, { status: 401 })
  const parsed = z.object({ formality: z.enum(['formal', 'casual']) }).safeParse(await req.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: 'INVALID' }, { status: 400 })
  const agent = await prisma.agent.findFirst({ where: { id: agentId, workspaceId: user.workspaceId }, select: { promptConfig: true } })
  if (!agent) return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 })
  const config = agent.promptConfig && typeof agent.promptConfig === 'object' && !Array.isArray(agent.promptConfig) ? agent.promptConfig as Record<string, unknown> : {}
  const conversation = config.conversation && typeof config.conversation === 'object' ? config.conversation as Record<string, unknown> : {}
  await prisma.agent.update({
    where: { id: agentId },
    data: { promptConfig: { ...config, conversation: { ...conversation, formality: parsed.data.formality } } as Prisma.InputJsonValue },
  })
  await invalidateWidgetConfig(agentId)
  return NextResponse.json({ ok: true, formality: parsed.data.formality })
}
