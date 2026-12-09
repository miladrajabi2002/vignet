import { NextResponse } from 'next/server'
import { getCurrentUser } from '@/lib/session'
import { prisma } from '@/lib/prisma'
import { claimChannelTypingPing, markTyping } from '@/lib/conversations/typing'
import { resolveConversationRecipient, sendOutboundTyping } from '@/lib/channels/outbound'

type Params = { params: Promise<{ conversationId: string }> }

/**
 * POST — a person is writing a reply in the dashboard (pinged every few
 * seconds while they type). The widget and chat link show «پشتیبانی در حال
 * نوشتن…» from the mark; messenger customers get their app's own indicator.
 */
export async function POST(_req: Request, props: Params) {
  const params = await props.params
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: 'UNAUTHORIZED' }, { status: 401 })

  const conversation = await prisma.conversation.findFirst({
    where: { id: params.conversationId, workspaceId: user.workspaceId },
    select: { id: true, agentId: true, channel: true, externalId: true },
  })
  if (!conversation) return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 })

  await markTyping(conversation.id, 'operator')
  if (await claimChannelTypingPing(conversation.id)) {
    void sendOutboundTyping(
      conversation.agentId,
      conversation.channel,
      resolveConversationRecipient(conversation.externalId),
    ).catch(() => {})
  }
  return NextResponse.json({ ok: true })
}
