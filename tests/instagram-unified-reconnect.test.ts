import { UNIFIED_CHANNEL_ID } from '@/lib/instagram/unified-account'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/admin/owner', () => ({ isPlatformOwnerPhone: (phone: string) => phone === '+989120000001' }))

import { POST } from '@/app/api/instagram/oauth/start/route'
import { GET } from '@/app/api/instagram/oauth/callback/route'
import { connectUnifiedInstagram } from '@/lib/instagram/unified-login'
import { signState, verifyState } from '@/lib/instagram/oauth'

const mocks = vi.hoisted(() => ({ user: vi.fn(), createState: vi.fn(), consumeState: vi.fn(), save: vi.fn(), cache: new Map<string, string>() }))
vi.mock('@/lib/session', () => ({ getCurrentUser: mocks.user }))
vi.mock('@/lib/prisma', () => ({
  prisma: {
    agent: { findFirst: async () => ({ id: 'agent' }) },
    agentChannel: { findFirst: async () => ({ active: false }) },
  },
}))
vi.mock('@/lib/instagram/access', () => ({ instagramConnectAllowed: async () => true }))
vi.mock('@/lib/instagram/account-connections', () => ({
  checkInstagramConnection: async () => ({ allowed: true }),
  validateInstagramConnection: async () => ({ ok: true, previous: { id: UNIFIED_CHANNEL_ID } }),
  saveInstagramConnection: mocks.save,
}))
vi.mock('@/lib/security/oauth-state', () => ({ createOAuthState: mocks.createState, consumeOAuthState: mocks.consumeState }))
vi.mock('@/lib/billing/instagram-audience', () => ({ connectAudienceBlock: async () => false }))
vi.mock('@/lib/onboarding', () => ({ syncOnboarding: async () => {} }))
vi.mock('@/lib/onboarding/site-reader', () => ({ readInstagramForAgent: async () => {} }))
vi.mock('@/lib/verticals/workspace-capabilities', () => ({ enableWorkspaceCapability: async () => {} }))
vi.mock('@/lib/redis', () => ({ getRedis: () => ({
  set: async (key: string, value: string) => {
    if (mocks.cache.has(key)) return null
    mocks.cache.set(key, value)
    return 'OK'
  },
  getdel: async (key: string) => {
    const value = mocks.cache.get(key) ?? null
    mocks.cache.delete(key)
    return value
  },
}) }))

const owner = { id: 'owner', workspaceId: 'workspace', phone: '+989120000001', platformRole: 'ADMIN' }
const pilot = { id: 'pilot', workspaceId: 'pilot-workspace', phone: null, platformRole: 'USER' }
const loginConfigId = '1872686700821961'
function request(channelId?: string, host = 'panel.vigent.me') {
  return new Request(`https://${host}/api/instagram/oauth/start`, {
    method: 'POST',
    body: JSON.stringify({ agentId: 'agent', returnTo: '/instagram', account: channelId ? { mode: 'reconnect', channelId } : undefined }),
  })
}

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  mocks.createState.mockReset()
  mocks.consumeState.mockReset()
  mocks.save.mockReset()
  mocks.cache.clear()
})

beforeEach(() => {
  vi.stubEnv('INSTAGRAM_UNIFIED_CONFIG_ID', loginConfigId)
})

it('opens Unified for the selected user on first connection and reconnect', async () => {
  vi.stubEnv('INSTAGRAM_APP_ID', '1234')
  vi.stubEnv('INSTAGRAM_APP_SECRET', 'existing-app-secret')
  vi.stubEnv('INSTAGRAM_UNIFIED_APP_SECRET', 'new-app-secret')
  vi.stubEnv('INSTAGRAM_UNIFIED_PILOT_USER_ID', pilot.id)
  mocks.user.mockResolvedValue(pilot)

  for (const channelId of [undefined, 'pilot-channel']) {
    const response = await POST(request(channelId))
    const login = new URL((await response.json()).url)
    expect(login.hostname).toBe('www.facebook.com')
    expect(Object.fromEntries(login.searchParams)).toMatchObject({
      config_id: loginConfigId,
      display: 'popup',
      override_default_response_type: 'true',
      response_type: 'code',
      prompt: 'login',
      redirect_uri: 'https://vigent.me/api/instagram/oauth/callback',
    })
    expect(verifyState(login.searchParams.get('state')!)).toMatchObject({
      provider: 'unified', userId: pilot.id, workspaceId: pilot.workspaceId,
    })
  }

  for (const user of [{ ...pilot, id: 'another-user' }, { ...pilot, impersonatedByAdmin: true }]) {
    mocks.user.mockResolvedValue(user)
    const login = new URL((await (await POST(request())).json()).url)
    expect(login.hostname).toBe('api.instagram.com')
  }
})

