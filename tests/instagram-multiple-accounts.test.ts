import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  lock: vi.fn(),
  duplicate: vi.fn(),
  count: vi.fn(),
  findMany: vi.fn(),
  findFirst: vi.fn(),
  create: vi.fn(),
  update: vi.fn(),
  standardAllowance: vi.fn(),
  paidSubscription: vi.fn(),
}))

vi.mock('@/lib/prisma', () => {
  const client = {
    $executeRaw: mocks.lock,
    $queryRaw: mocks.duplicate,
    agentChannel: {
      count: mocks.count, findMany: mocks.findMany, findFirst: mocks.findFirst,
      create: mocks.create, update: mocks.update,
    },
  }
  return { prisma: { ...client, $transaction: (work: (tx: typeof client) => unknown) => work(client) } }
})

vi.mock('@/lib/billing/entitlements', () => ({
  checkChannelConnectAllowed: mocks.standardAllowance,
  checkWorkspaceActive: mocks.paidSubscription,
}))

import { checkInstagramConnection, saveInstagramConnection } from '@/lib/instagram/account-connections'
import { dashboardInstagramChannelFilter, disconnectedInstagramConfig, hasMultipleInstagramAccounts, instagramAccountCharge, instagramThreadRef } from '@/lib/instagram/accounts'

const primary = {
  id: 'primary-channel',
  accountKey: 'primary',
  active: true,
  config: { igUserId: '111', webhookIgId: '1001', botUsername: 'first' },
}

const extra = {
  id: 'extra-channel',
  accountKey: '222',
  active: true,
  config: { igUserId: '222', webhookIgId: '1002', botUsername: 'second' },
}

const connection = {
  agentId: 'agent',
  workspaceId: 'private-workspace',
  choice: { mode: 'add' } as const,
  providerId: '222',
  config: { ...extra.config, userTokenEnc: 'encrypted-value' },
  webhookUrl: 'https://vigent.test/api/webhook/instagram',
}

beforeEach(() => {
  vi.resetAllMocks()
  vi.stubEnv('INSTAGRAM_MULTI_ACCOUNT_WORKSPACE_ID', 'private-workspace')
  mocks.count.mockResolvedValue(1)
  mocks.duplicate.mockResolvedValue([])
  mocks.findMany.mockResolvedValue([primary])
  mocks.update.mockResolvedValue(extra)
  mocks.create.mockResolvedValue(extra)
})

afterEach(() => vi.unstubAllEnvs())

