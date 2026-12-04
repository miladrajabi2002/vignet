import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const captureException = vi.fn()
const captureMessage = vi.fn()
const init = vi.fn()

vi.mock('@sentry/node', () => ({
  initWithoutDefaultIntegrations: init,
  dedupeIntegration: () => ({ name: 'Dedupe' }),
  captureException,
  captureMessage,
  flush: vi.fn(async () => true),
  withScope: (fn: (scope: unknown) => void) =>
    fn({ setTag: vi.fn(), setContext }),
}))

const setContext = vi.fn()

async function loadFresh() {
  vi.resetModules()
  return import('@/lib/observability/sentry')
}

describe('reportToSentry', () => {
  const env = { ...process.env }
  beforeEach(() => {
    captureException.mockClear()
    captureMessage.mockClear()
    init.mockClear()
  })
  afterEach(() => {
    process.env = { ...env }
  })

  it('does nothing without SENTRY_DSN', async () => {
    delete process.env.SENTRY_DSN
    vi.stubEnv('NODE_ENV', 'production')
    const { reportToSentry, sentryEnabled } = await loadFresh()
    expect(sentryEnabled()).toBe(false)
    reportToSentry({ source: 's', value: new Error('x'), message: 'x' })
    await new Promise((r) => setTimeout(r, 10))
    expect(init).not.toHaveBeenCalled()
    expect(captureException).not.toHaveBeenCalled()
    vi.unstubAllEnvs()
  })

  it('initialises once without PII and sends errors and messages', async () => {
    vi.stubEnv('NODE_ENV', 'production')
    process.env.SENTRY_DSN = 'https://public@example.invalid/1'
    process.env.VIGENT_DEPLOYMENT_ID = 'abc123'
    const { reportToSentry, flushSentry } = await loadFresh()
    reportToSentry({ source: 'web:test', value: new Error('boom'), message: 'boom' })
    reportToSentry({ source: 'worker:test', value: 'plain', message: 'plain failure' })
    await flushSentry()
    expect(init).toHaveBeenCalledTimes(1)
    expect(init.mock.calls[0][0]).toMatchObject({
      release: 'abc123',
      dataCollection: { userInfo: false, cookies: false, httpHeaders: false, httpBodies: [], stackFrameVariables: false },
    })
    expect(captureException).toHaveBeenCalledTimes(1)
    expect(captureMessage).toHaveBeenCalledWith('worker:test: plain failure', 'error')
    vi.unstubAllEnvs()
  })

  it('strips personal fields from metadata before sending', async () => {
    vi.stubEnv('NODE_ENV', 'production')
    process.env.SENTRY_DSN = 'https://public@example.invalid/1'
    const { reportToSentry, flushSentry } = await loadFresh()
    setContext.mockClear()
    reportToSentry({
      source: 'auth:otp',
      value: new Error('bad code'),
      message: 'bad code',
      metadata: { identity: '+989120000000', ip: '1.2.3.4', requestId: 'r1', nested: { email: 'a@b.c' } },
    })
    await flushSentry()
    expect(setContext).toHaveBeenCalledWith('metadata', {
      identity: '[removed]',
      ip: '[removed]',
      requestId: 'r1',
      nested: { email: '[removed]' },
    })
    vi.unstubAllEnvs()
  })
})
