import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  findUnique: vi.fn(),
  redirect: vi.fn((url: string) => {
    throw new Error(`REDIRECT:${url}`)
  }),
}))

vi.mock('next/navigation', () => ({ redirect: mocks.redirect }))

vi.mock('@/auth', () => ({ auth: mocks.auth }))
vi.mock('@/lib/prisma', () => ({
  prisma: { user: { findUnique: mocks.findUnique } },
}))

import { getCurrentUser, requireUser } from '@/lib/session'

const staleAdmin = {
  id: 'user-1',
  workspaceId: 'old-workspace',
  platformRole: 'USER',
  phone: '+989111111111',
  name: 'Old name',
}

beforeEach(() => {
  mocks.auth.mockReset().mockResolvedValue({ user: staleAdmin })
  mocks.findUnique.mockReset()
})

describe('session claim revalidation', () => {
  it('revokes a JWT after its user is deleted', async () => {
    mocks.findUnique.mockResolvedValue(null)
    await expect(getCurrentUser()).resolves.toBeNull()
  })

  it('returns the current database workspace and platform role instead of stale claims', async () => {
    const current = { ...staleAdmin, workspaceId: 'new-workspace', platformRole: 'ADMIN', name: 'Current' }
    mocks.findUnique.mockResolvedValue(current)
    await expect(getCurrentUser()).resolves.toEqual(current)
  })

  it('preserves a live impersonation marker while revalidating database identity', async () => {
    const impersonated = {
      ...staleAdmin,
      impersonatedByAdmin: true,
      impersonationExpiresAt: Date.now() + 60_000,
    }
    mocks.auth.mockResolvedValue({ user: impersonated })
    mocks.findUnique.mockResolvedValue(staleAdmin)

    await expect(getCurrentUser()).resolves.toEqual(impersonated)
  })

  it('rejects an expired impersonation session before using its tenant identity', async () => {
    mocks.auth.mockResolvedValue({
      user: {
        ...staleAdmin,
        impersonatedByAdmin: true,
        impersonationExpiresAt: Date.now() - 1,
      },
    })

    await expect(getCurrentUser()).resolves.toBeNull()
    expect(mocks.findUnique).not.toHaveBeenCalled()
  })

  it('sends an ended owner support session back to the owner instead of /login', async () => {
    mocks.auth.mockResolvedValue({
      user: {
        ...staleAdmin,
        impersonatedByAdmin: true,
        impersonationExpiresAt: Date.now() - 1,
        impersonatorId: 'owner-1',
      },
    })

    await expect(requireUser()).rejects.toThrow('REDIRECT:/api/auth/support-return')
  })

  it('recovers the owner if the customer is deleted during a support session', async () => {
    mocks.auth.mockResolvedValue({
      user: {
        ...staleAdmin,
        impersonatedByAdmin: true,
        impersonationExpiresAt: Date.now() + 60_000,
        impersonatorId: 'owner-1',
      },
    })
    mocks.findUnique.mockResolvedValue(null)

    await expect(requireUser()).rejects.toThrow('REDIRECT:/api/auth/support-return')
  })

  it('signs out an ended support session that does not record its owner', async () => {
    mocks.auth.mockResolvedValue({
      user: {
        ...staleAdmin,
        impersonatedByAdmin: true,
        impersonationExpiresAt: Date.now() - 1,
      },
    })

    await expect(requireUser()).rejects.toThrow('REDIRECT:/api/auth/force-logout')
  })
})
