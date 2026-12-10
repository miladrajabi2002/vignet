import { type Tx } from '@/lib/prisma'
import type { Prisma } from '@prisma/client'

/**
 * Machine-readable receipts attached to messages in `Message.metadata`.
 *
 * Keeping receipts on the message that produced them gives the operator an
 * auditable timeline without introducing a second event store.  Only bounded
 * facts are persisted here (counts and stable kinds, and for a booking the
 * service, day, time and status the server returned) -- never retrieved text,
 * prompts, names, phone numbers, or other customer PII.
 */
export const CONVERSATION_ACTIVITY_VERSION = 1 as const

export type ConversationReceiptKind =
  | 'knowledge_used'
  | 'catalog_checked'
  | 'products_presented'
  | 'products_compared'
  | 'stock_checked'
  | 'link_shared'
  | 'slots_checked'
  | 'appointment_booked'
  | 'appointment_cancelled'
  | 'course_enrolled'
  | 'course_waitlisted'
  | 'enrollment_cancelled'
  | 'model_error'

export type ConversationTimelineKind =
  | 'customer_identified'
  | 'handoff_ready'
  | 'operator_reply'
  | 'campaign_sent'
  | 'operator_note'

/**
 * What the booking tool recorded (W7): shown as a card under the reply that
 * booked it. Copied from the server's own result, never from the model.
 */
export interface ConversationBookingReceipt {
  service: string
  /** The day as the customer was told it («جمعه ۱۷ آذر»). */
  date: string
  /** Local clock time, «17:00». */
  time: string
  /** CONFIRMED, PENDING (the owner approves it) or AWAITING_PAYMENT (a deposit holds it). */
  status?: 'CONFIRMED' | 'PENDING' | 'AWAITING_PAYMENT'
  rescheduled?: boolean
}

export interface ConversationReceipt {
  kind: ConversationReceiptKind
  count?: number
  booking?: ConversationBookingReceipt
}

const BOOKING_STATUSES = ['CONFIRMED', 'PENDING', 'AWAITING_PAYMENT'] as const

/** The bounded booking facts from a successful create/reschedule result; null when any is missing. */
export function bookingReceiptFrom(output: unknown): ConversationBookingReceipt | null {
  if (!output || typeof output !== 'object') return null
  const row = output as Record<string, unknown>
  if (typeof row.service !== 'string' || typeof row.dateLabel !== 'string' || typeof row.localTime !== 'string') return null
  const status = BOOKING_STATUSES.find((value) => value === row.status)
  return {
    service: row.service.slice(0, 80),
    date: row.dateLabel.slice(0, 40),
    time: row.localTime.slice(0, 10),
    ...(status ? { status } : {}),
    ...(row.rescheduled === true ? { rescheduled: true } : {}),
  }
}

export interface ConversationTimelineActivity {
  kind: ConversationTimelineKind
  fields?: Array<'name' | 'phone'>
  summaryReady?: boolean
  source?: 'dashboard' | 'telegram_bot' | 'agent'
  /** operator_note only: the note text and who wrote it. Staff-only. */
  note?: string
  author?: string
}

export interface TurnEvidence {
  userMessage: string
  assistantReply: string
  retrievedChunks: Array<{ metadata: unknown }>
}

function uniqueProductCount(chunks: Array<{ metadata: unknown }>): number {
  const ids = new Set<string>()
  for (const chunk of chunks) {
    if (!chunk.metadata || typeof chunk.metadata !== 'object') continue
    const productId = (chunk.metadata as Record<string, unknown>).productId
    if (typeof productId === 'string' && productId) ids.add(productId)
  }
  return ids.size
}

function productCardCount(content: string): number {
  return content.match(/\[\[product:\{[\s\S]*?\}\]\]/g)?.length ?? 0
}

function knowledgeChunkCount(chunks: Array<{ metadata: unknown }>): number {
  // Product chunks are counted separately as catalog_checked; counting them
  // again as knowledge_used produced misleading "12 knowledge sections"
  // labels on turns that used a single policy chunk plus 11 product rows.
  return chunks.filter((chunk) => {
    if (!chunk.metadata || typeof chunk.metadata !== 'object') return true
    return !('productId' in (chunk.metadata as Record<string, unknown>))
  }).length
}

/** Build receipts only from facts that actually happened during the turn. */
export function buildTurnReceipts(
  evidence: TurnEvidence,
  options: { serviceError?: boolean } = {},
): ConversationReceipt[] {
  if (options.serviceError) {
    // The reply is the provider-failure fallback: nothing in it was built
    // from retrieved knowledge or catalog rows, so the turn must not claim
    // "checked N sources". An explicit model_error receipt keeps the UI
    // honest about why the customer saw the technical-apology text.
    return [{ kind: 'model_error' }]
  }
  const receipts: ConversationReceipt[] = []
  const chunkCount = knowledgeChunkCount(evidence.retrievedChunks)
  const catalogCount = uniqueProductCount(evidence.retrievedChunks)
  const cards = productCardCount(evidence.assistantReply)
  const normalizedQuestion = evidence.userMessage.toLocaleLowerCase('fa')
  const normalizedReply = evidence.assistantReply.toLocaleLowerCase('fa')

  if (chunkCount > 0) receipts.push({ kind: 'knowledge_used', count: chunkCount })
  if (catalogCount > 0) receipts.push({ kind: 'catalog_checked', count: catalogCount })

  if (cards > 0) {
    const asksForComparison = /(\u0645\u0642\u0627\u06cc\u0633|\u0641\u0631\u0642|\u06a9\u062f\u0627\u0645|compare|difference|which)/i.test(normalizedQuestion)
    receipts.push({
      kind: asksForComparison && cards > 1 ? 'products_compared' : 'products_presented',
      count: cards,
    })
  }

  if (
    catalogCount > 0 &&
    /(\u0645\u0648\u062c\u0648\u062f|\u0645\u0648\u062c\u0648\u062f\u06cc|\u0627\u0646\u0628\u0627\u0631|stock|available)/i.test(normalizedQuestion) &&
    /(\u0645\u0648\u062c\u0648\u062f|\u0646\u0627\u0645\u0648\u062c\u0648\u062f|stock|available|unavailable|out of stock)/i.test(normalizedReply)
  ) {
    receipts.push({ kind: 'stock_checked' })
  }

  if (/https?:\/\/[^\s)\]]+/i.test(evidence.assistantReply)) {
    receipts.push({ kind: 'link_shared' })
  }

  return receipts
}

export function metadataWithReceipts(
  receipts: ConversationReceipt[],
  base?: Record<string, unknown>,
): Prisma.InputJsonObject | undefined {
  if (receipts.length === 0 && !base) return undefined
  return {
    ...base,
    ...(receipts.length > 0
      ? {
          vigentoReceipts: receipts as unknown as Prisma.InputJsonArray,
          vigentoActivityVersion: CONVERSATION_ACTIVITY_VERSION,
        }
      : {}),
  } as Prisma.InputJsonObject
}

/** Append a centered timeline event to the existing conversation message log. */
export async function recordConversationActivity(
  tx: Pick<Tx, 'message'>,
  conversationId: string,
  activity: ConversationTimelineActivity,
) {
  return tx.message.create({
    data: {
      conversationId,
      role: 'SYSTEM',
      // Human copy is rendered from the stable metadata kind in the viewer.
      content: activity.kind,
      metadata: {
        vigentoActivity: activity as unknown as Prisma.InputJsonObject,
        vigentoActivityVersion: CONVERSATION_ACTIVITY_VERSION,
      },
    },
    select: { id: true, role: true, content: true, createdAt: true, metadata: true },
  })
}
