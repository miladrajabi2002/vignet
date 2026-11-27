import { describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  agents: vi.fn(),
  existing: vi.fn(),
  catalog: vi.fn(),
}))

vi.mock('@/lib/prisma', () => ({
  prisma: {
    agent: { findMany: mocks.agents },
    instagramAutomation: { findMany: mocks.existing },
    agentCatalog: { findMany: mocks.catalog },
  },
}))
vi.mock('@/lib/redis', () => ({ getRedis: () => ({}) }))
vi.mock('@/lib/widget/cache', () => ({ invalidateWidgetConfig: vi.fn() }))
vi.mock('@/lib/billing/entitlements', () => ({ checkWorkspaceActive: vi.fn() }))

import { createWorkspaceVigentoContext } from '@/lib/vigento/access'
import { prepareInstagramScenario, verifyUserActionToken } from '@/lib/vigento/user-actions'
import { instagramAutomationCreateSchema } from '@/lib/instagram/automation-schema'

process.env.AUTH_SECRET ||= 'test-secret-for-vigento-user-actions-0123456789'

const context = createWorkspaceVigentoContext({ id: 'user-a', workspaceId: 'workspace-a', platformRole: 'USER', phone: '+989000000000' })

describe('prepare_instagram_scenario', () => {
  it('drafts a comment→DM scenario the scenario form would accept, without writing', async () => {
    mocks.agents.mockResolvedValue([{ id: 'agent-instagram-1', name: 'فروش', channels: [{ id: 'channel-1' }] }])
    mocks.existing.mockResolvedValue([{ id: 'old-1', name: 'قیمت قدیمی', trigger: { keywords: ['قيمت'] } }])
    mocks.catalog.mockResolvedValue([{ product: { id: 'product-0001', name: 'کرم آبرسان' } }])

    const outcome = await prepareInstagramScenario(context, JSON.stringify({
      type: 'COMMENT',
      name: 'کامنت قیمت',
      keywords: ['قیمت', 'چنده', 'قیمت', 'price'],
      matchMode: 'CONTAINS',
      replyMode: 'STATIC',
      messages: ['سلام! قیمت و جزئیات رو براتون فرستادم 🌸'],
      linkButton: { title: 'خرید', url: 'shop.example.com/p/1' },
      productIds: ['product-0001'],
      commentReplies: ['تو دایرکت فرستادم 🌸'],
      followUpMessage: null,
    }), 'fa')

    expect(outcome.proposal).toBeDefined()
    expect(outcome.result).toMatchObject({ readyForOwnerConfirmation: true, changed: false })
    expect(JSON.stringify(outcome.result)).not.toContain(outcome.proposal!.token)
    // «قیمت» collides with the Arabic-yeh spelling in the live scenario.
    expect(outcome.proposal!.warnings.some((w) => w.includes('قیمت قدیمی'))).toBe(true)

    const payload = verifyUserActionToken(outcome.proposal!.token, context)
    expect(payload.kind).toBe('CREATE_IG_SCENARIO')
    if (payload.kind !== 'CREATE_IG_SCENARIO') return
    const scenario = instagramAutomationCreateSchema.parse(payload.scenario)
    expect(scenario.trigger.keywords).toEqual(['قیمت', 'چنده', 'price'])
    expect(scenario.action.dmOnComment).toBe(true)
    expect(scenario.action.commentAckEnabled).toBe(true)
    expect(scenario.action.messages).toEqual([
      { type: 'QUICK_REPLY', text: 'سلام! قیمت و جزئیات رو براتون فرستادم 🌸', buttons: [{ title: 'خرید', url: 'https://shop.example.com/p/1' }], buttonType: 'button' },
      { type: 'PRODUCT', productId: 'product-0001' },
    ])
  })

  it('asks which agent when several have Instagram', async () => {
    mocks.agents.mockResolvedValue([
      { id: 'agent-instagram-1', name: 'الف', channels: [{ id: 'c1' }] },
      { id: 'agent-instagram-2', name: 'ب', channels: [{ id: 'c2' }] },
    ])
    const outcome = await prepareInstagramScenario(context, JSON.stringify({ type: 'DIRECT_MESSAGE', name: 'سلام', keywords: ['سلام'], matchMode: 'CONTAINS', replyMode: 'STATIC', messages: ['سلام!'] }), 'fa')
    expect(outcome.proposal).toBeUndefined()
    expect(outcome.result).toMatchObject({ error: 'AGENT_REQUIRED' })
  })

  it('matches the form: a public comment reply is a random text reply, without DM extras', async () => {
    mocks.agents.mockResolvedValue([{ id: 'agent-instagram-1', name: 'فروش', channels: [{ id: 'channel-1' }] }])
    mocks.existing.mockResolvedValue([])
    const outcome = await prepareInstagramScenario(context, JSON.stringify({
      type: 'COMMENT', name: 'تشکر', keywords: ['عالی'], matchMode: 'CONTAINS', replyMode: 'STATIC',
      messages: ['ممنون 🌸', 'لطف دارید 💛'], sendInDirect: false, commentReplies: ['تو دایرکت'],
    }), 'fa')
    const payload = verifyUserActionToken(outcome.proposal!.token, context)
    if (payload.kind !== 'CREATE_IG_SCENARIO') throw new Error('kind')
    expect(payload.scenario.action).toMatchObject({ replyMode: 'MULTI_MESSAGE', dmOnComment: false, replyText: '', commentAckEnabled: false, commentAckTexts: [] })
    expect(payload.scenario.action.messages).toEqual([{ type: 'TEXT', text: 'ممنون 🌸' }, { type: 'TEXT', text: 'لطف دارید 💛' }])
  })

  it('refuses shapes the form cannot save instead of reshaping them', async () => {
    mocks.agents.mockResolvedValue([{ id: 'agent-instagram-1', name: 'فروش', channels: [{ id: 'channel-1' }] }])
    mocks.existing.mockResolvedValue([])
    const draft = (extra: Record<string, unknown>) => prepareInstagramScenario(context, JSON.stringify({
      type: 'DIRECT_MESSAGE', name: 'سلام', keywords: ['k'], matchMode: 'CONTAINS', replyMode: 'STATIC', messages: ['سلام'], ...extra,
    }), 'fa')
    expect((await draft({ type: 'COMMENT', replyMode: 'AI', messages: [] })).result).toMatchObject({ error: 'AI_NOT_AVAILABLE_FOR_COMMENTS' })
    expect((await draft({ messages: [], linkButton: { title: 'خرید', url: 'https://a.example.com' }, productIds: ['product-0001'] })).result).toMatchObject({ error: 'BUTTON_NEEDS_MESSAGE_TEXT' })
    expect((await draft({ messages: ['ا'.repeat(700)], linkButton: { title: 'خرید', url: 'https://a.example.com' } })).result).toMatchObject({ error: 'BUTTON_MESSAGE_TOO_LONG' })
  })
})
