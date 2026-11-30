import type { Prisma } from '@prisma/client'
import type { Tx } from '@/lib/prisma'

export type HandoffContactRequest = {
  id: string
  mode: 'required' | 'optional'
  reason: string
  reply: string
  startedAt: string
  reminded?: boolean
  previewContact?: { name: string | null; phone: string | null }
}

export function readHandoffContact(metadata: unknown): HandoffContactRequest | null {
  const state = (metadata as { handoffContact?: Partial<HandoffContactRequest> } | null)?.handoffContact
  if (!state || (state.mode !== 'required' && state.mode !== 'optional') ||
    typeof state.id !== 'string' || typeof state.reason !== 'string' ||
    typeof state.reply !== 'string' || typeof state.startedAt !== 'string' ||
    !Number.isFinite(Date.parse(state.startedAt))) return null
  return state as HandoffContactRequest
}

export function handoffContactMetadata(
  metadata: Prisma.JsonValue,
  next: HandoffContactRequest | null,
): Prisma.InputJsonObject {
  const current = metadata && typeof metadata === 'object' && !Array.isArray(metadata) ? metadata : {}
  const { handoffContact: previous, ...rest } = current
  void previous
  return next ? { ...rest, handoffContact: next } : rest
}

/** Drop a pending request atomically, e.g. when an operator closes the chat or returns it to the AI. */
export function clearHandoffContact(db: Pick<Tx, '$executeRaw'>, conversationId: string) {
  return db.$executeRaw`
    UPDATE "Conversation" SET metadata = metadata - 'handoffContact'
    WHERE id = ${conversationId} AND metadata IS NOT NULL`
}

/** Compare and update the request under the same row lock as the reply or ownership change. */
export async function lockHandoffContact(
  tx: Tx,
  ids: { conversationId: string; workspaceId: string; agentId: string },
  expected: string | null,
  humanOwned: boolean,
): Promise<{ metadata: Prisma.JsonValue } | null> {
  const [row] = await tx.$queryRaw<Array<{ metadata: Prisma.JsonValue; status: string; handedOff: boolean }>>`
    SELECT metadata, status, "handedOff"
    FROM "Conversation"
    WHERE id = ${ids.conversationId} AND "workspaceId" = ${ids.workspaceId}
      AND "agentId" = ${ids.agentId} AND "deletedAt" IS NULL
    FOR UPDATE
  `
  if (!row || row.status === 'RESOLVED' ||
    (row.handedOff || row.status === 'HANDED_OFF') !== humanOwned ||
    (readHandoffContact(row.metadata)?.id ?? null) !== expected) return null
  return row
}
