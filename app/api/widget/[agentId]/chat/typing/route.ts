import { NextResponse } from 'next/server'
import { z } from 'zod'
import { prisma } from '@/lib/prisma'
import { corsHeaders, corsOptions } from '@/lib/cors'
import { rateLimit } from '@/lib/ratelimit'
import { verifyPublicConversationToken } from '@/lib/security/public-conversation'
import { markTyping } from '@/lib/conversations/typing'

type Params = { params: Promise<{ agentId: string }> }

const bodySchema = z.object({
  conversationId: z.string().min(1).max(64),
  conversationToken: z.string().max(128),
})

export function OPTIONS() {
  return corsOptions()
}

/** POST — the visitor is typing in the widget; the dashboard shows «در حال نوشتن…». */
export async function POST(req: Request, props: Params) {
  const { agentId } = await props.params
  const parsed = bodySchema.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: 'INVALID' }, { status: 400, headers: corsHeaders })
  const { conversationId, conversationToken } = parsed.data
  if (!verifyPublicConversationToken('widget', conversationId, agentId, conversationToken)) {
    return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403, headers: corsHeaders })
  }
  // A typing visitor pings every ~3 s; anything far above that is not typing.
  if (!(await rateLimit(`typing:${conversationId}`, 40, 60))) {
    return NextResponse.json({ error: 'RATE_LIMIT' }, { status: 429, headers: corsHeaders })
  }
  const conversation = await prisma.conversation.findFirst({
    where: { id: conversationId, agentId, channel: 'WEB_WIDGET' },
    select: { id: true, workspaceId: true },
  })
  if (!conversation) return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404, headers: corsHeaders })
  await markTyping(conversation.id, 'customer', conversation.workspaceId)
  return NextResponse.json({ ok: true }, { headers: corsHeaders })
}
