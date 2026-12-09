import { beforeEach, describe, expect, it, vi } from 'vitest'

// A tiny in-memory stand-in for the Redis calls lib/conversations/typing makes.
const store = vi.hoisted(() => {
  const strings = new Map<string, { value: string; expires: number }>()
  const zsets = new Map<string, Map<string, number>>()
  const alive = (k: string) => {
    const entry = strings.get(k)
    if (!entry) return null
    if (entry.expires <= Date.now()) {
      strings.delete(k)
      return null
    }
    return entry.value
  }
  const ops = {
    set(k: string, value: string, _ex: 'EX', seconds: number, nx?: 'NX') {
      if (nx && alive(k) !== null) return null
      strings.set(k, { value, expires: Date.now() + seconds * 1000 })
      return 'OK'
    },
    del(k: string) {
      strings.delete(k)
    },
    zadd(k: string, score: number, member: string) {
      const z = zsets.get(k) ?? new Map<string, number>()
      z.set(member, score)
      zsets.set(k, z)
    },
    zremrangebyscore(k: string, _min: string, max: number) {
      zsets.get(k)?.forEach((score, member, z) => {
        if (score <= max) z.delete(member)
      })
    },
    zrem(k: string, member: string) {
      zsets.get(k)?.delete(member)
    },
    expire() {},
  }
  function multi() {
    const queued: Array<() => void> = []
    const chain: Record<string, unknown> = {}
    for (const [name, fn] of Object.entries(ops)) {
      chain[name] = (...args: unknown[]) => {
        queued.push(() => (fn as (...a: unknown[]) => void)(...args))
        return chain
      }
    }
    chain.exec = async () => queued.forEach((run) => run())
    return chain
  }
  const redis = {
    multi,
    mget: async (...keys: string[]) => keys.map(alive),
    set: async (...args: Parameters<typeof ops.set>) => ops.set(...args),
    zrangebyscore: async (k: string, min: number) =>
      [...(zsets.get(k) ?? new Map<string, number>())].filter(([, score]) => score >= min).map(([member]) => member),
  }
  return { strings, zsets, redis }
})

vi.mock('@/lib/redis', () => ({ getRedis: () => store.redis }))

import {
  claimChannelTypingPing,
  clearTyping,
  markTyping,
  readTyping,
  readWorkspaceCustomerTyping,
  withAgentTyping,
} from '@/lib/conversations/typing'

describe('conversation typing state', () => {
  beforeEach(() => {
    store.strings.clear()
    store.zsets.clear()
    vi.useRealTimers()
  })

  it('reports each role separately and forgets a mark when it is cleared', async () => {
    await markTyping('conv-1', 'operator')
    expect(await readTyping('conv-1')).toEqual({ agent: false, customer: false, operator: true })
    await clearTyping('conv-1', 'operator')
    expect(await readTyping('conv-1')).toEqual({ agent: false, customer: false, operator: false })
  })

  it('lets a customer mark expire on its own when the pings stop', async () => {
    vi.useFakeTimers()
    await markTyping('conv-1', 'customer', 'ws-1')
    expect((await readTyping('conv-1')).customer).toBe(true)
    expect(await readWorkspaceCustomerTyping('ws-1')).toEqual(['conv-1'])
    vi.advanceTimersByTime(8_000)
    expect((await readTyping('conv-1')).customer).toBe(false)
    expect(await readWorkspaceCustomerTyping('ws-1')).toEqual([])
  })

  it('takes a conversation off the inbox list as soon as the message arrives', async () => {
    await markTyping('conv-1', 'customer', 'ws-1')
    await markTyping('conv-2', 'customer', 'ws-1')
    await clearTyping('conv-1', 'customer', 'ws-1')
    expect(await readWorkspaceCustomerTyping('ws-1')).toEqual(['conv-2'])
  })

  it('shows the agent typing only while its turn runs, even when the turn fails', async () => {
    let during = false
    await withAgentTyping('conv-1', async () => {
      during = (await readTyping('conv-1')).agent
    })
    expect(during).toBe(true)
    expect((await readTyping('conv-1')).agent).toBe(false)

    await expect(
      withAgentTyping('conv-1', async () => {
        throw new Error('provider down')
      }),
    ).rejects.toThrow('provider down')
    await Promise.resolve()
    expect((await readTyping('conv-1')).agent).toBe(false)
  })

  it('sends the messenger typing action at most once per window', async () => {
    expect(await claimChannelTypingPing('conv-1')).toBe(true)
    expect(await claimChannelTypingPing('conv-1')).toBe(false)
  })
})
