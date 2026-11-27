import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { SessionUser } from '@/lib/session'

const mocks = vi.hoisted(() => ({
  claimed: new Set<string>(),
  findFirst: vi.fn(),
  update: vi.fn(),
}))

vi.mock('@/lib/redis', () => ({
  getRedis: () => ({
    set: async (key: string) => {
      if (mocks.claimed.has(key)) return null
      mocks.claimed.add(key)
      return 'OK'
    },
    del: async (key: string) => {
      mocks.claimed.delete(key)
      return 1
    },
  }),
}))

vi.mock('@/lib/prisma', () => ({
  prisma: {
    instagramAutomation: { findFirst: mocks.findFirst, update: mocks.update },
  },
}))
vi.mock('@/lib/widget/cache', () => ({ invalidateWidgetConfig: vi.fn() }))
vi.mock('@/lib/billing/entitlements', () => ({ checkWorkspaceActive: vi.fn(async () => ({ allowed: true })) }))

import { createWorkspaceVigentoContext } from '@/lib/vigento/access'
import { createToken, executeUserAction, verifyUserActionToken } from '@/lib/vigento/user-actions'
import { verifyAdminActionToken } from '@/lib/admin/vigento-actions'

process.env.AUTH_SECRET ||= 'test-secret-for-vigento-user-actions-0123456789'

function user(id: string, workspaceId: string, extra: Partial<SessionUser> = {}): SessionUser {
  return { id, workspaceId, platformRole: 'USER', phone: '+989000000000', ...extra }
}

const ownerA = createWorkspaceVigentoContext(user('user-a', 'workspace-a'))
const toggle = { kind: 'SET_SCENARIO_ACTIVE' as const, automationId: 'automation-1', agentId: 'agent-1', active: false }

describe('Vigento workspace action tokens', () => {
  beforeEach(() => {
    mocks.claimed.clear()
    mocks.findFirst.mockReset().mockResolvedValue({ id: 'automation-1', name: 'قیمت' })
    mocks.update.mockReset().mockResolvedValue({})
  })

  it('runs a confirmed change once and scopes the lookup to the session workspace', async () => {
    const token = createToken(ownerA, 'fa', toggle)
    const result = await executeUserAction(ownerA, token)
    expect(result.href).toBe('/agents/agent-1/instagram/automation-1/edit')
    expect(mocks.findFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ agent: { workspaceId: 'workspace-a' } }),
    }))
    expect(mocks.update).toHaveBeenCalledTimes(1)
  })

  it('rejects a replayed token', async () => {
    const token = createToken(ownerA, 'fa', toggle)
    await executeUserAction(ownerA, token)
    await expect(executeUserAction(ownerA, token)).rejects.toThrow('ACTION_ALREADY_DONE')
    expect(mocks.update).toHaveBeenCalledTimes(1)
  })

  it('rejects a token under another workspace or another owner', async () => {
    const token = createToken(ownerA, 'fa', toggle)
    const otherWorkspace = createWorkspaceVigentoContext(user('user-a', 'workspace-b'))
    const otherOwner = createWorkspaceVigentoContext(user('user-b', 'workspace-a'))
    expect(() => verifyUserActionToken(token, otherWorkspace)).toThrow('ACTION_NOT_YOURS')
    expect(() => verifyUserActionToken(token, otherOwner)).toThrow('ACTION_NOT_YOURS')
    expect(mocks.update).not.toHaveBeenCalled()
  })

  it('rejects an expired token', () => {
    vi.useFakeTimers()
    try {
      const token = createToken(ownerA, 'fa', toggle)
      vi.advanceTimersByTime(16 * 60_000)
      expect(() => verifyUserActionToken(token, ownerA)).toThrow('ACTION_TOKEN_EXPIRED')
    } finally {
      vi.useRealTimers()
    }
  })

  it('rejects a tampered token and never crosses with admin tokens', () => {
    const token = createToken(ownerA, 'fa', toggle)
    const [encoded, signature] = token.split('.')
    const forged = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(encoded, 'base64url').toString()), workspaceId: 'workspace-b' })).toString('base64url')
    expect(() => verifyUserActionToken(`${forged}.${signature}`, ownerA)).toThrow('INVALID_ACTION_TOKEN')
    expect(() => verifyAdminActionToken(token)).toThrow('INVALID_ACTION_TOKEN')
  })

  it('refuses to run during an admin support session', async () => {
    const impersonated = createWorkspaceVigentoContext(user('user-a', 'workspace-a', { impersonatedByAdmin: true, impersonationExpiresAt: Date.now() + 60_000 }))
    const token = createToken(impersonated, 'fa', toggle)
    await expect(executeUserAction(impersonated, token)).rejects.toThrow('SUPPORT_SESSION_READ_ONLY')
    expect(mocks.update).not.toHaveBeenCalled()
  })

  it('frees the token when the change fails, so the card can be confirmed again', async () => {
    mocks.findFirst.mockResolvedValueOnce(null)
    const token = createToken(ownerA, 'fa', toggle)
    await expect(executeUserAction(ownerA, token)).rejects.toThrow('NOT_FOUND')
    await expect(executeUserAction(ownerA, token)).resolves.toMatchObject({ href: expect.any(String) })
  })
})
