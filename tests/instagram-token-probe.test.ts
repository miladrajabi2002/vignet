import { afterEach, describe, expect, it, vi } from 'vitest'
import { probeInstagramToken } from '@/lib/channels/instagram'

const graphError = (code: number, status = 400) =>
  new Response(JSON.stringify({ error: { code, type: 'OAuthException' } }), { status })

/** Answer graph.facebook.com and graph.instagram.com separately. */
function stubHosts(facebook: () => Promise<Response>, instagram: () => Promise<Response>) {
  vi.stubGlobal('fetch', vi.fn((url: string) => (String(url).includes('graph.facebook.com') ? facebook() : instagram())))
}

describe('probeInstagramToken', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('is ok when either host accepts the token', async () => {
    stubHosts(async () => graphError(190, 401), async () => new Response(JSON.stringify({ username: 'shop' })))
    expect(await probeInstagramToken('IGAA-token')).toEqual({ status: 'ok' })
  })

  it('is rejected only when every host answers with an auth error', async () => {
    stubHosts(async () => graphError(190, 401), async () => graphError(190, 401))
    expect(await probeInstagramToken('EAA-token')).toEqual({ status: 'rejected' })
  })

  it('is inconclusive when one host rejects and the other times out', async () => {
    stubHosts(async () => graphError(190, 401), async () => { throw new Error('The operation was aborted due to timeout') })
    expect(await probeInstagramToken('EAA-token')).toMatchObject({ status: 'unreachable' })
  })

  it('treats throttling and Meta outages as inconclusive, not a rejected token', async () => {
    stubHosts(async () => graphError(4), async () => new Response('Service Unavailable', { status: 503 }))
    expect(await probeInstagramToken('EAA-token')).toEqual({ status: 'unreachable', detail: 'HTTP 400 code 4' })
  })
})
