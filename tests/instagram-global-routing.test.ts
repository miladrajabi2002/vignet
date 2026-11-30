import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  findFirst: vi.fn(),
  findMany: vi.fn(),
  update: vi.fn(),
  count: vi.fn(),
  captureError: vi.fn(),
  captureWarning: vi.fn(),
}))

vi.mock('@/lib/prisma', () => ({
  prisma: {
    agentChannel: {
      findFirst: mocks.findFirst,
      findMany: mocks.findMany,
      update: mocks.update,
      count: mocks.count,
    },
  },
}))
vi.mock('@/lib/errors/capture', () => ({
  captureError: mocks.captureError,
  captureWarning: mocks.captureWarning,
}))
// Channel tokens are stored encrypted; identity-decrypt keeps fixtures readable.
vi.mock('@/lib/crypto', () => ({
  decrypt: (s: string) => s,
  encrypt: (s: string) => s,
}))

import { handleInstagramGlobalInbound } from '@/lib/channels/handler'

const payload = {
  entry: [
    {
      id: '17841473935194423',
      messaging: [{ recipient: { id: '17841473935194423' } }],
    },
  ],
}

function channelRow(id: string, igUserId: string, workspaceId: string) {
  return {
    id,
    config: { mode: 'OAUTH', userTokenEnc: `token-${id}`, igUserId },
    agent: {
      id: `agent-${id}`,
      active: true,
      workspaceId,
      systemPrompt: 'x',
      language: 'fa',
      model: null,
      temperature: null,
      maxTokens: null,
      fallbackMessage: null,
      handoffEnabled: false,
      handoffMessage: null,
      handoffKeywords: [],
      promptConfig: null,
      roleTemplate: null,
      requireCustomerInfo: false,
      customerInfoPrompt: null,
      productAccessEnabled: false,
      orderTrackingEnabled: false,
    },
  }
}

beforeEach(() => {
  mocks.findFirst.mockReset().mockResolvedValue(null)
  mocks.findMany.mockReset().mockResolvedValue([])
  mocks.update.mockReset().mockResolvedValue({})
  mocks.count.mockReset().mockResolvedValue(0)
  mocks.captureError.mockReset()
  mocks.captureWarning.mockReset()
})

