import type { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { contactPhoneLookupVariants } from '@/lib/phone'

/**
 * Live version of one customer's page: the contact row (its «last activity»
 * moves on every message), its conversations, and the carts and card payments
 * the purchases tab lists. The page and /api/crm/live both call this, so the
 * two strings can never drift into a refresh loop.
 *
 * Returns null when the contact is not in this workspace (or was deleted).
 */
export async function contactPageLiveVersion(workspaceId: string, contactId: string): Promise<string | null> {
  const contact = await prisma.contact.findFirst({
    where: { id: contactId, workspaceId },
    select: { id: true, updatedAt: true, phone: true },
  })
  if (!contact) return null

  const latest = { orderBy: [{ updatedAt: 'desc' as const }, { id: 'desc' as const }], select: { id: true, updatedAt: true } }
  // The page lists the latest 50 conversations; their payments are the ones it can show.
  const conversations = await prisma.conversation.findMany({
    where: { workspaceId, contactId },
    ...latest,
    take: 50,
  })
  const payments: Prisma.CardPaymentWhereInput[] = []
  if (conversations.length) payments.push({ conversationId: { in: conversations.map((row) => row.id) } })
  if (contact.phone) payments.push({ customerPhone: { in: contactPhoneLookupVariants(contact.phone) } })

  const [conversationCount, draft, payment] = await Promise.all([
    prisma.conversation.count({ where: { workspaceId, contactId } }),
    prisma.orderDraft.findFirst({ where: { workspaceId, contactId }, ...latest }).catch(() => null),
    payments.length
      ? prisma.cardPayment.findFirst({ where: { workspaceId, OR: payments }, ...latest }).catch(() => null)
      : Promise.resolve(null),
  ])
  const conversation = conversations[0] ?? null

  const part = (row: { id: string; updatedAt: Date } | null) => (row ? `${row.updatedAt.toISOString()}~${row.id}` : '-')
  return [contact.updatedAt.toISOString(), conversationCount, part(conversation), part(draft), part(payment)].join('|')
}
