import { NextResponse } from 'next/server'
import { Prisma } from '@prisma/client'
import { z } from 'zod'
import { getCurrentUser } from '@/lib/session'
import { prisma } from '@/lib/prisma'
import { normalizeWidgetSettings } from '@/lib/widget/config'
import { normalizeChatLinkSettings } from '@/lib/chat-link/config'
import { invalidateWidgetConfig } from '@/lib/widget/cache'

type Params = { params: Promise<{ agentId: string }> }

const schema = z.object({
  mode: z.enum(['off', 'optional', 'required']),
  message: z.string().max(1000).nullable().optional(),
})

/**
 * The customer-info form before a chat is set once, on the agent, and written
 * through to every connection that shows a form (the site widget and the chat
 * link). Their own pages show the result and link back here.
 */
export async function PATCH(req: Request, props: Params) {
  const { agentId } = await props.params
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: 'UNAUTHORIZED' }, { status: 401 })

  const agent = await prisma.agent.findFirst({ where: { id: agentId, workspaceId: user.workspaceId }, select: { id: true } })
  if (!agent) return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 })

  const parsed = schema.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: 'INVALID' }, { status: 400 })

  const { mode, message: inputMessage } = parsed.data
  const message = inputMessage?.trim() || null
  const lead = {
    leadCapture: mode !== 'off',
    leadCaptureRequired: mode === 'required',
    ...(inputMessage !== undefined ? { leadCaptureMessage: message?.slice(0, 200) ?? null } : {}),
  }

  const [widget, link] = await Promise.all([
    prisma.agentChannel.findUnique({ where: { agentId_type_accountKey: { agentId, type: 'WEB_WIDGET', accountKey: 'primary' } }, select: { id: true, config: true } }),
    prisma.chatLink.findUnique({ where: { agentId }, select: { settings: true } }),
  ])

  await prisma.$transaction([
    prisma.agent.update({
      where: { id: agentId },
      data: {
        requireCustomerInfo: mode === 'required',
        ...(inputMessage !== undefined ? { customerInfoPrompt: message } : {}),
      },
    }),
    ...(widget
      ? [prisma.agentChannel.update({
          where: { id: widget.id },
          data: { config: { ...normalizeWidgetSettings(widget.config), ...lead } as unknown as Prisma.InputJsonValue },
        })]
      : []),
    ...(link
      ? [prisma.chatLink.update({
          where: { agentId },
          data: { settings: normalizeChatLinkSettings({ ...normalizeChatLinkSettings(link.settings), ...lead }) as unknown as Prisma.InputJsonValue },
        })]
      : []),
  ])

  await invalidateWidgetConfig(agentId).catch(() => {})
  return NextResponse.json({ ok: true, mode, widget: Boolean(widget), chatLink: Boolean(link) })
}
