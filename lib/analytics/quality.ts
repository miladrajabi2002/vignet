import { prisma } from '@/lib/prisma'
import { DISSATISFIED_BELOW } from '@/lib/ai/turn-signal'

export type QualityWeek = { total: number; clean: number; pct: number | null; scored: number }

/**
 * C-6: one number to follow every week. Of the real conversations that began
 * in a week and got an agent reply, the share that ended without needing the
 * owner (never handed over) and without the customer leaving unhappy.
 */
async function week(workspaceId: string, from: Date, to: Date): Promise<QualityWeek> {
  const rows = await prisma.$queryRaw<{ total: bigint; clean: bigint; scored: bigint }[]>`
    SELECT count(*) AS total,
           count(*) FILTER (WHERE EXISTS (SELECT 1 FROM "ConversationSalesInsight" s2 WHERE s2."conversationId" = c.id AND s2.satisfaction IS NOT NULL)) AS scored,
           count(*) FILTER (
             WHERE NOT c."handedOff" AND c.status <> 'HANDED_OFF'
               AND NOT EXISTS (SELECT 1 FROM "HandoffAlert" h WHERE h."conversationId" = c.id)
               AND NOT EXISTS (
                 SELECT 1 FROM "ConversationSalesInsight" s
                 WHERE s."conversationId" = c.id AND s.satisfaction IS NOT NULL AND s.satisfaction < ${DISSATISFIED_BELOW}
               )
           ) AS clean
    FROM "Conversation" c
    WHERE c."workspaceId" = ${workspaceId} AND c."isPlayground" = false AND c."deletedAt" IS NULL
      AND c."createdAt" >= ${from} AND c."createdAt" < ${to}
      AND EXISTS (SELECT 1 FROM "Message" m WHERE m."conversationId" = c.id AND m.role = 'ASSISTANT')`
  const total = Number(rows[0]?.total ?? 0)
  const clean = Number(rows[0]?.clean ?? 0)
  return { total, clean, pct: total > 0 ? Math.round((clean / total) * 100) : null, scored: Number(rows[0]?.scored ?? 0) }
}

/** The chosen period against the one before it (OV-D2: 7, 30 or 90 days; 7 by default). */
export async function weeklyQuality(workspaceId: string, days = 7): Promise<{ current: QualityWeek; previous: QualityWeek }> {
  const now = new Date()
  const weekAgo = new Date(now.getTime() - days * 86_400_000)
  const twoWeeksAgo = new Date(now.getTime() - days * 2 * 86_400_000)
  const [current, previous] = await Promise.all([week(workspaceId, weekAgo, now), week(workspaceId, twoWeeksAgo, weekAgo)])
  return { current, previous }
}
