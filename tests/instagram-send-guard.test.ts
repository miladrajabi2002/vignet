import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => {
  const store = new Map<string, string>()
  const hashes = new Map<string, Record<string, string>>()
  const captureError = vi.fn()
  const captureWarning = vi.fn()
  const notifyWorkspace = vi.fn().mockResolvedValue(undefined)
  const multi = () => {
    const ops: Array<() => unknown> = []
    const chain = {
      hincrby(k: string, f: string, n: number) {
        ops.push(() => {
          const h = hashes.get(k) ?? {}
          h[f] = String(Number(h[f] ?? 0) + n)
          hashes.set(k, h)
          return Number(h[f])
        })
        return chain
      },
      expire() {
        ops.push(() => 1)
        return chain
      },
      hgetall(k: string) {
        ops.push(() => ({ ...(hashes.get(k) ?? {}) }))
        return chain
      },
      incr(k: string) {
        ops.push(() => {
          const v = Number(store.get(k) ?? 0) + 1
          store.set(k, String(v))
          return v
        })
        return chain
      },
      async exec() {
        return ops.map((op) => [null, op()])
      },
    }
    return chain
  }
  const redis = {
    get: vi.fn(async (k: string) => store.get(k) ?? null),
    set: vi.fn(async (k: string, v: string) => {
      if (store.has(k)) return null
      store.set(k, v)
      return 'OK'
    }),
    getdel: vi.fn(async (k: string) => {
      const v = store.get(k) ?? null
      store.delete(k)
      return v
    }),
    incr: vi.fn(async (k: string) => {
      const v = Number(store.get(k) ?? 0) + 1
      store.set(k, String(v))
      return v
    }),
    expire: vi.fn(async () => 1),
    multi,
  }
  return { store, hashes, redis, captureError, captureWarning, notifyWorkspace }
})

vi.mock('@/lib/redis', () => ({ getRedis: () => mocks.redis }))
vi.mock('@/lib/errors/capture', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/errors/capture')>()),
  captureError: mocks.captureError,
  captureWarning: mocks.captureWarning,
}))
vi.mock('@/lib/prisma', () => ({ prisma: {} }))
vi.mock('@/lib/notifications/create', () => ({ notifyWorkspace: mocks.notifyWorkspace }))

import {
  instagramSendPause,
  isFailureStorm,
  noteInstagramSendSkipped,
  pauseMinutes,
  recordInstagramSendResult,
} from '@/lib/instagram/send-guard'
import { isInstagramThreadUnavailableError } from '@/lib/channels/delivery-errors'
import { stormFingerprint } from '@/lib/errors/capture'

const BLOCKED = new Error(
  'INSTAGRAM sendText failed (400): {"error":{"message":"We limit how often you can post","type":"OAuthException","code":368,"error_data":{"sentry_block_data":"AespdiQF"},"error_subcode":1390008}}',
)
const WINDOW = new Error('INSTAGRAM_24H_WINDOW_CLOSED: {"error":{"code":10,"error_subcode":2534022}}')

beforeEach(() => {
  mocks.store.clear()
  mocks.hashes.clear()
  mocks.captureError.mockClear()
  mocks.captureWarning.mockClear()
  mocks.notifyWorkspace.mockClear()
})

