import type { NextAuthConfig } from 'next-auth'
import { NextIntlClientProvider } from 'next-intl'
import type { NextRequest } from 'next/server'
import { createElement, type ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  browserCookies: new Map<string, string>(),
  grants: new Map<string, string>(),
  host: 'panel.vigent.ir',
  findUser: vi.fn(),
  createWorkspace: vi.fn(),
  createUser: vi.fn(),
  verifyPhone: vi.fn(),
  verifyEmail: vi.fn(),
  cookieSet: vi.fn(),
}))

vi.mock('next-auth', async () => {
  // Run the Auth.js handlers without the Next.js adapter's bundler-only imports.
  const { Auth } = await import('@auth/core')
  return {
    default: (config: (req: Request) => Promise<NextAuthConfig>) => {
      const handle = async (req: NextRequest | Request) => Auth(req, {
        ...await config(req),
        secret: 'synthetic-test-secret-for-pending-signup',
        basePath: '/api/auth',
      })
      return { handlers: { GET: handle, POST: handle } }
    },
  }
})
vi.mock('next/headers', () => ({
  headers: async () => new Headers({ host: mocks.host }),
  cookies: async () => ({
    get: (key: string) => ({ value: mocks.browserCookies.get(key) }),
    set: mocks.cookieSet,
  }),
}))
vi.mock('next-intl/server', () => ({
  getLocale: async () => mocks.browserCookies.get('vigent_locale') ?? (mocks.host.endsWith('.me') ? 'en' : 'fa'),
}))
vi.mock('@/lib/redis', () => ({
  getRedis: () => ({
    set: async (key: string, value: string) => mocks.grants.set(key, value),
    get: async (key: string) => mocks.grants.get(key) ?? null,
    del: async (key: string) => Number(mocks.grants.delete(key)),
  }),
}))
vi.mock('@/lib/prisma', () => ({
  prisma: {
    user: { findUnique: mocks.findUser, update: vi.fn() },
    loginEvent: { create: vi.fn() },
    $transaction: (callback: (tx: unknown) => unknown) => callback({
      workspace: { create: mocks.createWorkspace },
      user: { create: mocks.createUser },
    }),
  },
}))
vi.mock('@/lib/security/otp-attempts', () => ({ allowOtpVerificationAttempt: async () => true }))
vi.mock('@/lib/sms/ippanel', () => ({
  isOTPValid: async () => true,
  verifyOTP: mocks.verifyPhone,
  sendWelcomeSms: vi.fn(),
}))
vi.mock('@/lib/auth/email-otp', async (importOriginal) => ({
  ...await importOriginal<typeof import('@/lib/auth/email-otp')>(),
  isEmailOTPValid: async () => true,
  verifyEmailOTP: mocks.verifyEmail,
}))
vi.mock('@/lib/errors/capture', () => ({
  persistLog: vi.fn(),
  captureError: vi.fn(),
  captureWarning: vi.fn(),
}))

import { handlers } from '@/auth'
import LoginPage from '@/app/(app)/(auth)/login/page'
import { DELETE, POST } from '@/app/api/auth/otp/check/route'
import fa from '@/messages/fa.json'

const phone = '09123456789'
const code = '123456'
const name = 'Sara Ahmadi'
const loginPage = () => LoginPage({ searchParams: Promise.resolve({ plan: 'PRO' }) })
async function loginForm() {
  // The page renders the form directly.
  return await loginPage() as ReactElement<{ channel: string; verifiedContact: string | null; preferredPlan?: string }>
}

async function renderPersianLogin() {
  return renderToStaticMarkup(createElement(NextIntlClientProvider, {
    locale: 'fa',
    messages: { auth: fa.auth },
    timeZone: 'Asia/Tehran',
    children: await loginPage(),
  }))
}

function checkOtp(identity: { phone: string } | { email: string }) {
  return POST(new Request(`http://${mocks.host}/api/auth/otp/check`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...identity, code }),
  }))
}

async function submitName(fields: Record<string, string> = {}) {
  const origin = `http://${mocks.host}`
  const csrf = await handlers.GET(new Request(`${origin}/api/auth/csrf`, {
    headers: { host: mocks.host },
  }) as NextRequest)
  const { csrfToken } = await csrf.json()
  const cookie = csrf.headers.getSetCookie().map((value) => value.split(';')[0]).join('; ')
  return handlers.POST(new Request(`${origin}/api/auth/callback/credentials`, {
    method: 'POST',
    headers: { cookie, host: mocks.host, 'X-Auth-Return-Redirect': '1' },
    body: new URLSearchParams({ name, csrfToken, ...fields }),
  }) as NextRequest)
}

beforeEach(() => {
  vi.resetAllMocks()
  vi.stubEnv('AUTH_COOKIE_DOMAIN', '')
  vi.stubEnv('AUTH_COOKIE_DOMAIN_EN', '')
  mocks.host = 'panel.vigent.ir'
  mocks.browserCookies.clear()
  mocks.grants.clear()
  mocks.findUser.mockResolvedValue(null)
  mocks.verifyPhone.mockResolvedValue(true)
  mocks.verifyEmail.mockResolvedValue(true)
  mocks.createWorkspace.mockResolvedValue({ id: 'workspace-1' })
  mocks.createUser.mockImplementation(async ({ data }) => ({ id: 'user-1', ...data }))
  mocks.cookieSet.mockImplementation((key: string, value: string, options: { maxAge: number }) => {
    if (options.maxAge === 0) mocks.browserCookies.delete(key)
    else mocks.browserCookies.set(key, value)
  })
})

