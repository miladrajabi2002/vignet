import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { StartChatParams } from '@/lib/ai/chat-types'
import type { HandoffContactRequest } from '@/lib/agent/turn/handoff-contact-state'
import { beginContactHandoff, continueContactHandoff } from '@/lib/agent/turn/handoff-contact'

const mocks = vi.hoisted(() => ({
  findConversation: vi.fn(),
  applyIdentity: vi.fn(),
  persistPrompt: vi.fn(),
  persistHandoff: vi.fn(),
  persistInbound: vi.fn(),
}))
vi.mock('@/lib/prisma', () => ({ prisma: { conversation: { findFirst: mocks.findConversation } } }))
vi.mock('@/lib/ai/customer-identification', async (original) => ({
  ...await original<typeof import('@/lib/ai/customer-identification')>(),
  applyExtractedIdentity: mocks.applyIdentity,
}))
vi.mock('@/lib/agent/turn/persist', () => ({
  persistHandoff: mocks.persistHandoff,
  persistHandoffContactReply: mocks.persistPrompt,
  persistInboundTurnMessage: mocks.persistInbound,
}))

const base: StartChatParams = {
  workspaceId: 'workspace-1',
  channel: 'WEB_WIDGET',
  message: 'اپراتور لطفاً',
  agent: {
    id: 'agent-1', language: 'fa', systemPrompt: '', model: null, temperature: 0.3, maxTokens: 700,
    handoffEnabled: true, handoffKeywords: [], handoffMessage: null, fallbackMessage: null,
    roleTemplate: null, requireCustomerInfo: false, customerInfoPrompt: null,
    productAccessEnabled: false, orderTrackingEnabled: false, promptConfig: null,
  },
}
const input = (message: string, required = true): StartChatParams => ({
  ...base, message, agent: { ...base.agent, promptConfig: { requireHandoffContact: required } as StartChatParams['agent']['promptConfig'] },
})
const context = { reason: 'درخواست اپراتور', replyText: 'درخواستتون رو برای همکارم فرستادم.' }
const phone = '09000000000'
const name = 'نازنین کریمی'
const pending = (mode: 'optional' | 'required'): HandoffContactRequest => ({
  id: 'request-1', mode, reason: context.reason, reply: context.replyText, startedAt: new Date().toISOString(),
})

