import { beforeEach, describe, expect, it, vi } from 'vitest'

const queryRaw = vi.fn()
const findMany = vi.fn()
const captureError = vi.fn()
vi.mock('@/lib/prisma', () => ({ prisma: { $queryRaw: (...args: unknown[]) => queryRaw(...args), conversation: { findMany: (...args: unknown[]) => findMany(...args) } } }))
vi.mock('@/lib/errors/capture', () => ({ captureError: (...args: unknown[]) => captureError(...args) }))

import { conversationsAwaitingOwner } from '@/lib/conversations/awaiting-owner'

/** The SQL text of the last raw query, with its bound values. */
function lastQuery() {
	const [strings, ...values] = queryRaw.mock.calls.at(-1) as [TemplateStringsArray, ...unknown[]]
	return { sql: strings.join('?').replace(/\s+/g, ' '), values }
}

describe('S-HOFF-02: «منتظر شما» clears once the owner answers', () => {
	beforeEach(() => { queryRaw.mockReset(); findMany.mockReset(); captureError.mockReset() })

	it('returns the handed-off chats where the customer spoke last', async () => {
		queryRaw.mockResolvedValue([{ id: 'c1' }, { id: 'c2' }])
		await expect(conversationsAwaitingOwner('ws_1')).resolves.toEqual(['c1', 'c2'])
	})

	it('is scoped to the session workspace and skips deleted and playground chats', async () => {
		queryRaw.mockResolvedValue([])
		await conversationsAwaitingOwner('ws_1')
		const { sql, values } = lastQuery()
		expect(values[0]).toBe('ws_1')
		expect(sql).toContain('c."workspaceId" = ?')
		expect(sql).toContain(`c.status = 'HANDED_OFF'`)
		expect(sql).toContain('c."deletedAt" IS NULL AND NOT c."isPlayground"')
	})

	it('counts only an owner-written message as an answer, not the agent waiting room', async () => {
		queryRaw.mockResolvedValue([])
		await conversationsAwaitingOwner('ws_1')
		const { sql } = lastQuery()
		// An owner reply newer than the customer's last message takes the chat out.
		expect(sql).toContain('NOT EXISTS')
		expect(sql).toContain(`o.role = 'ASSISTANT'`)
		expect(sql).toContain(`(o.metadata ->> 'operator') = 'true'`)
		expect(sql).toMatch(/o\."createdAt" >= COALESCE\(\( SELECT max\(u\."createdAt"\) FROM "Message" u WHERE u\."conversationId" = c\.id AND u\.role = 'USER'/)
		// A bare Instagram reaction is not a new question.
		expect(sql).toContain(`'{vigentoInbound,kind}' IS DISTINCT FROM 'REACTION'`)
	})

	it('when the query fails, logs it and counts every handed-off chat of the workspace', async () => {
		queryRaw.mockImplementation(async () => { throw new Error('db down') })
		findMany.mockResolvedValue([{ id: 'c9' }])
		await expect(conversationsAwaitingOwner('ws_1')).resolves.toEqual(['c9'])
		expect(captureError).toHaveBeenCalledWith('conversations:awaiting-owner', expect.any(Error), { workspaceId: 'ws_1' })
		expect(findMany.mock.calls[0][0].where).toEqual({ workspaceId: 'ws_1', status: 'HANDED_OFF' })
	})
})