it.each(['', 'config-typo'])('rejects an invalid Unified configuration ID before creating state (%s)', async (configId) => {
  vi.stubEnv('INSTAGRAM_UNIFIED_APP_SECRET', 'new-app-secret')
  vi.stubEnv('INSTAGRAM_UNIFIED_CONFIG_ID', configId)
  vi.stubEnv('INSTAGRAM_UNIFIED_PILOT_USER_ID', pilot.id)
  mocks.user.mockResolvedValue(pilot)
  const response = await POST(request())
  expect(response.status).toBe(503)
  expect(await response.json()).toEqual({ error: 'INSTAGRAM_UNIFIED_NOT_CONFIGURED' })
  expect(mocks.createState).not.toHaveBeenCalled()
})

it('subscribes the approved page before saving the selected user’s first connection', async () => {
  vi.stubEnv('INSTAGRAM_UNIFIED_APP_SECRET', 'new-app-secret')
  vi.stubEnv('INSTAGRAM_UNIFIED_PILOT_USER_ID', pilot.id)
  vi.stubEnv('ENCRYPTION_KEY', '11'.repeat(32))
  mocks.user.mockResolvedValue(pilot)
  mocks.consumeState.mockResolvedValue(true)
  mocks.save.mockResolvedValue({ ok: true, channel: { id: 'new-channel', accountKey: 'primary' }, replacedConfig: null })

  const login = new URL((await (await POST(request())).json()).url)
  const callback = new URL(login.searchParams.get('redirect_uri')!)
  callback.search = new URLSearchParams({ state: login.searchParams.get('state')!, code: 'test-code' }).toString()
  const account = { id: '17841473935194423', username: 'vigent.ir' }
  const fetcher = vi.fn()
    .mockResolvedValueOnce(Response.json({ access_token: 'test-token' }))
    .mockResolvedValueOnce(Response.json({ data: [account] }))
    .mockResolvedValueOnce(Response.json(account))
    .mockResolvedValueOnce(Response.json({ success: true }))
  vi.stubGlobal('fetch', fetcher)

  expect((await GET(new Request(callback))).headers.get('location')).toContain('ig_connected=1')
  expect(mocks.save).toHaveBeenCalledWith(expect.objectContaining({
    workspaceId: pilot.workspaceId,
    choice: undefined,
    config: expect.objectContaining({ oauthProvider: 'UNIFIED', igUserId: account.id }),
  }))
  expect(fetcher.mock.invocationCallOrder[3]).toBeLessThan(mocks.save.mock.invocationCallOrder[0])
})

