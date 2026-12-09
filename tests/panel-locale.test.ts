import { beforeEach, describe, expect, it, vi } from 'vitest'

// The panel's language (i18n/request): the account beats the cookie and the
// host, so a login that came through vigent.ir is not English on panel.vigent.me.
const mocks = vi.hoisted(() => ({
  headers: new Map<string, string>(),
  cookies: new Map<string, string>(),
  account: vi.fn(),
}))

vi.mock('next-intl/server', () => ({ getRequestConfig: (fn: unknown) => fn }))
vi.mock('next/headers', () => ({
  headers: async () => ({ get: (key: string) => mocks.headers.get(key) ?? null }),
  cookies: async () => ({ get: (key: string) => (mocks.cookies.has(key) ? { value: mocks.cookies.get(key) } : undefined) }),
}))
vi.mock('@/lib/account-locale', () => ({ getAccountLocale: mocks.account }))

import requestConfig from '@/i18n/request'

async function locale() {
  const config = await (requestConfig as unknown as (args: { requestLocale: Promise<string | undefined> }) => Promise<{ locale: string }>)({ requestLocale: Promise.resolve(undefined) })
  return config.locale
}

beforeEach(() => {
  mocks.headers.clear()
  mocks.cookies.clear()
  mocks.headers.set('host', 'panel.vigent.me')
  mocks.account.mockResolvedValue(null)
})

describe('panel language', () => {
  it('is Persian for a Persian account on panel.vigent.me with no language cookie', async () => {
    mocks.account.mockResolvedValue('fa')
    expect(await locale()).toBe('fa')
  })

  it('follows the account over a site cookie', async () => {
    mocks.account.mockResolvedValue('en')
    mocks.cookies.set('vigent_locale', 'fa')
    expect(await locale()).toBe('en')
  })

  it('keeps the sign-in page in its own language', async () => {
    mocks.account.mockResolvedValue('en')
    mocks.headers.set('x-vigent-locale', 'fa')
    expect(await locale()).toBe('fa')
  })

  it('falls back to the cookie, then the host, when no one is signed in', async () => {
    mocks.cookies.set('vigent_locale', 'fa')
    expect(await locale()).toBe('fa')
    mocks.cookies.clear()
    expect(await locale()).toBe('en')
    mocks.headers.set('host', 'vigent.ir')
    expect(await locale()).toBe('fa')
  })
})