describe('private Instagram account connections', () => {
  it('keeps other workspaces on the primary slot even with a supplied account ID', () => {
    expect(dashboardInstagramChannelFilter('public-workspace', extra.id))
      .toEqual({ type: 'INSTAGRAM', accountKey: 'primary', id: extra.id })
    expect(dashboardInstagramChannelFilter('private-workspace', extra.id))
      .toEqual({ type: 'INSTAGRAM', id: extra.id, active: true })
  })

  it('grants every workspace in a comma-separated list and nothing else', () => {
    vi.stubEnv('INSTAGRAM_MULTI_ACCOUNT_WORKSPACE_ID', ' private-workspace, second-workspace ,')
    expect(hasMultipleInstagramAccounts('private-workspace')).toBe(true)
    expect(hasMultipleInstagramAccounts('second-workspace')).toBe(true)
    expect(hasMultipleInstagramAccounts('private')).toBe(false)
    expect(hasMultipleInstagramAccounts('')).toBe(false)
    expect(instagramAccountCharge('second-workspace')).toBe(32_000_000)
  })

  it('creates a separate channel under the lock for a new Meta account', async () => {
    expect(await saveInstagramConnection(connection)).toMatchObject({ ok: true, channel: { id: extra.id } })
    expect(mocks.lock.mock.invocationCallOrder[0]).toBeLessThan(mocks.findMany.mock.invocationCallOrder[0])
    expect(mocks.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ accountKey: '222', active: true }),
    }))
    expect(mocks.update).not.toHaveBeenCalled()
  })

  it('reuses the existing channel via a stable Meta alias even if the username changed', async () => {
    mocks.findMany.mockResolvedValue([primary, { ...extra, active: false, config: disconnectedInstagramConfig(extra.config) }])
    await expect(saveInstagramConnection({
      ...connection,
      providerId: '333',
      config: { ...connection.config, igUserId: '333', botUsername: 'renamed' },
    })).resolves.toMatchObject({ ok: true, channel: { id: extra.id } })
    expect(mocks.update).toHaveBeenCalledWith(expect.objectContaining({ where: { id: extra.id } }))
    expect(mocks.create).not.toHaveBeenCalled()
  })

  it('identifies a legacy primary page through reconnect before allowing more pages', async () => {
    mocks.findMany.mockResolvedValue([{ ...primary, config: { botUsername: 'first' } }])
    await expect(saveInstagramConnection(connection)).resolves.toEqual({ ok: false, error: 'primary_reconnect_required' })
    mocks.update.mockResolvedValue(primary)
    await expect(saveInstagramConnection({
      ...connection, choice: { mode: 'reconnect', channelId: primary.id },
    })).resolves.toMatchObject({ ok: true, channel: { id: primary.id } })
    expect(mocks.create).not.toHaveBeenCalled()
  })

  it('rejects a reconnect if Meta returned a different page', async () => {
    await expect(saveInstagramConnection({
      ...connection, choice: { mode: 'reconnect', channelId: primary.id },
    })).resolves.toEqual({ ok: false, error: 'account_mismatch' })
    expect(mocks.update).not.toHaveBeenCalled()
    expect(mocks.create).not.toHaveBeenCalled()
  })

  it('rejects a Meta identity that is active for another workspace', async () => {
    mocks.duplicate.mockResolvedValue([{ id: 'other-channel' }])
    await expect(saveInstagramConnection(connection)).resolves.toEqual({ ok: false, error: 'account_in_use' })
    expect(mocks.update).not.toHaveBeenCalled()
    expect(mocks.create).not.toHaveBeenCalled()
  })

  it('allows the private extra account on a paid subscription without ordinary channel allowance', async () => {
    mocks.findFirst.mockResolvedValue({ id: primary.id })
    mocks.paidSubscription.mockResolvedValue({ allowed: true, plan: 'STARTER' })
    await expect(checkInstagramConnection('private-workspace', 'agent', true))
      .resolves.toEqual({ allowed: true, plan: 'STARTER' })
    expect(mocks.standardAllowance).not.toHaveBeenCalled()
  })

  it('blocks a sixth active page before starting OAuth and while holding the persistence lock', async () => {
    mocks.count.mockResolvedValue(5)
    await expect(checkInstagramConnection('private-workspace', 'agent', true))
      .resolves.toEqual({ allowed: false, reason: 'INSTAGRAM_ACCOUNT_LIMIT' })
    mocks.count.mockClear()
    await expect(saveInstagramConnection(connection))
      .resolves.toEqual({ ok: false, error: 'instagram_account_limit' })
    expect(mocks.lock.mock.invocationCallOrder[0]).toBeLessThan(mocks.count.mock.invocationCallOrder[0])
    expect(mocks.count).toHaveBeenCalledWith({
      where: { type: 'INSTAGRAM', active: true, agent: { workspaceId: 'private-workspace' } },
    })
    expect(mocks.create).not.toHaveBeenCalled()
  })

  it('admits the fifth active page (four extra slots)', async () => {
    mocks.count.mockResolvedValue(4)
    await expect(saveInstagramConnection(connection)).resolves.toMatchObject({ ok: true })
    expect(mocks.create).toHaveBeenCalledTimes(1)
  })

  it('refreshes an active page at capacity while keeping inactive pages disconnected', async () => {
    const reconnect = { ...connection, choice: { mode: 'reconnect', channelId: extra.id } as const }
    mocks.count.mockResolvedValue(5)
    mocks.findMany.mockResolvedValueOnce([primary, extra])
      .mockResolvedValueOnce([primary, { ...extra, active: false }])
    await expect(saveInstagramConnection(reconnect)).resolves.toMatchObject({ ok: true })
    await expect(saveInstagramConnection(reconnect)).resolves.toEqual({
      ok: false, error: 'instagram_account_limit',
    })
    expect(mocks.update).toHaveBeenCalledTimes(1)
  })

  it('removes credentials on disconnect and keeps the stable channel and thread identities', () => {
    expect(disconnectedInstagramConfig({
      ...extra.config, userTokenEnc: 'encrypted', pageTokenEnc: 'encrypted',
      botTokenEnc: 'encrypted', webhookToken: 'secret', userTokenExpiresAt: 'later',
    })).toEqual(extra.config)
    expect(instagramThreadRef(primary.accountKey, primary.id, 'person')).toBe('person')
    expect(instagramThreadRef(extra.accountKey, extra.id, 'person')).toBe('ig:extra-channel:person')
  })
})

describe('reconnecting the primary Instagram account', () => {
  const reconnect = {
    ...connection,
    workspaceId: 'public-workspace',
    choice: { mode: 'reconnect', channelId: primary.id } as const,
  }

  it('reactivates the same channel and keeps its automation settings', async () => {
    const settings = { replyPolicy: 'AUTOMATION_ONLY' }
    mocks.findMany.mockResolvedValue([{ ...primary, active: false, config: { ...primary.config, settings } }])
    mocks.update.mockResolvedValue(primary)
    await expect(saveInstagramConnection({
      ...reconnect,
      providerId: primary.config.igUserId,
      config: { ...primary.config, botUsername: 'renamed' },
    })).resolves.toMatchObject({ ok: true, channel: { id: primary.id } })
    expect(mocks.update).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: primary.id },
      data: expect.objectContaining({
        active: true,
        healthStatus: 'unknown',
        config: expect.objectContaining({ settings }),
      }),
    }))
    expect(mocks.create).not.toHaveBeenCalled()
  })

  it('rejects a different Meta identity without replacing the primary channel', async () => {
    await expect(saveInstagramConnection(reconnect)).resolves.toEqual({ ok: false, error: 'account_mismatch' })
    expect(mocks.update).not.toHaveBeenCalled()
    expect(mocks.create).not.toHaveBeenCalled()
  })

  it('keeps the current primary page when a Unified connection returns a different page', async () => {
    await expect(saveInstagramConnection({
      ...reconnect,
      choice: undefined,
      config: { ...connection.config, oauthProvider: 'UNIFIED' },
    })).resolves.toEqual({ ok: false, error: 'account_mismatch' })
    expect(mocks.update).not.toHaveBeenCalled()
    expect(mocks.create).not.toHaveBeenCalled()
  })

  it('rejects a reconnect for a channel that disappeared during authorization', async () => {
    mocks.findMany.mockResolvedValue([])
    await expect(saveInstagramConnection(reconnect)).resolves.toEqual({ ok: false, error: 'account_mismatch' })
    expect(mocks.create).not.toHaveBeenCalled()
  })
})

describe('private Instagram renewal amount', () => {
  it('sets a fixed charge for three extra slots without looking at connected pages', () => {
    expect(instagramAccountCharge('private-workspace')).toBe(32_000_000)
    expect(instagramAccountCharge('public-workspace')).toBe(0)
    expect(mocks.count).not.toHaveBeenCalled()
  })
})
