import { NextRequest, type NextFetchEvent } from 'next/server'
import { describe, expect, it, vi } from 'vitest'

vi.mock('next-auth', () => ({
  default: () => ({
    auth: (forward: (request: NextRequest) => Response) => (request: NextRequest) => {
      const response = new Response(null, forward(request))
      response.headers.append('Set-Cookie', 'authjs.session-token=previous-account; Path=/; HttpOnly')
      return response
    },
  }),
}))

import middleware from '@/middleware'

async function readSession(path: string, headers: HeadersInit, method = 'GET') {
  const req = new NextRequest('http://vigent.test' + path, { method, headers })
  const response = await middleware(req, {} as NextFetchEvent)
  if (!response) throw new Error('Missing middleware response')
  return response
}

describe('dashboard session cookie renewal', () => {
  it('still renews the session on a document navigation', async () => {
    const response = await readSession('/overview', { 'sec-fetch-mode': 'navigate' })
    expect(response.headers.getSetCookie()).toEqual([expect.stringContaining('authjs.session-token=')])
  })

  it.each([
    ['/overview', { rsc: '1', accept: 'text/html' }, 'GET'],
    ['/overview', { 'sec-purpose': 'prefetch', accept: 'text/html' }, 'GET'],
    ['/overview', { 'next-action': 'switch-account', accept: 'text/html' }, 'POST'],
    ['/api/agents/one', { accept: 'text/html' }, 'GET'],
  ] as const)('does not let a background request write a stale cookie on %s', async (path, headers, method) => {
    const response = await readSession(path, headers, method)
    expect(response.headers.getSetCookie()).toEqual([])
    expect(response.headers.get('x-middleware-request-x-pathname')).toBe(path)
  })
})
