import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => {
  const tx = {
    contact: {
      findMany: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
    },
    conversation: { findFirst: vi.fn(), updateMany: vi.fn(), update: vi.fn() },
    appointment: { updateMany: vi.fn() },
    storeOrder: { updateMany: vi.fn() },
    instagramFollowGate: { updateMany: vi.fn() },
    orderDraft: { updateMany: vi.fn() },
    courseEnrollment: { updateMany: vi.fn() },
    restockAlert: { updateMany: vi.fn() },
    skillFinding: { updateMany: vi.fn() },
    contactManualOrder: { updateMany: vi.fn() },
    campaignRecipient: {
      findMany: vi.fn(),
      findFirst: vi.fn(),
      delete: vi.fn(),
      update: vi.fn(),
    },
  }
  class WorkspaceResourceLimitError extends Error {
    constructor(
      public readonly resource: string,
      public readonly limit: number,
    ) {
      super('CUSTOMER_LIMIT')
      this.name = 'WorkspaceResourceLimitError'
    }
  }
  return {
    tx,
    withLocks: vi.fn(),
    getLimit: vi.fn(),
    assertCapacity: vi.fn(),
    WorkspaceResourceLimitError,
  }
})

vi.mock('@/lib/crm/contact-identity-lock', () => ({
  withContactIdentityLocks: mocks.withLocks,
}))

// The plan's customer cap is resolved before the identity lock; keep these
// merge tests off the real database.
vi.mock('@/lib/billing/entitlements', () => ({
  getWorkspaceResourceLimit: mocks.getLimit,
  assertWorkspaceResourceCapacity: mocks.assertCapacity,
  WorkspaceResourceLimitError: mocks.WorkspaceResourceLimitError,
}))

import { applyContactIdentity, resolveInboundContact } from '@/lib/crm/contact-identity'

function contact(id: string, createdAt: string, phone: string, extra: Record<string, unknown> = {}) {
  return {
    id,
    name: null,
    phone,
    tags: [],
    stage: 'lead',
    notes: null,
    metadata: null,
    createdAt: new Date(createdAt),
    lastActivityAt: null,
    telegramId: null,
    whatsappId: null,
    instagramId: null,
    rubikaId: null,
    baleId: null,
    telegramUsername: null,
    telegramAvatarUrl: null,
    baleUsername: null,
    baleAvatarUrl: null,
    rubikaUsername: null,
    rubikaAvatarUrl: null,
    whatsappName: null,
    whatsappAvatarUrl: null,
    instagramUsername: null,
    instagramAvatarUrl: null,
    marketingOptIn: false,
    marketingOptInAt: null,
    marketingOptOutAt: null,
    ...extra,
  }
}

