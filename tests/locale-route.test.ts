import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  setCookie: vi.fn(),
  currentUser: vi.fn(),
  updateUser: vi.fn(),
}))

vi.mock('@/lib/session', () => ({ getCurrentUser: mocks.currentUser }))
vi.mock('@/lib/prisma', () => ({ prisma: { user: { update: mocks.updateUser } } }))

vi.mock('next/headers', () => ({
  cookies: vi.fn(async () => ({ set: mocks.setCookie })),
}))

import { POST } from '@/app/api/locale/route'

function request(body: string, contentType = 'application/json') {
  return new Request('https://vigent.ir/api/locale', {
    method: 'POST',
    headers: { 'Content-Type': contentType },
    body,
  })
}

beforeEach(() => {
  mocks.setCookie.mockClear()
  mocks.updateUser.mockClear()
  mocks.currentUser.mockResolvedValue(null)
})

describe('locale preference route', () => {
  it.each(['fa', 'en'])('stores the supported %s locale without a Server Action', async (locale) => {
    const response = await POST(request(JSON.stringify({ locale })))

    expect(response.status).toBe(200)
    expect(response.headers.get('cache-control')).toBe('no-store')
    expect(await response.json()).toEqual({ locale })
    expect(mocks.setCookie).toHaveBeenCalledWith(
      'locale',
      locale,
      expect.objectContaining({ path: '/', httpOnly: true, sameSite: 'lax' }),
    )
  })

  it('rejects unsupported locales without changing the cookie', async () => {
    const response = await POST(request(JSON.stringify({ locale: 'de' })))

    expect(response.status).toBe(400)
    expect(mocks.setCookie).not.toHaveBeenCalled()
  })

  it('rejects malformed JSON and non-JSON requests', async () => {
    expect((await POST(request('{'))).status).toBe(400)
    expect((await POST(request('{}', 'text/plain'))).status).toBe(415)
    expect(mocks.setCookie).not.toHaveBeenCalled()
  })

  it('saves a signed-in choice on the account, so it follows the user to every device', async () => {
    mocks.currentUser.mockResolvedValue({ id: 'user-1', impersonatedByAdmin: false })
    await POST(request(JSON.stringify({ locale: 'en' })))
    expect(mocks.updateUser).toHaveBeenCalledExactlyOnceWith({ where: { id: 'user-1' }, data: { language: 'en' } })
  })

  it('never changes a customer\'s language while an admin views their panel', async () => {
    mocks.currentUser.mockResolvedValue({ id: 'user-1', impersonatedByAdmin: true })
    await POST(request(JSON.stringify({ locale: 'en' })))
    expect(mocks.updateUser).not.toHaveBeenCalled()
  })
})