describe('contact details at operator handoff', () => {
  let stored: { id: string; name: string | null; phone: string | null } | null
  beforeEach(() => {
    vi.resetAllMocks()
    stored = null
    mocks.findConversation.mockImplementation(async () => ({ contact: stored }))
    mocks.applyIdentity.mockImplementation(async ({ extracted }) => {
      stored = { id: 'contact-1', name: extracted.name ?? stored?.name ?? null, phone: extracted.phone ?? stored?.phone ?? null }
      return stored.id
    })
    mocks.persistPrompt.mockResolvedValue({ messageId: 'prompt-1' })
    mocks.persistHandoff.mockResolvedValue({ messageId: 'notice-1', alertId: 'alert-1' })
  })

  it('keeps required transfers pending through split details and then alerts with the saved contact', async () => {
    const first = await beginContactHandoff(input(base.message), 'conv-1', context)
    expect(first.reply).toContain('نام و شمارهٔ تماس')
    expect(mocks.persistHandoff).not.toHaveBeenCalled()
    const request = mocks.persistPrompt.mock.calls[0][0].next
    expect(request.mode).toBe('required')

    const nameTurn = await continueContactHandoff(input(name), 'conv-1', request, false, true)
    expect(nameTurn?.reply).toContain('شمارهٔ تماس')
    expect(nameTurn?.reply).not.toContain('نام و شماره')
    expect(mocks.persistHandoff).not.toHaveBeenCalled()
    const requestAfterName = mocks.persistPrompt.mock.calls[1][0].next

    const completed = await continueContactHandoff(input('٠٩٠٠٠٠٠٠٠٠٠'), 'conv-1', requestAfterName, false, true)
    expect(completed?.reply).toBe(context.replyText)
    expect(stored).toEqual({ id: 'contact-1', name, phone })
    expect(mocks.persistHandoff).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      contactId: 'contact-1', contactName: name, contactPhone: phone,
      contactTransition: { expected: requestAfterName, next: null },
    }))
  })

  it('does not take an incomplete number or an order ID as a callback number', async () => {
    stored = { id: 'contact-1', name, phone: null }
    for (const message of ['شماره‌ام ۰۹۰۰', 'شماره سفارش ۰۹۰۰۰۰۰۰۰۰۰']) {
      const reply = await continueContactHandoff(input(message), 'conv-1', pending('required'), false, true)
      expect(reply?.reply).toContain('شمارهٔ تماس')
    }
    expect(mocks.applyIdentity).not.toHaveBeenCalled()
    expect(mocks.persistHandoff).not.toHaveBeenCalled()
  })

  it('uses existing contact details or a self-introduction given in the request itself', async () => {
    const reply = await beginContactHandoff(
      input('اپراتور لطفاً. اسمم نازنین کریمی هست، شماره‌ام ۰۹۰۰ ۰۰۰ ۰۰۰۰'), 'conv-1', context,
    )
    expect(reply.reply).toBe(context.replyText)
    expect(stored).toEqual({ id: 'contact-1', name, phone })
    expect(mocks.persistHandoff).toHaveBeenCalledOnce()
    expect(mocks.persistPrompt).not.toHaveBeenCalled()
  })

  it('hands over immediately in optional mode and adds details to the same request later', async () => {
    const first = await beginContactHandoff(input(base.message, false), 'conv-1', context)
    expect(first.reply).toContain('اگه پیگیری تلفنی رو ترجیح می‌دید')
    const request = mocks.persistHandoff.mock.calls[0][0].contactTransition.next
    expect(request.mode).toBe('optional')
    const second = await continueContactHandoff(input('نازنین کریمی ۰۹۰۰۰۰۰۰۰۰۰', false), 'conv-1', request, true, true)
    expect(second?.reply).toBe('اطلاعات تماس به درخواستتون اضافه شد.')
    expect(mocks.persistHandoff).toHaveBeenCalledOnce()
    expect(mocks.persistPrompt).toHaveBeenCalledWith(expect.objectContaining({
      expected: request, next: null, contact: { id: 'contact-1', name, phone },
    }))
  })

  it('handles a preference to continue in chat without another contact question', async () => {
    const result = await continueContactHandoff(input('شماره نمی‌دم، لطفاً همین‌جا جواب بدید.', false), 'conv-1', pending('optional'), true, true)
    expect(result?.reply).toBe('حتماً، پیگیری توی همین گفتگو ادامه پیدا می‌کنه.')
    expect(mocks.persistPrompt).toHaveBeenCalledWith(expect.objectContaining({ next: null }))
    expect(mocks.applyIdentity).not.toHaveBeenCalled()
  })

  it('continues to store solicited details silently after the operator replies', async () => {
    const result = await continueContactHandoff(input('نازنین کریمی ۰۹۰۰۰۰۰۰۰۰۰', false), 'conv-1', pending('optional'), true, false)
    expect(result?.reply).toBe('')
    expect(stored).toEqual({ id: 'contact-1', name, phone })
    expect(mocks.persistHandoff).not.toHaveBeenCalled()
    expect(mocks.persistPrompt).not.toHaveBeenCalled()
  })

  it('asks for Direct in public comments and keeps silent requests pending when required', async () => {
    const comment = { ...input(base.message), channel: 'INSTAGRAM' as const,
      inboundMetadata: { vigentoInbound: { channel: 'INSTAGRAM', kind: 'COMMENT' } } }
    const response = await beginContactHandoff(comment, 'conv-1', context)
    expect(response.reply).toContain('دایرکت')
    expect(response.reply).not.toContain('شماره')
    expect(mocks.persistPrompt).toHaveBeenLastCalledWith(expect.objectContaining({ next: null }))

    const silent = await beginContactHandoff(input(''), 'conv-1', context, { silent: true })
    expect(silent.reply).toBe('')
    expect(mocks.persistPrompt).toHaveBeenLastCalledWith(expect.objectContaining({
      next: expect.objectContaining({ mode: 'required' }),
    }))
    expect(mocks.persistHandoff).not.toHaveBeenCalled()
  })

  it('fails the turn before claiming a handoff if writing the contact failed', async () => {
    mocks.applyIdentity.mockRejectedValueOnce(new Error('contact write failed'))
    await expect(continueContactHandoff(input('نازنین کریمی ۰۹۰۰۰۰۰۰۰۰۰'), 'conv-1', pending('required'), false, true))
      .rejects.toThrow('contact write failed')
    expect(mocks.persistHandoff).not.toHaveBeenCalled()
  })

  it('hands over an in-progress request when the agent switches to optional', async () => {
    const result = await continueContactHandoff(input('بله', false), 'conv-1', pending('required'), false, true)
    expect(result?.reply).toContain(context.replyText)
    expect(result?.reply).toContain('اگه پیگیری تلفنی')
    expect(mocks.persistHandoff).toHaveBeenCalledOnce()
  })

  it('uses one contact question even when the custom notice asks for the same details', async () => {
    const text = 'گفتگو به واحد فروش ارجاع شد. لطفاً نام و شمارهٔ تماس خود را بفرستید.'
    const params = input(base.message, false)
    const result = await beginContactHandoff({ ...params, agent: { ...params.agent, handoffMessage: text } }, 'conv-1', {
      ...context, replyText: text,
    })
    expect(result.reply).toContain('گفتگو به واحد فروش ارجاع شد.')
    expect(result.reply.split('نام و شمارهٔ تماس')).toHaveLength(2)
    expect(result.reply).toContain('اگه پیگیری تلفنی رو ترجیح می‌دید')
  })

  it('keeps playground identity in the preview rather than writing a real CRM contact', async () => {
    await beginContactHandoff({ ...input(base.message), playground: true }, 'conv-1', context)
    const request = mocks.persistPrompt.mock.calls[0][0].next
    await continueContactHandoff({ ...input(name), playground: true }, 'conv-1', request, false, true)
    const withName = mocks.persistPrompt.mock.calls[1][0].next
    expect(withName.previewContact).toEqual({ name, phone: null })

    const result = await continueContactHandoff({ ...input(phone), playground: true }, 'conv-1', withName, false, true)
    expect(result?.reply).toBe(context.replyText)
    expect(mocks.applyIdentity).not.toHaveBeenCalled()
    expect(mocks.persistHandoff).toHaveBeenCalledWith(expect.objectContaining({ contactId: null, contactName: name }))
  })
})
