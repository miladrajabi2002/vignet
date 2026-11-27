import { NextResponse } from 'next/server'
import { getCurrentUser } from '@/lib/session'
import { prisma } from '@/lib/prisma'
import { readTurnSources } from '@/lib/conversations/sources'
import { withoutContextHeader } from '@/lib/knowledge/source-text'

type Params = { params: Promise<{ conversationId: string; messageId: string }> }

/** C-5: the products and knowledge passages behind one agent reply. */
export async function GET(_req: Request, props: Params) {
  const { conversationId, messageId } = await props.params
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: 'UNAUTHORIZED' }, { status: 401 })
  const message = await prisma.message.findFirst({
    where: { id: messageId, conversationId, conversation: { workspaceId: user.workspaceId } },
    select: { metadata: true, conversation: { select: { agentId: true } } },
  })
  if (!message) return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 })
  const sources = readTurnSources(message.metadata)
  if (!sources) return NextResponse.json({ products: [], passages: [] })

  const [products, chunks] = await Promise.all([
    prisma.product.findMany({
      where: { id: { in: sources.products }, workspaceId: user.workspaceId },
      select: { id: true, name: true, price: true, stock: true, active: true },
    }),
    prisma.knowledgeChunk.findMany({
      where: { id: { in: sources.chunks }, workspaceId: user.workspaceId },
      select: { id: true, content: true, kb: { select: { id: true, name: true, type: true } } },
    }),
  ])
  return NextResponse.json({
    agentId: message.conversation.agentId,
    products: sources.products.flatMap((id) => products.filter((row) => row.id === id)),
    passages: sources.chunks.flatMap((id) => chunks.filter((row) => row.id === id)).map((row) => ({
      id: row.id,
      kbId: row.kb.id,
      kbName: row.kb.name,
      kbType: row.kb.type,
      // The retrieval header (`[Source: … | Type: TEXT]`) repeats the KB name
      // shown above the excerpt and, being Latin, flipped the excerpt to LTR.
      excerpt: withoutContextHeader(row.content).replace(/\s+/g, ' ').trim().slice(0, 220),
    })),
  })
}