afterEach(() => vi.unstubAllEnvs())

describe('verified registration', () => {
  it('resumes on reload and exchanges the verification for a login for the verified contact', async () => {
    const verified = await checkOtp({ phone })
    expect(await verified.json()).toMatchObject({ ok: true, isNewUser: true })
    expect(mocks.cookieSet).toHaveBeenCalledWith(
      expect.any(String), expect.stringMatching(/^[a-f0-9]{64}$/), expect.objectContaining({ httpOnly: true }),
    )
    expect((await loginForm()).props).toMatchObject({ verifiedContact: phone, preferredPlan: 'PRO' })
    expect(await renderPersianLogin()).toContain(fa.auth.profileTitle)
    expect(mocks.createUser).not.toHaveBeenCalled()

    const savedCookie = Array.from(mocks.browserCookies.entries())
    const response = await submitName({ phone: '09129999999' })
    expect(response.headers.getSetCookie()).toEqual(expect.arrayContaining([
      expect.stringMatching(/authjs\.session-token=.+/),
    ]))
    expect(mocks.createUser).toHaveBeenCalledExactlyOnceWith({
      data: { phone: '+989123456789', language: 'fa', name, workspaceId: 'workspace-1', platformRole: 'USER' },
    })
    expect(mocks.verifyPhone).toHaveBeenCalledExactlyOnceWith('+989123456789', code)
    expect((await loginForm()).props.verifiedContact).toBeNull()

    for (const [key, value] of savedCookie) mocks.browserCookies.set(key, value)
    expect((await (await submitName()).json()).url).toContain('error=CredentialsSignin')
  })

  it('revokes verification on change of number and stays on the contact step on reload', async () => {
    await checkOtp({ phone })
    expect((await DELETE()).status).toBe(204)
    expect(await renderPersianLogin()).toContain(fa.auth.title)
    expect(mocks.grants.size).toBe(0)
    expect((await (await submitName()).json()).url).toContain('error=CredentialsSignin')
    expect(mocks.createUser).not.toHaveBeenCalled()
  })

  it('also restores the name step for email registration', async () => {
    mocks.host = 'panel.vigent.me'
    await checkOtp({ email: 'Sara@Example.com' })
    expect((await loginForm()).props).toMatchObject({ channel: 'email', verifiedContact: 'sara@example.com' })
    expect(mocks.verifyEmail).toHaveBeenCalledExactlyOnceWith('sara@example.com', code)
  })

  it('starts an email account in Persian on an Iranian device clock and in English abroad', async () => {
    mocks.host = 'panel.vigent.me'
    await checkOtp({ email: 'sara@example.com' })
    await submitName({ email: 'sara@example.com', timeZone: 'Asia/Tehran', languages: 'en-US,en' })
    expect(mocks.createUser).toHaveBeenCalledWith({ data: expect.objectContaining({ email: 'sara@example.com', language: 'fa' }) })

    mocks.createUser.mockClear()
    await checkOtp({ email: 'john@example.com' })
    await submitName({ email: 'john@example.com', timeZone: 'Europe/London', languages: 'en-GB' })
    expect(mocks.createUser).toHaveBeenCalledWith({ data: expect.objectContaining({ email: 'john@example.com', language: 'en' }) })
  })

  it('uses the same SMS sign-in for the Persian version on vigent.me', async () => {
    mocks.host = 'panel.vigent.me'
    mocks.browserCookies.set('vigent_locale', 'fa')
    expect(await renderPersianLogin()).not.toContain('Sign in with email')
    await checkOtp({ phone })
    expect((await loginForm()).props).toMatchObject({ channel: 'phone', verifiedContact: phone })
  })

  it('accepts the prior registration form when it sends the code again', async () => {
    await checkOtp({ phone })
    const response = await submitName({ phone, code })
    expect(response.headers.getSetCookie()).toEqual(expect.arrayContaining([
      expect.stringMatching(/authjs\.session-token=.+/),
    ]))
    expect(mocks.verifyPhone).toHaveBeenCalledOnce()
  })

  it('leaves the login form at the start after an incorrect code', async () => {
    mocks.verifyPhone.mockResolvedValueOnce(false)
    expect((await checkOtp({ phone })).status).toBe(401)
    expect((await loginForm()).props.verifiedContact).toBeNull()
  })

  it('keeps the OTP for normal sign-in when the user already exists', async () => {
    mocks.findUser.mockResolvedValue({ id: 'existing-user' })
    const verified = await checkOtp({ phone })
    expect(await verified.json()).toMatchObject({ ok: true, isNewUser: false })
    expect(mocks.verifyPhone).not.toHaveBeenCalled()
    expect(mocks.cookieSet).not.toHaveBeenCalled()
  })
})
