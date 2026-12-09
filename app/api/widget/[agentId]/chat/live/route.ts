import { prisma } from '@/lib/prisma'
import { corsHeaders, corsOptions } from '@/lib/cors'
import { verifyPublicConversationToken } from '@/lib/security/public-conversation'
import { customerUnseenCount, markCustomerSeen } from '@/lib/conversations/seen'
import { readTyping } from '@/lib/conversations/typing'

/**
 * W-2: one open connection per open widget instead of asking every 8 seconds.
 * The widget opens an EventSource (which cannot send headers, so the
 * conversation token rides in the query); new operator or agent messages
 * reach it within a couple of seconds. Each connection lives ~50 s and the
 * browser reconnects on its own, so no request is held forever.
 */
export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

type Params = { params: Promise<{ agentId: string }> }

const TICK_MS = 2_000
const LIFETIME_MS = 50_000

export function OPTIONS() {
  return corsOptions()
}

export async function GET(req: Request, props: Params) {
  const { agentId } = await props.params
  const url = new URL(req.url)
  const conversationId = url.searchParams.get('conversationId')
  const token = url.searchParams.get('token')
  if (!conversationId || !verifyPublicConversationToken('widget', conversationId, agentId, token)) {
    return new Response('forbidden', { status: 403, headers: corsHeaders })
  }
  const conversation = await prisma.conversation.findFirst({
    where: { id: conversationId, agentId, channel: 'WEB_WIDGET' },
    select: { id: true },
  })
  if (!conversation) return new Response('not found', { status: 404, headers: corsHeaders })

  // Start from the newest message the visitor already has (the widget loads
  // the history itself); everything after it is pushed.
  const last = await prisma.message.findFirst({
    where: { conversationId },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    select: { createdAt: true },
  })
  let cursor = last?.createdAt ?? new Date(0)
  // The widget opens this stream only while its panel is open and the tab is
  // visible, so everything up to now is on the visitor's screen: the second
  // tick for the operator. Best-effort; a failed write never blocks the stream.
  if (last) void markCustomerSeen(conversationId, last.createdAt).catch(() => {})
  const sentIds = new Set<string>()
  // The visitor's ticks: how many of their latest messages are still unread
  // on our side. Re-checked while something is unread or new rows arrive, and
  // pushed only when it changes.
  let unseen = await customerUnseenCount(conversationId).catch(() => 0)
  let waitingTicks = 0
  // «پشتیبانی در حال نوشتن…»: pushed whenever a person starts or stops typing.
  let operatorTyping = false
  const encoder = new TextEncoder()
  const startedAt = Date.now()

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let closed = false
      const close = () => {
        if (closed) return
        closed = true
        try {
          controller.close()
        } catch {}
      }
      req.signal.addEventListener('abort', close)
      const send = (chunk: string) => {
        if (closed) return
        try {
          controller.enqueue(encoder.encode(chunk))
        } catch {
          closed = true
        }
      }
      // Reconnect quickly after the planned end of this connection.
      send('retry: 1500\n\n')
      while (!closed && Date.now() - startedAt < LIFETIME_MS) {
        await new Promise((resolve) => setTimeout(resolve, TICK_MS))
        if (closed) break
        try {
          const rows = await prisma.message.findMany({
            where: { conversationId, createdAt: { gte: cursor }, role: { in: ['USER', 'ASSISTANT'] } },
            orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
            take: 20,
            select: { id: true, role: true, content: true, createdAt: true },
          })
          const fresh = rows.filter((row) => !sentIds.has(row.id))
          const before = unseen
          waitingTicks = unseen > 0 ? waitingTicks + 1 : 0
          // New rows always re-check; a message waiting for a person is
          // re-checked every third tick (~6 s), which is plenty for a tick.
          if (fresh.length || (unseen > 0 && waitingTicks % 3 === 0)) {
            unseen = await customerUnseenCount(conversationId).catch(() => unseen)
          }
          const typingBefore = operatorTyping
          operatorTyping = (await readTyping(conversationId)).operator
          if (fresh.length) {
            for (const row of fresh) sentIds.add(row.id)
            cursor = fresh[fresh.length - 1].createdAt
            void markCustomerSeen(conversationId, cursor).catch(() => {})
            send(`data: ${JSON.stringify({ messages: fresh.map((row) => ({ id: row.id, role: row.role === 'USER' ? 'user' : 'assistant', content: row.content })), unseen, operatorTyping })}\n\n`)
          } else if (unseen !== before || operatorTyping !== typingBefore) {
            send(`data: ${JSON.stringify({ messages: [], unseen, operatorTyping })}\n\n`)
          } else {
            send(': ping\n\n')
          }
        } catch {
          send(': retry\n\n')
        }
      }
      close()
    },
  })

  return new Response(stream, {
    headers: {
      ...corsHeaders,
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    },
  })
}