describe('Instagram global webhook routing', () => {
  it('silently ignores signed stale webhooks when no routable Instagram channel exists', async () => {
    mocks.count.mockResolvedValue(0)
    mocks.findMany.mockResolvedValue([])

    await handleInstagramGlobalInbound(payload)

    expect(mocks.findFirst).toHaveBeenCalled()
    expect(mocks.captureError).not.toHaveBeenCalled()
  })

  it('keeps an actionable warning when multiple live channels exist but none matches', async () => {
    mocks.count.mockResolvedValue(2)

    await handleInstagramGlobalInbound(payload)

    expect(mocks.captureWarning).toHaveBeenCalledWith(
      'webhook:INSTAGRAM:no-channel',
      expect.any(Error),
      expect.objectContaining({
        metadata: { triedIds: ['17841473935194423'] },
      }),
    )
  })

  it('refuses the single-channel fallback when an inactive/unroutable channel also exists', async () => {
    // Tenant B paused their agent (or their token stopped decrypting), so only
    // tenant A resolves. B's customer DMs must NOT land in A's workspace.
    const onlyActive = channelRow('ch-a', '111', 'ws-a')
    mocks.count.mockResolvedValue(2) // two IG channels exist in total
    mocks.findMany.mockResolvedValue([onlyActive])

    await handleInstagramGlobalInbound(payload)

    expect(mocks.update).not.toHaveBeenCalled()
    expect(mocks.captureWarning).toHaveBeenCalledWith(
      'webhook:INSTAGRAM:no-channel',
      expect.any(Error),
      expect.objectContaining({ metadata: { triedIds: ['17841473935194423'] } }),
    )
  })

  it('names the real cause when the account is connected but its connection is switched off', async () => {
    // The owner switched the Instagram connection off. That is a setting in
    // their workspace, not an unknown account.
    const paused = { ...channelRow('ch-paused', '28929055536784123', 'ws-paused'), active: false }
    Object.assign(paused.config, { webhookIgId: '17841473935194423', botUsername: 'shop' })
    mocks.count.mockResolvedValue(3)
    mocks.findMany.mockImplementation(async ({ where }: { where: { active?: boolean } }) =>
      // Only the paused-owner lookup asks for switched-off connections.
      where.active === false ? [paused] : [],
    )

    await handleInstagramGlobalInbound(payload)

    expect(mocks.update).not.toHaveBeenCalled()
    expect(mocks.captureWarning).toHaveBeenCalledTimes(1)
    expect(mocks.captureWarning).toHaveBeenCalledWith(
      'webhook:INSTAGRAM:agent-paused',
      expect.objectContaining({ message: expect.stringContaining('@shop') }),
      expect.objectContaining({
        workspaceId: 'ws-paused',
        metadata: expect.objectContaining({ channelId: 'ch-paused', agentId: 'agent-ch-paused' }),
      }),
    )

    // A busy paused page must not write one warning per dropped event.
    await handleInstagramGlobalInbound(payload)
    expect(mocks.captureWarning).toHaveBeenCalledTimes(1)
  })

  it('still routes an account whose agent is switched off, so its scenarios keep running', async () => {
    const off = channelRow('ch-off', '17841473935194423', 'ws-off')
    off.agent.active = false
    mocks.findFirst.mockImplementation(async ({ where }: { where: { agent?: unknown } }) =>
      // The live lookup must not filter on the agent switch any more.
      where.agent === undefined ? off : null,
    )
    mocks.count.mockResolvedValue(2)

    await handleInstagramGlobalInbound({ entry: [{ id: '17841473935194423', messaging: [] }] })

    expect(mocks.update.mock.calls.map((c) => c[0]?.where?.id)).toEqual(['ch-off'])
    expect(mocks.captureWarning).not.toHaveBeenCalled()
  })

  it('routes each entry of a multi-account batch to its own tenant channel', async () => {
    const channelA = channelRow('ch-a', '111', 'ws-a')
    const channelB = channelRow('ch-b', '222', 'ws-b')
    // Indexed lookup resolves by the id in the OR clause.
    mocks.findFirst.mockImplementation(async ({ where }: { where: { OR: Array<{ config: { equals: string } }> } }) => {
      const id = where.OR[0]?.config?.equals
      if (id === '111') return channelA
      if (id === '222') return channelB
      return null
    })

    await handleInstagramGlobalInbound({
      entry: [
        { id: '111', messaging: [] },
        { id: '222', messaging: [] },
      ],
    })

    // Both tenants must process their own slice (lastInboundAt stamped per channel).
    const stampedIds = mocks.update.mock.calls.map((c) => c[0]?.where?.id).sort()
    expect(stampedIds).toEqual(['ch-a', 'ch-b'])
    expect(mocks.captureError).not.toHaveBeenCalled()
  })

  it('routes two pages on the same agent by the page receiving each event', async () => {
    const primary = channelRow('primary-page', '111', 'one-workspace')
    const extra = { ...channelRow('extra-page', '222', 'one-workspace'), agent: primary.agent, accountKey: '222' }
    mocks.findFirst.mockImplementation(async ({ where }: { where: { OR: Array<{ config: { equals: string } }> } }) =>
      [primary, extra].find((row) => row.config.igUserId === where.OR[0].config.equals) ?? null,
    )

    await handleInstagramGlobalInbound({ entry: [{ id: '111', messaging: [] }, { id: '222', messaging: [] }] })

    expect(mocks.update.mock.calls.map(([update]) => update.where.id).sort())
      .toEqual(['extra-page', 'primary-page'])
  })

  it('routes Unified events to the approved channel using that provider', async () => {
    const row = channelRow('pilot-channel', '17841473935194423', 'pilot-workspace')
    Object.assign(row.config, { oauthProvider: 'UNIFIED', pageTokenEnc: 'unified-token' })
    mocks.findFirst.mockResolvedValue(row)
    const event = { entry: [{ id: '17841473935194423', messaging: [] }] }

    await handleInstagramGlobalInbound(event)
    expect(mocks.update).not.toHaveBeenCalled()

    await handleInstagramGlobalInbound(event, true)
    expect(mocks.update.mock.calls.map(([update]) => update.where.id)).toEqual(['pilot-channel'])
  })

  it('refuses to attach an unknown webhook identity to a private account', async () => {
    vi.stubEnv('INSTAGRAM_MULTI_ACCOUNT_WORKSPACE_ID', 'private-workspace')
    try {
      mocks.count.mockResolvedValue(1)
      mocks.findMany.mockImplementation(async ({ where }: { where: { active?: boolean } }) =>
        where.active === true ? [channelRow('primary-page', '111', 'private-workspace')] : [],
      )
      await handleInstagramGlobalInbound(payload)
      expect(mocks.update).not.toHaveBeenCalled()
    } finally {
      vi.unstubAllEnvs()
    }
  })

  it('never routes by the commenter id (changes[].value.from.id) of another tenant', async () => {
    const channelA = channelRow('ch-a', '111', 'ws-a')
    const channelB = channelRow('ch-b', '222', 'ws-b')
    mocks.findFirst.mockImplementation(async ({ where }: { where: { OR: Array<{ config: { equals: string } }> } }) => {
      const id = where.OR[0]?.config?.equals
      if (id === '111') return channelA
      if (id === '222') return channelB
      return null
    })
    mocks.count.mockResolvedValue(2)
    mocks.findMany.mockResolvedValue([channelA, channelB])

    // Comment event for an UNKNOWN account ('333') where the commenter ('111')
    // happens to be tenant A's connected account id.
    await handleInstagramGlobalInbound({
      entry: [
        {
          id: '333',
          changes: [{ value: { from: { id: '111' }, media_id: 'm1' } }],
        },
      ],
    })

    // Must NOT be delivered to tenant A (or anyone) — and the error must not
    // even consider the commenter id as a routing candidate.
    expect(mocks.update).not.toHaveBeenCalled()
    expect(mocks.captureWarning).toHaveBeenCalledWith(
      'webhook:INSTAGRAM:no-channel',
      expect.any(Error),
      expect.objectContaining({ metadata: { triedIds: ['333'] } }),
    )
  })
})
