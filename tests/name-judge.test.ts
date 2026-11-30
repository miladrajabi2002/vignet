import { beforeEach, describe, expect, it, vi } from 'vitest'

const auxCompletion = vi.hoisted(() => vi.fn())
vi.mock('@/lib/ai/llm/aux', () => ({ auxCompletion }))
vi.mock('@/lib/prisma', () => ({ prisma: {} }))

import { judgeCustomerName } from '@/lib/ai/name-judge'
import { extractHandoffIdentity } from '@/lib/agent/turn/handoff-contact'

const ask = (candidate: string, conversationId = `conv-${Math.random()}`) =>
  judgeCustomerName({ workspaceId: 'workspace-1', agentId: 'agent-1', conversationId, candidate })
const answer = (name: string | null) => auxCompletion.mockResolvedValueOnce({ content: JSON.stringify({ name }) })

describe('name judge', () => {
  beforeEach(() => auxCompletion.mockReset())

  it('keeps only words the customer wrote', async () => {
    answer('علی')
    expect(await ask('علی هستم')).toBe('علی')
    answer('Reza')
    expect(await ask('شمارم')).toBeNull()
    answer(null)
    expect(await ask('سفارشم نرسیده')).toBeNull()
  })

  it('reports no verdict when the model cannot be reached or answers nonsense', async () => {
    auxCompletion.mockRejectedValueOnce(new Error('NO_BUDGET'))
    expect(await ask('سارا')).toBeUndefined()
    auxCompletion.mockResolvedValueOnce({ content: 'sure!' })
    expect(await ask('سارا')).toBeUndefined()
  })

  it('asks once per conversation and text within a short window', async () => {
    answer('سارا')
    expect(await ask('سارا', 'conv-cache')).toBe('سارا')
    expect(await ask('سارا', 'conv-cache')).toBe('سارا')
    expect(auxCompletion).toHaveBeenCalledOnce()
  })
})

describe('identification reading of name and number', () => {
  it('leaves the words next to a number for the judge instead of taking them as the name', () => {
    expect(extractHandoffIdentity('شمارم ۰۹۱۲۳۴۵۶۷۸۹')).toMatchObject({ name: null, candidate: 'شمارم', phone: '09123456789' })
    expect(extractHandoffIdentity('علی رضایی ۰۹۱۲۳۴۵۶۷۸۹')).toMatchObject({ name: null, candidate: 'علی رضایی', phone: '09123456789' })
  })

  it('still takes a name introduced with a cue directly', () => {
    expect(extractHandoffIdentity('اسمم سارا محمدی هست، ۰۹۱۲۳۴۵۶۷۸۹')).toMatchObject({ name: 'سارا محمدی', phone: '09123456789' })
  })
})
