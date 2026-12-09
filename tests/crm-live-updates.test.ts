import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  getCurrentUser: vi.fn(),
  conversationFindFirst: vi.fn(),
  conversationCount: vi.fn(),
  contactFindFirst: vi.fn(),
  contactCount: vi.fn(),
  messageFindFirst: vi.fn(),
  insightFindFirst: vi.fn(),
  conversationFindMany: vi.fn(),
  draftFindFirst: vi.fn(),
  paymentFindFirst: vi.fn(),
}))

vi.mock('@/lib/session', () => ({ getCurrentUser: mocks.getCurrentUser }))
vi.mock('@/lib/prisma', () => ({
  prisma: {
    conversation: { findFirst: mocks.conversationFindFirst, findMany: mocks.conversationFindMany, count: mocks.conversationCount },
    contact: { findFirst: mocks.contactFindFirst, count: mocks.contactCount },
    message: { findFirst: mocks.messageFindFirst },
    conversationSalesInsight: { findFirst: mocks.insightFindFirst },
    orderDraft: { findFirst: mocks.draftFindFirst },
    cardPayment: { findFirst: mocks.paymentFindFirst },
  },
}))
vi.mock('@/lib/conversations/typing', () => ({
  readWorkspaceCustomerTyping: vi.fn(async () => ['conversation-9']),
  readTyping: vi.fn(async () => ({ agent: true, customer: false, operator: false })),
}))
vi.mock('@/lib/widget/config', () => ({
  stripProductTokens: (value: string) => value,
}))

import { GET as getLiveVersion } from '@/app/api/crm/live/route'
import { GET as getConversationMessages } from '@/app/api/conversations/[conversationId]/messages/route'

describe('GET /api/crm/live', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.getCurrentUser.mockResolvedValue({ workspaceId: 'workspace-1' })
    mocks.conversationCount.mockResolvedValue(2)
    mocks.contactCount.mockResolvedValue(2)
  })

  it('keeps the change detector authenticated and workspace-scoped', async () => {
    mocks.getCurrentUser.mockResolvedValue(null)

    const response = await getLiveVersion(
      new Request('http://localhost/api/crm/live?resource=conversations'),
    )

    expect(response.status).toBe(401)
    expect(mocks.conversationFindFirst).not.toHaveBeenCalled()
  })

  it('returns a stable latest-conversation version without list data', async () => {
    const updatedAt = new Date('2026-07-18T10:00:00.000Z')
    const profileUpdatedAt = new Date('2026-07-18T10:00:02.000Z')
    mocks.conversationFindFirst.mockResolvedValue({
      id: 'conversation-2',
      updatedAt,
    })
    mocks.contactFindFirst.mockResolvedValue({ id: 'contact-2', updatedAt: profileUpdatedAt })

    const response = await getLiveVersion(
      new Request('http://localhost/api/crm/live?resource=conversations'),
    )

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({
      version:
        '2|2026-07-18T10:00:00.000Z|conversation-2|2026-07-18T10:00:02.000Z|contact-2|no-insight',
      // Web visitors typing right now, for the «در حال نوشتن…» rows.
      typing: ['conversation-9'],
    })
    expect(response.headers.get('Cache-Control')).toContain('no-store')
    expect(mocks.conversationFindFirst).toHaveBeenCalledWith({
      where: { workspaceId: 'workspace-1' },
      orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
      select: { id: true, updatedAt: true },
    })
  })

  it('changes the conversation version when async profile enrichment completes', async () => {
    const updatedAt = new Date('2026-07-18T10:00:00.000Z')
    mocks.conversationFindFirst.mockResolvedValue({ id: 'conversation-2', updatedAt })
    mocks.contactFindFirst
      .mockResolvedValueOnce({ id: 'contact-2', updatedAt })
      .mockResolvedValueOnce({ id: 'contact-2', updatedAt: new Date('2026-07-18T10:00:03.000Z') })

    const first = await getLiveVersion(
      new Request('http://localhost/api/crm/live?resource=conversations'),
    )
    const second = await getLiveVersion(
      new Request('http://localhost/api/crm/live?resource=conversations'),
    )

    expect((await first.json()).version).not.toBe((await second.json()).version)
  })

  it('changes both list versions when a buyer score is re-analysed', async () => {
    const updatedAt = new Date('2026-07-18T10:00:00.000Z')
    mocks.conversationFindFirst.mockResolvedValue({ id: 'conversation-2', updatedAt })
    mocks.contactFindFirst.mockResolvedValue({ id: 'contact-2', updatedAt })
    mocks.insightFindFirst
      .mockResolvedValueOnce({ id: 'insight-1', updatedAt })
      .mockResolvedValueOnce({ id: 'insight-1', updatedAt: new Date('2026-07-18T10:00:05.000Z') })
      .mockResolvedValueOnce({ id: 'insight-1', updatedAt })
      .mockResolvedValueOnce({ id: 'insight-1', updatedAt: new Date('2026-07-18T10:00:05.000Z') })

    for (const resource of ['conversations', 'contacts']) {
      const first = await getLiveVersion(new Request(`http://localhost/api/crm/live?resource=${resource}`))
      const second = await getLiveVersion(new Request(`http://localhost/api/crm/live?resource=${resource}`))
      expect((await first.json()).version).not.toBe((await second.json()).version)
    }
    expect(mocks.insightFindFirst).toHaveBeenCalledWith({
      where: { workspaceId: 'workspace-1' },
      orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
      select: { id: true, updatedAt: true },
    })
  })

  it('watches one customer page: 404 outside the workspace, a version inside it', async () => {
    mocks.contactFindFirst.mockResolvedValueOnce(null)
    const missing = await getLiveVersion(new Request('http://localhost/api/crm/live?resource=contact&id=contact-x'))
    expect(missing.status).toBe(404)
    expect(mocks.contactFindFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'contact-x', workspaceId: 'workspace-1' } }))

    const noId = await getLiveVersion(new Request('http://localhost/api/crm/live?resource=contact'))
    expect(noId.status).toBe(404)

    const updatedAt = new Date('2026-07-18T10:00:00.000Z')
    mocks.contactFindFirst.mockResolvedValue({ id: 'contact-2', updatedAt, phone: null })
    mocks.conversationFindMany.mockResolvedValue([{ id: 'conversation-2', updatedAt }])
    mocks.conversationCount.mockResolvedValue(1)
    mocks.draftFindFirst.mockResolvedValue(null)
    mocks.paymentFindFirst
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ id: 'payment-1', updatedAt })

    const before = await getLiveVersion(new Request('http://localhost/api/crm/live?resource=contact&id=contact-2'))
    const after = await getLiveVersion(new Request('http://localhost/api/crm/live?resource=contact&id=contact-2'))
    expect(before.status).toBe(200)
    // A payment for this customer's chat moves the version.
    expect((await before.json()).version).not.toBe((await after.json()).version)
    expect(mocks.paymentFindFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: { workspaceId: 'workspace-1', OR: [{ conversationId: { in: ['conversation-2'] } }] },
    }))
  })

  it('uses the same workspace boundary for customer arrivals', async () => {
    mocks.contactFindFirst.mockResolvedValue(null)

    const response = await getLiveVersion(
      new Request('http://localhost/api/crm/live?resource=contacts'),
    )

    expect(await response.json()).toEqual({ version: '2|empty|empty|no-insight' })
    expect(mocks.contactFindFirst).toHaveBeenCalledWith({
      where: { workspaceId: 'workspace-1' },
      orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
      select: { id: true, updatedAt: true },
    })
  })
})

