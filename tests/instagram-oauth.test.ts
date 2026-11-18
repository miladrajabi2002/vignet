import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  INSTAGRAM_WEBHOOK_FIELDS,
  INSTAGRAM_OPTIONAL_WEBHOOK_FIELDS,
  exchangeForLongLivedToken,
  getInstagramProfile,
  refreshLongLivedToken,
  subscribeIgUserToWebhook,
  unsubscribeIgUserFromWebhook,
} from '@/lib/instagram/oauth'

describe('Instagram webhook subscription', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('fetches and returns both the Graph id and webhook user_id', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        id: '38072185465760663',
        user_id: '17841401976835496',
        username: 'example',
      }),
    })
    vi.stubGlobal('fetch', fetchMock)

    await expect(getInstagramProfile('token-1')).resolves.toMatchObject({
      igUserId: '38072185465760663',
      webhookIgId: '17841401976835496',
      username: 'example',
    })

    const url = new URL(fetchMock.mock.calls[0][0] as string | URL)
    expect(url.searchParams.get('fields')?.split(',')).toContain('user_id')
  })

  it('subscribes only to valid fields and receives story mentions through messages', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ success: true }),
    })
    vi.stubGlobal('fetch', fetchMock)

    const result = await subscribeIgUserToWebhook('ig-user-1', 'token-1')

    expect(result).toEqual([...INSTAGRAM_WEBHOOK_FIELDS, ...INSTAGRAM_OPTIONAL_WEBHOOK_FIELDS])
    expect(INSTAGRAM_WEBHOOK_FIELDS).toContain('messages')
    expect(INSTAGRAM_WEBHOOK_FIELDS).not.toContain('story_mention')

    const [requestUrl, requestInit] = fetchMock.mock.calls[0] as [
      string | URL,
      RequestInit,
    ]
    const url = new URL(requestUrl)

    expect(url.searchParams.get('subscribed_fields')).toBe(
      'messages,messaging_postbacks,comments,mentions,messaging_seen',
    )
    expect(url.searchParams.get('access_token')).toBe('token-1')
    // Bounded request: a stalled Meta connection must not hang the caller.
    expect(requestInit.method).toBe('POST')
    expect(requestInit.signal).toBeInstanceOf(AbortSignal)
  })

  it('retries without read receipts when Meta refuses messaging_seen', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({ ok: false, json: async () => ({ error: { message: 'Invalid field', code: 100 } }) })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ success: true }) })
    vi.stubGlobal('fetch', fetchMock)

    const result = await subscribeIgUserToWebhook('ig-user-1', 'token-1')

    expect(result).toEqual([...INSTAGRAM_WEBHOOK_FIELDS])
    expect(fetchMock).toHaveBeenCalledTimes(2)
    const retryUrl = new URL(fetchMock.mock.calls[1][0] as string | URL)
    expect(retryUrl.searchParams.get('subscribed_fields')).toBe('messages,messaging_postbacks,comments,mentions')
  })

  it('removes the app webhook subscription when an account is disconnected', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ success: true }),
    })
    vi.stubGlobal('fetch', fetchMock)

    await expect(unsubscribeIgUserFromWebhook('ig-user-1', 'token-1')).resolves.toBe(true)

    const [requestUrl, requestInit] = fetchMock.mock.calls[0] as [
      string | URL,
      RequestInit,
    ]
    const url = new URL(requestUrl)
    expect(url.pathname).toContain('/ig-user-1/subscribed_apps')
    expect(url.searchParams.get('access_token')).toBe('token-1')
    // Bounded request: the disconnect path must never hang on a silent Meta.
    expect(requestInit.method).toBe('DELETE')
    expect(requestInit.signal).toBeInstanceOf(AbortSignal)
  })
})

describe('Instagram long-lived token endpoints', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
    vi.unstubAllEnvs()
  })

  it('exchanges the short-lived token with a GET query first (live-verified 2026-10-28)', async () => {
    vi.stubEnv('INSTAGRAM_APP_SECRET', 'app-secret')
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        access_token: 'long-token',
        token_type: 'bearer',
        expires_in: 5_184_000,
      }),
    })
    vi.stubGlobal('fetch', fetchMock)

    await expect(
      exchangeForLongLivedToken('short-token'),
    ).resolves.toMatchObject({ token: 'long-token' })

    const [requestUrl, requestInit] = fetchMock.mock.calls[0] as [
      string | URL,
      RequestInit,
    ]
    const url = new URL(requestUrl)
    expect(String(url.origin + url.pathname)).toBe('https://graph.instagram.com/access_token')
    expect(url.searchParams.get('grant_type')).toBe('ig_exchange_token')
    expect(url.searchParams.get('client_secret')).toBe('app-secret')
    expect(url.searchParams.get('access_token')).toBe('short-token')
    expect(requestInit.method).toBe('GET')
  })

  it('names both the GET and the POST answer when the exchange fails both ways', async () => {
    vi.stubEnv('INSTAGRAM_APP_SECRET', 'app-secret')
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, status: 400, json: async () => ({ error: { message: 'Unsupported request - method type: get' } }) })
      .mockResolvedValueOnce({ ok: false, status: 400, json: async () => ({ error: { message: 'Session has expired' } }) })
    vi.stubGlobal('fetch', fetchMock)

    const failure = exchangeForLongLivedToken('short-token')
    await expect(failure).rejects.toThrow(/GET 400 .*method type: get.* · POST 400 .*Session has expired/)
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('refreshes the long-lived token with a GET query first (live-verified 2026-10-28)', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        access_token: 'refreshed-token',
        token_type: 'bearer',
        expires_in: 5_184_000,
      }),
    })
    vi.stubGlobal('fetch', fetchMock)

    await expect(refreshLongLivedToken('long-token')).resolves.toMatchObject({
      token: 'refreshed-token',
    })

    const [requestUrl, requestInit] = fetchMock.mock.calls[0] as [
      string | URL,
      RequestInit,
    ]
    const url = new URL(requestUrl)
    expect(String(url.origin + url.pathname)).toBe(
      'https://graph.instagram.com/refresh_access_token',
    )
    expect(url.searchParams.get('grant_type')).toBe('ig_refresh_token')
    expect(url.searchParams.get('access_token')).toBe('long-token')
    expect(requestInit.method).toBe('GET')
  })
})