describe('cross-channel contact identity merge', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.withLocks.mockImplementation(async (_workspaceId, _identities, operation) => operation(mocks.tx))
    mocks.getLimit.mockResolvedValue({ plan: 'PRO', limit: 1000 })
    mocks.assertCapacity.mockResolvedValue(undefined)
    mocks.tx.campaignRecipient.findMany.mockResolvedValue([])
    mocks.tx.conversation.updateMany.mockResolvedValue({ count: 1 })
    mocks.tx.appointment.updateMany.mockResolvedValue({ count: 0 })
    mocks.tx.storeOrder.updateMany.mockResolvedValue({ count: 0 })
    mocks.tx.instagramFollowGate.updateMany.mockResolvedValue({ count: 0 })
    mocks.tx.orderDraft.updateMany.mockResolvedValue({ count: 0 })
    mocks.tx.courseEnrollment.updateMany.mockResolvedValue({ count: 0 })
    mocks.tx.restockAlert.updateMany.mockResolvedValue({ count: 0 })
    mocks.tx.skillFinding.updateMany.mockResolvedValue({ count: 0 })
    mocks.tx.contactManualOrder.updateMany.mockResolvedValue({ count: 0 })
    mocks.tx.contact.update.mockResolvedValue({})
    mocks.tx.contact.updateMany.mockResolvedValue({ count: 1 })
  })

  it('merges legacy phone spellings and moves conversations to the oldest contact', async () => {
    const oldest = contact('contact-old', '2026-01-01T00:00:00.000Z', '09128352271', {
      telegramId: 'telegram-1',
    })
    const newest = contact('contact-new', '2026-02-01T00:00:00.000Z', '989128352271', {
      whatsappId: '989128352271',
    })
    const merged = { ...oldest, phone: '09128352271', whatsappId: '989128352271' }

    mocks.tx.contact.findMany
      .mockResolvedValueOnce([{ id: oldest.id }, { id: newest.id }])
      .mockResolvedValueOnce([oldest, newest])
      .mockResolvedValueOnce([merged])

    const id = await resolveInboundContact({
      workspaceId: 'workspace-1',
      channel: 'WHATSAPP',
      senderId: '989128352271',
      senderPhone: '+989128352271',
      senderName: 'Ali',
    })

    expect(id).toBe('contact-old')
    expect(mocks.withLocks).toHaveBeenCalledWith(
      'workspace-1',
      ['WHATSAPP:989128352271', 'phone:09128352271'],
      expect.any(Function),
    )
    expect(mocks.tx.conversation.updateMany).toHaveBeenCalledWith({
      where: { contactId: 'contact-new' },
      data: { contactId: 'contact-old' },
    })
    // Carts, course places and restock requests follow the customer too;
    // left on the trashed duplicate they dropped out of the buyer score.
    for (const model of ['orderDraft', 'courseEnrollment', 'restockAlert', 'skillFinding'] as const) {
      expect(mocks.tx[model].updateMany).toHaveBeenCalledWith({
        where: { contactId: 'contact-new' },
        data: { contactId: 'contact-old' },
      })
    }
    expect(mocks.tx.contact.updateMany).toHaveBeenCalledWith({
      where: { id: { in: ['contact-new'] } },
      data: { deletedAt: expect.any(Date) },
    })
    expect(mocks.tx.contact.update).toHaveBeenLastCalledWith(expect.objectContaining({
      where: { id: 'contact-old' },
      data: expect.objectContaining({
        phone: '09128352271',
        whatsappId: '989128352271',
      }),
    }))
  })

  it('treats canonical phone as primary even when a channel account id changed', async () => {
    const oldest = contact('contact-old', '2026-01-01T00:00:00.000Z', '09128352271', {
      telegramId: 'telegram-old',
    })
    const newest = contact('contact-new', '2026-02-01T00:00:00.000Z', '+989128352271', {
      telegramId: 'telegram-new',
    })
    const merged = { ...oldest, phone: '09128352271', telegramId: 'telegram-new' }

    mocks.tx.contact.findMany
      .mockResolvedValueOnce([{ id: oldest.id }, { id: newest.id }])
      .mockResolvedValueOnce([oldest, newest])
      .mockResolvedValueOnce([merged])

    const id = await resolveInboundContact({
      workspaceId: 'workspace-1',
      channel: 'TELEGRAM',
      senderId: 'telegram-new',
      senderPhone: '09128352271',
    })

    expect(id).toBe('contact-old')
    expect(mocks.tx.conversation.updateMany).toHaveBeenCalledWith({
      where: { contactId: 'contact-new' },
      data: { contactId: 'contact-old' },
    })
    expect(mocks.tx.contact.update).toHaveBeenLastCalledWith(expect.objectContaining({
      where: { id: 'contact-old' },
      data: expect.objectContaining({ telegramId: 'telegram-new', phone: '09128352271' }),
    }))
  })

  it('files a sender known only by a profile name as audience, outside the customer cap', async () => {
    // An Instagram commenter who ran a scenario: a display name, nothing else.
    mocks.tx.contact.findMany.mockResolvedValueOnce([])
    mocks.tx.contact.create.mockResolvedValue({ id: 'contact-ig' })

    const id = await resolveInboundContact({
      workspaceId: 'workspace-1',
      channel: 'INSTAGRAM',
      senderId: 'ig-commenter',
      senderName: 'Sara',
      senderUsername: 'sara.shop',
    })

    expect(id).toBe('contact-ig')
    expect(mocks.assertCapacity).not.toHaveBeenCalled()
    expect(mocks.tx.contact.create.mock.calls[0][0].data).toMatchObject({ name: 'Sara', identifiedAt: null })
  })

  it('files a sender with a phone as a customer, or as audience once the plan cap is reached', async () => {
    mocks.tx.contact.findMany.mockResolvedValueOnce([])
    mocks.tx.contact.create.mockResolvedValue({ id: 'contact-wa' })
    await resolveInboundContact({
      workspaceId: 'workspace-1',
      channel: 'WHATSAPP',
      senderId: '989128352271',
      senderName: 'Sara',
      senderPhone: '989128352271',
    })
    expect(mocks.tx.contact.create.mock.calls[0][0].data.identifiedAt).toBeInstanceOf(Date)

    mocks.getLimit.mockResolvedValue({ plan: 'TRIAL', limit: 50 })
    mocks.assertCapacity.mockRejectedValue(new mocks.WorkspaceResourceLimitError('customers', 50))
    mocks.tx.contact.findMany.mockResolvedValueOnce([])
    const id = await resolveInboundContact({
      workspaceId: 'workspace-1',
      channel: 'WHATSAPP',
      senderId: '989128352272',
      senderName: 'Reza',
      senderPhone: '989128352272',
    })
    expect(id).toBe('contact-wa')
    expect(mocks.assertCapacity).toHaveBeenCalledWith(mocks.tx, 'workspace-1', 'customers', 50)
    expect(mocks.tx.contact.create.mock.calls[1][0].data.identifiedAt).toBeNull()
  })

  it('never creates a customer for a sender with no name and no valid phone', async () => {
    // An Instagram DM: only a sender id and a handle.
    mocks.tx.contact.findMany.mockResolvedValueOnce([])

    const id = await resolveInboundContact({
      workspaceId: 'workspace-1',
      channel: 'INSTAGRAM',
      senderId: 'ig-brand-new',
      senderName: 'None',
      senderUsername: 'someone',
    })

    expect(id).toBeNull()
    expect(mocks.assertCapacity).not.toHaveBeenCalled()
    expect(mocks.tx.contact.create).not.toHaveBeenCalled()
  })
})