describe('instagram send guard', () => {
  it('pauses the account on the first code-368 block and reports it once', async () => {
    await recordInstagramSendResult({ channelId: 'ch1', workspaceId: 'ws', isComment: true, ok: false, error: BLOCKED })
    await recordInstagramSendResult({ channelId: 'ch1', workspaceId: 'ws', isComment: true, ok: false, error: BLOCKED })

    const pause = await instagramSendPause('ch1')
    expect(pause?.reason).toBe('action_blocked')
    expect(pause!.until - Date.now()).toBeGreaterThan(29 * 60_000)
    expect(mocks.captureError).toHaveBeenCalledTimes(1)
    expect(mocks.captureError.mock.calls[0][0]).toBe('instagram:send-guard')
    const meta = mocks.captureError.mock.calls[0][2].metadata
    expect(meta.lastError).not.toContain('AespdiQF')
    expect(mocks.notifyWorkspace).toHaveBeenCalledTimes(1)
    expect(await instagramSendPause('other')).toBeNull()
  })

  it('pauses on a failure storm but not on a few isolated failures', async () => {
    for (let i = 0; i < 10; i++) await recordInstagramSendResult({ channelId: 'ch2', workspaceId: 'ws', isComment: true, ok: true })
    for (let i = 0; i < 24; i++) await recordInstagramSendResult({ channelId: 'ch2', workspaceId: 'ws', isComment: true, ok: false, error: WINDOW })
    expect(await instagramSendPause('ch2')).toBeNull() // 24 failures < 25

    for (let i = 0; i < 20; i++) await recordInstagramSendResult({ channelId: 'ch2', workspaceId: 'ws', isComment: true, ok: false, error: WINDOW })
    // 44 failed / 54 total = 81% ≥ 80%
    expect((await instagramSendPause('ch2'))?.reason).toBe('failure_storm')
    expect(mocks.captureError).toHaveBeenCalledTimes(1)
  })

  it('reports skipped sends with the next trip', async () => {
    await noteInstagramSendSkipped('ch3')
    await noteInstagramSendSkipped('ch3')
    await recordInstagramSendResult({ channelId: 'ch3', workspaceId: 'ws', isComment: true, ok: false, error: BLOCKED })
    expect(mocks.captureError.mock.calls[0][2].metadata.skippedDuringPreviousPause).toBe(2)
  })

  it('doubles the cooldown per strike: 368 up to 6 h, a failure storm up to 1 h', () => {
    expect(pauseMinutes('action_blocked', 0)).toBe(30)
    expect(pauseMinutes('action_blocked', 1)).toBe(60)
    expect(pauseMinutes('action_blocked', 10)).toBe(360)
    expect(pauseMinutes('failure_storm', 0)).toBe(15)
    expect(pauseMinutes('failure_storm', 10)).toBe(60)
  })

  it('a failure storm pauses comment scenarios only; a 368 pauses everything', async () => {
    for (let i = 0; i < 30; i++) await recordInstagramSendResult({ channelId: 'ch4', workspaceId: 'ws', isComment: true, ok: false, error: WINDOW })
    expect(await instagramSendPause('ch4', { isComment: true })).not.toBeNull()
    expect(await instagramSendPause('ch4', { isComment: false })).toBeNull()

    await recordInstagramSendResult({ channelId: 'ch5', workspaceId: 'ws', isComment: false, ok: false, error: BLOCKED })
    expect(await instagramSendPause('ch5', { isComment: false })).not.toBeNull()
  })

  it('ignores our own failures and DM failures for the storm rule', async () => {
    for (let i = 0; i < 30; i++) {
      await recordInstagramSendResult({ channelId: 'ch6', workspaceId: 'ws', isComment: true, ok: false, error: new Error('PrismaClientKnownRequestError: connection lost') })
      await recordInstagramSendResult({ channelId: 'ch6', workspaceId: 'ws', isComment: false, ok: false, error: WINDOW })
    }
    expect(await instagramSendPause('ch6')).toBeNull()
    expect(mocks.captureError).not.toHaveBeenCalled()
  })

  it('logs once how many sends were skipped when the pause ends', async () => {
    await noteInstagramSendSkipped('ch7')
    await noteInstagramSendSkipped('ch7')
    expect(await instagramSendPause('ch7', { workspaceId: 'ws' })).toBeNull()
    expect(await instagramSendPause('ch7', { workspaceId: 'ws' })).toBeNull()
    expect(mocks.captureWarning).toHaveBeenCalledTimes(1)
    expect(mocks.captureWarning.mock.calls[0][2].metadata.skipped).toBe(2)
  })

  it('storm rule needs both volume and ratio', () => {
    expect(isFailureStorm(25, 0)).toBe(true)
    expect(isFailureStorm(25, 10)).toBe(false)
    expect(isFailureStorm(10, 0)).toBe(false)
  })
})

describe('delivery error helpers', () => {
  it('detects a dead Instagram thread', () => {
    expect(
      isInstagramThreadUnavailableError(
        new Error('INSTAGRAM sendButtonMessage failed (400, code=100): The thread owner has archived or deleted this conversation, or the thread does not exist.'),
      ),
    ).toBe(true)
    expect(isInstagramThreadUnavailableError(WINDOW)).toBe(false)
  })

  it('storm fingerprint ignores per-request Meta ids', () => {
    const a = 'INSTAGRAM_24H_WINDOW_CLOSED: {"error":{"code":10,"error_subcode":2534022,"fbtrace_id":"ADFp7ycqSjPUr0QedopTIeL"}}'
    const b = 'INSTAGRAM_24H_WINDOW_CLOSED: {"error":{"code":10,"error_subcode":2534022,"fbtrace_id":"AGoJnl3HRG_KXHnZzSKLJ0o"}}'
    expect(stormFingerprint(a)).toBe(stormFingerprint(b))
    expect(stormFingerprint('private:18159997615539681:483560416667')).toBe(stormFingerprint('private:18665351314022087:174426427736'))
  })
})