describe('owner Instagram reconnect', () => {
  it('opens the new app from the regular reconnect endpoint for the designated card', async () => {
    vi.stubEnv('INSTAGRAM_APP_ID', '1234')
    vi.stubEnv('INSTAGRAM_APP_SECRET', 'existing-app-secret')
    vi.stubEnv('INSTAGRAM_UNIFIED_APP_SECRET', 'new-app-secret')
    mocks.user.mockResolvedValue(owner)
    const response = await POST(request(UNIFIED_CHANNEL_ID))
    const login = new URL((await response.json()).url)
    expect(login.hostname).toBe('www.facebook.com')
    expect(login.searchParams.get('client_id')).toBe('1401291469741998')
    expect(login.searchParams.get('prompt')).toBe('login')
    expect(login.searchParams.get('redirect_uri')).toBe('https://vigent.me/api/instagram/oauth/callback')
    expect(verifyState(login.searchParams.get('state')!)).toMatchObject({ provider: 'unified', userId: owner.id })
    expect((await POST(request(UNIFIED_CHANNEL_ID, 'panel.vigent.ir'))).status).toBe(404)

    const legacy = new URL((await (await POST(request('another-card'))).json()).url)
    expect(legacy.hostname).toBe('api.instagram.com')
    expect(legacy.searchParams.get('client_id')).toBe('1234')
  })

  it('keeps the existing login for customer sessions and checks the new secret for the owner', async () => {
    vi.stubEnv('INSTAGRAM_APP_ID', '1234')
    vi.stubEnv('INSTAGRAM_APP_SECRET', 'existing-app-secret')
    vi.stubEnv('INSTAGRAM_UNIFIED_APP_SECRET', '')
    mocks.user.mockResolvedValue({ ...owner, platformRole: 'USER' })
    const legacy = new URL((await (await POST(request(UNIFIED_CHANNEL_ID))).json()).url)
    expect(legacy.hostname).toBe('api.instagram.com')
    mocks.user.mockResolvedValue(owner)
    const response = await POST(request(UNIFIED_CHANNEL_ID))
    expect(response.status).toBe(503)
    expect(await response.json()).toEqual({ error: 'INSTAGRAM_UNIFIED_NOT_CONFIGURED' })
  })

  it('only accepts the existing Instagram identity from a Unified authorization', async () => {
    vi.stubEnv('INSTAGRAM_UNIFIED_APP_SECRET', 'new-app-secret')
    const fetcher = vi.fn()
      .mockResolvedValueOnce(Response.json({ access_token: 'test-token' }))
      .mockResolvedValueOnce(Response.json({ data: [{ id: '321', username: 'vigent.ir' }] }))
    vi.stubGlobal('fetch', fetcher)
    await expect(connectUnifiedInstagram('code')).resolves.toBeNull()
    expect(fetcher).toHaveBeenCalledTimes(2)
  })

  it('returns only through vigent.me and updates the existing channel after subscription', async () => {
    vi.stubEnv('INSTAGRAM_APP_SECRET', 'existing-app-secret')
    vi.stubEnv('INSTAGRAM_UNIFIED_APP_SECRET', 'new-app-secret')
    vi.stubEnv('ENCRYPTION_KEY', '11'.repeat(32))
    mocks.user.mockResolvedValue(null)
    const account = { id: '17841473935194423', username: 'vigent.ir' }
    const state = signState({
      userId: owner.id, workspaceId: owner.workspaceId, agentId: 'agent', nonce: 'nonce-test-123456789',
      account: { mode: 'reconnect', channelId: UNIFIED_CHANNEL_ID }, provider: 'unified', returnTo: '/instagram',
    })
    const callback = new URL('https://vigent.me/api/instagram/oauth/callback')
    callback.search = new URLSearchParams({ state, code: 'private-meta-code' }).toString()
    const fetcher = vi.fn()
      .mockResolvedValueOnce(Response.json({ access_token: 'test-token' }))
      .mockResolvedValueOnce(Response.json({ data: [account] }))
      .mockResolvedValueOnce(Response.json(account))
      .mockResolvedValueOnce(Response.json({ success: true }))
    vi.stubGlobal('fetch', fetcher)

    const wrongDomain = new URL(callback)
    wrongDomain.hostname = 'vigent.ir'
    expect((await GET(new Request(wrongDomain))).status).toBe(404)
    expect(fetcher).not.toHaveBeenCalled()
    expect((await GET(new Request(callback))).headers.get('location')).toContain('panel.vigent.me/instagram?ig_error=state')
    expect(mocks.save).not.toHaveBeenCalled()

    mocks.user.mockResolvedValue(owner)
    mocks.consumeState.mockResolvedValueOnce(true).mockResolvedValue(false)
    mocks.save.mockResolvedValue({ ok: true, channel: { id: UNIFIED_CHANNEL_ID, accountKey: 'primary' }, replacedConfig: null })
    expect((await GET(new Request(callback))).headers.get('location')).toContain('panel.vigent.me/instagram?ig_connected=1')
    expect(mocks.save).toHaveBeenCalledWith(expect.objectContaining({
      choice: { mode: 'reconnect', channelId: UNIFIED_CHANNEL_ID },
      config: expect.objectContaining({ oauthProvider: 'UNIFIED', igUserId: account.id }),
      webhookUrl: 'https://vigent.me/api/webhook/instagram',
    }))
    expect((await GET(new Request(callback))).headers.get('location')).toContain('ig_error=state')
    expect(mocks.save).toHaveBeenCalledTimes(1)
  })
})
