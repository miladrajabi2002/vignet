import { cache } from 'react'
import { captureError } from '@/lib/errors/capture'
import { prisma } from '@/lib/prisma'

/*
 * «منتظر شما»: a chat a person owns (status HANDED_OFF, the agent stays out)
 * where the customer spoke last. Once the owner answers, the chat is still
 * theirs but the turn is the customer's, so it leaves «منتظر شما» and its
 * counts until the customer writes again (S-HOFF-02).
 *
 * An owner's answer is an ASSISTANT message with `metadata.operator = true`
 * (the reply route, or a card-payment request sent from the thread). The
 * agent's waiting-room messages on a handed-off chat carry no such mark, so
 * they never count as an answer. A bare Instagram reaction from the customer
 * is not a new question.
 *
 * Raw SQL, so the soft-delete and playground filters that lib/prisma adds to
 * ordinary reads are written out here. If it fails, every handed-off chat
 * counts as waiting: a badge that over-counts beats one that hides work.
 * Cached per request: the layout, the page and the inbox all ask.
 */
const MAX_IDS = 2000

export const conversationsAwaitingOwner = cache(async (workspaceId: string): Promise<string[]> => {
	try {
		const rows = await prisma.$queryRaw<Array<{ id: string }>>`
			SELECT c.id
			FROM "Conversation" c
			WHERE c."workspaceId" = ${workspaceId}
			  AND c.status = 'HANDED_OFF'
			  AND c."deletedAt" IS NULL AND NOT c."isPlayground"
			  AND NOT EXISTS (
			    SELECT 1 FROM "Message" o
			    WHERE o."conversationId" = c.id
			      AND o.role = 'ASSISTANT'
			      AND (o.metadata ->> 'operator') = 'true'
			      AND o."createdAt" >= COALESCE((
			        SELECT max(u."createdAt") FROM "Message" u
			        WHERE u."conversationId" = c.id AND u.role = 'USER'
			          AND (u.metadata #>> '{vigentoInbound,channel}' IS DISTINCT FROM 'INSTAGRAM'
			            OR u.metadata #>> '{vigentoInbound,kind}' IS DISTINCT FROM 'REACTION')
			      ), '-infinity'::timestamp)
			  )
			ORDER BY c."lastMessageAt" ASC NULLS FIRST
			LIMIT ${MAX_IDS}`
		return rows.map((row) => row.id)
	} catch (error) {
		captureError('conversations:awaiting-owner', error, { workspaceId })
		const rows = await prisma.conversation.findMany({
			where: { workspaceId, status: 'HANDED_OFF' },
			orderBy: { lastMessageAt: 'asc' },
			take: MAX_IDS,
			select: { id: true },
		})
		return rows.map((row) => row.id)
	}
})
