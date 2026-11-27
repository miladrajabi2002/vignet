import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ findFirst: vi.fn(), update: vi.fn() }))

vi.mock('@/lib/session', () => ({ getCurrentUser: vi.fn(async () => ({ id: 'user-a', workspaceId: 'workspace-a' })) }))
vi.mock('@/lib/prisma', () => ({
  prisma: { agent: { findFirst: mocks.findFirst, update: mocks.update } },
  prismaRaw: { agent: { delete: vi.fn() } },
}))
vi.mock('@/lib/widget/cache', () => ({ invalidateWidgetConfig: vi.fn(async () => undefined) }))
vi.mock('@/lib/onboarding', () => ({ syncOnboarding: vi.fn() }))
vi.mock('@/lib/ai/platform-config', () => ({ getPlatformAiConfig: vi.fn() }))

import { agentUpdateSchema } from '@/lib/validations/agent'
import { PATCH } from '@/app/api/agents/[agentId]/route'

function patch(body: unknown) {
  return PATCH(
    new Request('http://localhost/api/agents/agent-1', { method: 'PATCH', body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } }),
    { params: Promise.resolve({ agentId: 'agent-1' }) },
  )
}

describe('partial agent updates', () => {
  beforeEach(() => {
    mocks.findFirst.mockReset().mockResolvedValue({ id: 'agent-1', workspaceId: 'workspace-a' })
    mocks.update.mockReset().mockResolvedValue({ id: 'agent-1' })
  })

  it('the update schema fills no default for an absent systemPrompt', () => {
    expect(agentUpdateSchema.parse({ name: 'فروش' })).not.toHaveProperty('systemPrompt')
  })

  it('a rename writes the name only, never a starter systemPrompt', async () => {
    const res = await patch({ name: 'فروش ۲' })
    expect(res.status).toBe(200)
    const data = mocks.update.mock.calls[0][0].data
    expect(data).not.toHaveProperty('systemPrompt')
    expect(data.name).toBe('فروش ۲')
  })

  it('still saves a systemPrompt the request sent', async () => {
    await patch({ systemPrompt: 'دستور تازه' })
    expect(mocks.update.mock.calls[0][0].data.systemPrompt).toBe('دستور تازه')
  })

  it.each([true, false])('persists the separate handoff contact switch (%s)', async (required) => {
    const res = await patch({ promptConfig: { requireHandoffContact: required, tone: 'رسمی' } })
    expect(res.status).toBe(200)
    const data = mocks.update.mock.calls[0][0].data
    expect(data.promptConfig).toMatchObject({ requireHandoffContact: required, tone: 'رسمی' })
    expect(data).not.toHaveProperty('requireCustomerInfo')
    expect(data).not.toHaveProperty('systemPrompt')
  })
})