describe('GET /api/conversations/:id/messages live cursor', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.getCurrentUser.mockResolvedValue({ workspaceId: 'workspace-1' })
  })

  it('uses createdAt and id together so same-timestamp messages are not skipped', async () => {
    const cursorTime = new Date('2026-07-18T10:00:00.000Z')
    mocks.messageFindFirst.mockResolvedValue({
      id: 'message-a',
      createdAt: cursorTime,
    })
    mocks.conversationFindFirst.mockResolvedValue({
      id: 'conversation-1',
      messages: [
        {
          id: 'message-b',
          role: 'USER',
          content: 'new message',
          createdAt: cursorTime,
          contentType: 'TEXT',
          metadata: null,
        },
      ],
    })

    const response = await getConversationMessages(
      new Request(
        'http://localhost/api/conversations/conversation-1/messages?since=message-a',
      ),
      { params: Promise.resolve({ conversationId: 'conversation-1' }) },
    )

    expect(response.status).toBe(200)
    expect(mocks.messageFindFirst).toHaveBeenCalledWith({
      where: {
        id: 'message-a',
        conversationId: 'conversation-1',
        conversation: { workspaceId: 'workspace-1' },
      },
      select: { id: true, createdAt: true },
    })
    expect(mocks.conversationFindFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'conversation-1', workspaceId: 'workspace-1' },
        select: expect.objectContaining({
          messages: expect.objectContaining({
            orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
            where: {
              OR: [
                { createdAt: { gt: cursorTime } },
                { createdAt: cursorTime, id: { gt: 'message-a' } },
              ],
            },
          }),
        }),
      }),
    )
    expect(await response.json()).toEqual({
      messages: [
        expect.objectContaining({
          id: 'message-b',
          createdAt: '2026-07-18T10:00:00.000Z',
        }),
      ],
      // No read receipt stored on this conversation yet.
      customerSeenAt: null,
      // Real typing state from the server (the operator's own is left out).
      typing: { agent: true, customer: false },
    })
  })
})
