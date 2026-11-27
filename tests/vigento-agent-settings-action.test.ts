import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ findFirst: vi.fn(), update: vi.fn(), invalidate: vi.fn() }))

vi.mock('@/lib/prisma', () => ({ prisma: { agent: { findFirst: mocks.findFirst, update: mocks.update } } }))
vi.mock('@/lib/redis', () => ({ getRedis: () => ({ set: async () => 'OK', del: async () => 1 }) }))
vi.mock('@/lib/widget/cache', () => ({ invalidateWidgetConfig: mocks.invalidate }))
vi.mock('@/lib/billing/entitlements', () => ({ checkWorkspaceActive: vi.fn() }))

import { createWorkspaceVigentoContext } from '@/lib/vigento/access'
import { createToken, executeUserAction } from '@/lib/vigento/user-actions'
import { AGENT_MAX_RESPONSE_TOKENS, AGENT_RESPONSE_TEMPERATURE } from '@/lib/ai/agent-runtime'
import { promptConfigSchema } from '@/lib/validations/agent'

process.env.AUTH_SECRET ||= 'test-secret-for-vigento-user-actions-0123456789'

const context = createWorkspaceVigentoContext({ id: 'user-a', workspaceId: 'workspace-a', platformRole: 'USER', phone: '+989000000000' })
const base = { kind: 'UPDATE_AGENT' as const, agentId: 'agent-1', set: {}, addHandoffKeywords: [] as string[], removeHandoffKeywords: [] as string[], prompt: null }

describe('confirmed agent settings change', () => {
  beforeEach(() => {
    mocks.update.mockReset().mockResolvedValue({ id: 'agent-1', name: 'فروش' })
    mocks.invalidate.mockReset().mockResolvedValue(undefined)
  })

  it('writes only the confirmed toggle plus the platform-managed generation controls', async () => {
    mocks.findFirst.mockResolvedValue({ id: 'agent-1', name: 'فروش', handoffKeywords: ['اپراتور'], promptConfig: null })
    await executeUserAction(context, createToken(context, 'fa', { ...base, set: { imageInputEnabled: true } }))
    expect(mocks.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'agent-1', workspaceId: 'workspace-a' } }))
    expect(mocks.update.mock.calls[0][0].data).toEqual({
      imageInputEnabled: true,
      temperature: AGENT_RESPONSE_TEMPERATURE,
      maxTokens: AGENT_MAX_RESPONSE_TOKENS,
    })
    expect(mocks.invalidate).toHaveBeenCalledWith('agent-1')
  })

  it('merges handoff keywords against the current list', async () => {
    mocks.findFirst.mockResolvedValue({ id: 'agent-1', name: 'فروش', handoffKeywords: ['اپراتور', 'شکایت'], promptConfig: null })
    await executeUserAction(context, createToken(context, 'fa', { ...base, addHandoffKeywords: ['مدیر'], removeHandoffKeywords: ['شکایت'] }))
    expect(mocks.update.mock.calls[0][0].data.handoffKeywords).toEqual(['اپراتور', 'مدیر'])
  })

  it('adds tone, rules and examples on top of the existing prompt layers', async () => {
    const existing = promptConfigSchema.parse({
      personality: 'مشاور فروش صمیمی',
      tone: 'گرم',
      doSay: ['قیمت را دقیق بگو'],
      qaPairs: [{ question: 'ارسال دارید؟', answer: 'بله، به همهٔ شهرها.' }],
    })
    mocks.findFirst.mockResolvedValue({ id: 'agent-1', name: 'فروش', handoffKeywords: [], promptConfig: existing })
    await executeUserAction(context, createToken(context, 'fa', {
      ...base,
      prompt: { formality: 'casual', emoji: true, addDontSay: ['تخفیف قول نده'], addExamples: [{ question: 'ساعت کاری؟', answer: '۹ تا ۲۱' }] },
    }))
    const saved = promptConfigSchema.parse(mocks.update.mock.calls[0][0].data.promptConfig)
    expect(saved.personality).toBe('مشاور فروش صمیمی')
    expect(saved.tone).toBe('گرم')
    expect(saved.doSay).toEqual(['قیمت را دقیق بگو'])
    expect(saved.dontSay).toEqual(['تخفیف قول نده'])
    expect(saved.qaPairs.map((q) => q.question)).toEqual(['ارسال دارید؟', 'ساعت کاری؟'])
    expect(saved.conversation.formality).toBe('casual')
    expect(saved.format.emoji).toBe(true)
    expect(saved.format.length).toBe(existing.format.length)
    expect(mocks.update.mock.calls[0][0].data).not.toHaveProperty('systemPrompt')
  })

  it('refuses prompt edits on an agent without prompt layers', async () => {
    mocks.findFirst.mockResolvedValue({ id: 'agent-1', name: 'فروش', handoffKeywords: [], promptConfig: null })
    await expect(executeUserAction(context, createToken(context, 'fa', { ...base, prompt: { emoji: true } }))).rejects.toThrow('PROMPT_LAYERS_NOT_AVAILABLE')
    expect(mocks.update).not.toHaveBeenCalled()
  })
})
