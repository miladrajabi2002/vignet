import { prisma } from '@/lib/prisma'

/**
 * Read marks for both sides of a conversation, kept in `Conversation.metadata`
 * as ISO strings that only move forward.
 *
 * `customerSeenAt` — how far the customer has read: every outgoing message
 * created at or before it gets the second tick in the dashboard. Fed only by
 * real read signals:
 *  - web widget: a live connection exists only while the panel is open and the
 *    tab is visible, so what it pushes (or already shows) is on screen;
 *  - chat link: the page asks with `seen=1` only while it is visible;
 *  - Instagram: Meta's `messaging_seen` webhook.
 * Channels whose bot APIs expose no read receipts (Telegram, Bale, Rubika) fall
 * back, in the viewer, to «the customer wrote after it».
 *
 * `operatorSeenAt` — the newest customer message an operator has had open in
 * the dashboard thread. Together with the agent's own replies it decides the
 * customer's ticks in the widget and chat link (customerUnseenCount).
 */
type SeenKey = 'customerSeenAt' | 'operatorSeenAt'

export function readCustomerSeenAt(metadata: unknown): string | null {
  return readMark(metadata, 'customerSeenAt')
}

function readMark(metadata: unknown, key: SeenKey): string | null {
  if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) return null
  const value = (metadata as Record<string, unknown>)[key]
  return typeof value === 'string' && !Number.isNaN(Date.parse(value)) ? value : null
}

/**
 * Move a mark forward to `at` (never back). Atomic jsonb merge, so other
 * conversation flags (aiPaused, restockOffer…) are untouched, and raw SQL keeps
 * `updatedAt` as it was: a read is not activity that should reorder the inbox.
 */
async function advanceMark(conversationId: string, key: SeenKey, at: Date): Promise<void> {
  if (Number.isNaN(at.getTime())) return
  // Never in the future: a skewed client or provider clock must not pre-mark
  // messages that have not been written yet.
  const iso = new Date(Math.min(at.getTime(), Date.now())).toISOString()
  await prisma.$executeRaw`
    UPDATE "Conversation"
    SET metadata = COALESCE(metadata, '{}'::jsonb) || jsonb_build_object(${key}::text, ${iso}::text)
    WHERE id = ${conversationId}
      AND (metadata->>${key} IS NULL OR metadata->>${key} < ${iso})`
}

export function markCustomerSeen(conversationId: string, at: Date): Promise<void> {
  return advanceMark(conversationId, 'customerSeenAt', at)
}

/**
 * An operator has the conversation open in the dashboard: everything the
 * customer wrote so far is seen. Writes only when a newer customer message
 * exists, so the thread's 5-second poll stays a read.
 */
export async function markOperatorSeen(conversationId: string): Promise<void> {
  const latest = await prisma.message.findFirst({
    where: { conversationId, role: 'USER' },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    select: { createdAt: true },
  })
  if (latest) await advanceMark(conversationId, 'operatorSeenAt', latest.createdAt)
}

/**
 * How many of the customer's latest messages are still unread on our side —
 * the ones that show one tick in the widget and chat link; all earlier ones
 * show two. A message counts as read once the agent answered after it (the AI
 * reads every message it replies to; so does an operator who replies) or an
 * operator opened the conversation after it arrived. A conversation handed to
 * a person who has not opened it yet therefore stays at one tick.
 */
export async function customerUnseenCount(conversationId: string): Promise<number> {
  const [conversation, lastReply] = await Promise.all([
    prisma.conversation.findUnique({ where: { id: conversationId }, select: { metadata: true } }),
    prisma.message.findFirst({
      where: { conversationId, role: 'ASSISTANT' },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      select: { createdAt: true },
    }),
  ])
  const operatorSeen = readMark(conversation?.metadata, 'operatorSeenAt')
  const readUntil = Math.max(
    operatorSeen ? Date.parse(operatorSeen) : 0,
    lastReply ? lastReply.createdAt.getTime() : 0,
  )
  return prisma.message.count({
    where: {
      conversationId,
      role: 'USER',
      ...(readUntil > 0 ? { createdAt: { gt: new Date(readUntil) } } : {}),
    },
  })
}
