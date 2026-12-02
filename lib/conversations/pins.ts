import { prisma } from '@/lib/prisma'

/*
 * Pinned conversations («سنجاق‌شده») sit above the rest of the inbox.
 * `Conversation.pinnedAt` is read with raw SQL so this module works with any
 * generated client; before the column's migration has run it simply finds
 * nothing.
 */
const MAX_PINNED = 30

export async function pinnedConversationIds(workspaceId: string): Promise<string[]> {
	try {
		const rows = await prisma.$queryRaw<Array<{ id: string }>>`
			SELECT id FROM "Conversation"
			WHERE "workspaceId" = ${workspaceId} AND "pinnedAt" IS NOT NULL AND "deletedAt" IS NULL AND NOT "isPlayground"
			ORDER BY "pinnedAt" DESC
			LIMIT ${MAX_PINNED}`
		return rows.map((row) => row.id)
	} catch {
		return []
	}
}

export async function isConversationPinned(conversationId: string): Promise<boolean> {
	try {
		const rows = await prisma.$queryRaw<Array<{ pinned: boolean }>>`
			SELECT ("pinnedAt" IS NOT NULL) AS pinned FROM "Conversation" WHERE id = ${conversationId} LIMIT 1`
		return Boolean(rows[0]?.pinned)
	} catch {
		return false
	}
}