describe('applyContactIdentity', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('never creates a customer with no name and no valid phone', async () => {
    // An anonymous web visitor: no contact yet, nothing usable extracted.
    const result = await applyContactIdentity({
      workspaceId: 'workspace-1',
      conversationId: 'conv-1',
      contactId: null,
      name: '  ',
      phone: 'not-a-phone',
    })

    expect(result).toBeNull()
    expect(mocks.withLocks).not.toHaveBeenCalled()
    expect(mocks.tx.contact.create).not.toHaveBeenCalled()
    expect(mocks.tx.conversation.update).not.toHaveBeenCalled()
  })

  it('leaves an existing contact untouched when there is nothing to apply', async () => {
    const result = await applyContactIdentity({
      workspaceId: 'workspace-1',
      conversationId: 'conv-1',
      contactId: 'contact-1',
      name: null,
      phone: null,
    })

    expect(result).toBe('contact-1')
    expect(mocks.tx.contact.update).not.toHaveBeenCalled()
  })

  describe('with an identity to apply', () => {
    beforeEach(() => {
      mocks.withLocks.mockImplementation(async (_workspaceId, _identities, operation) => operation(mocks.tx))
      mocks.getLimit.mockResolvedValue({ plan: 'PRO', limit: 1000 })
      mocks.assertCapacity.mockResolvedValue(undefined)
      mocks.tx.contact.update.mockResolvedValue({})
      mocks.tx.conversation.update.mockResolvedValue({})
      mocks.tx.conversation.findFirst.mockResolvedValue(null)
      for (const model of ['orderDraft', 'courseEnrollment', 'restockAlert'] as const) {
        mocks.tx[model].updateMany.mockResolvedValue({ count: 0 })
      }
    })

    it('links what the chat filed before the customer was known', async () => {
      // A web visitor opened a cart, then gave a phone: the cart was created
      // with no customer and stayed orphaned (3 paid orders in production).
      mocks.tx.contact.findMany.mockResolvedValueOnce([])
      mocks.tx.contact.create.mockResolvedValue({ id: 'contact-new' })

      const result = await applyContactIdentity({
        workspaceId: 'workspace-1',
        conversationId: 'conv-1',
        contactId: null,
        name: null,
        phone: '09128352271',
      })

      expect(result).toBe('contact-new')
      // Gave a phone: a customer.
      expect(mocks.tx.contact.create.mock.calls[0][0].data.identifiedAt).toBeInstanceOf(Date)
      expect(mocks.tx.conversation.update).toHaveBeenCalledWith({
        where: { id: 'conv-1' },
        data: { contactId: 'contact-new' },
      })
      for (const model of ['orderDraft', 'courseEnrollment', 'restockAlert'] as const) {
        expect(mocks.tx[model].updateMany).toHaveBeenCalledWith({
          where: { conversationId: 'conv-1', contactId: null },
          data: { contactId: 'contact-new' },
        })
      }
    })

    it('fills an empty name but never replaces one already on the profile', async () => {
      const named = contact('contact-1', '2026-01-01T00:00:00.000Z', '09128352271', { name: 'سارا' })
      mocks.tx.contact.findMany
        .mockResolvedValueOnce([{ id: named.id }])
        .mockResolvedValueOnce([named])

      await applyContactIdentity({
        workspaceId: 'workspace-1',
        conversationId: 'conv-1',
        contactId: 'contact-1',
        name: 'علی رضایی',
        phone: null,
      })
      expect(mocks.tx.contact.update.mock.calls.at(-1)?.[0].data).not.toHaveProperty('name')

      // An Instagram follower (audience) who now gives a name becomes a customer.
      expect(mocks.tx.contact.update.mock.calls.at(-1)?.[0].data.identifiedAt).toBeInstanceOf(Date)

      // «None» is a channel placeholder, not a name: it is filled.
      const placeholder = { ...named, name: 'None' }
      mocks.tx.contact.findMany
        .mockResolvedValueOnce([{ id: placeholder.id }])
        .mockResolvedValueOnce([placeholder])

      await applyContactIdentity({
        workspaceId: 'workspace-1',
        conversationId: 'conv-1',
        contactId: 'contact-1',
        name: 'علی رضایی',
        phone: null,
      })
      expect(mocks.tx.contact.update.mock.calls.at(-1)?.[0].data).toMatchObject({ name: 'علی رضایی' })
    })
  })
})
