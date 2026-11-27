import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  user: vi.fn(),
  connected: vi.fn(),
  createPayment: vi.fn(),
  updatePayment: vi.fn(),
  cardGateway: vi.fn(),
  cryptoGateway: vi.fn(),
  commercialConfig: vi.fn(),
}))

vi.mock('@/lib/session', () => ({ getCurrentUser: mocks.user }))
vi.mock('@/lib/ratelimit', () => ({ rateLimit: async () => true }))
vi.mock('@/lib/prisma', () => ({
  prisma: {
    agentChannel: { count: mocks.connected },
    subscription: { findUnique: async () => null },
    payment: { create: mocks.createPayment, update: mocks.updatePayment },
  },
}))
vi.mock('@/lib/billing/entitlements', () => ({}))
vi.mock('@/lib/billing/instagram-audience', () => ({
  getInstagramAudience: async () => null,
  planFitsAudience: () => true,
  audienceBlockMessage: () => '',
}))
vi.mock('@/lib/billing/plans', () => ({
  getEffectivePlanDefs: async () => ({ STARTER: { priceIRR: 8_900_000, priceUSD: 6 } }),
  isPaidPlan: (plan: string) => plan === 'STARTER',
  PAID_PLANS: ['STARTER'],
  PERIOD_DAYS: 30,
}))
vi.mock('@/lib/platform/commercial-config', () => ({ getPlatformCommercialConfig: mocks.commercialConfig }))
vi.mock('@/lib/billing/vigentpay', () => ({
  vigentPayConfigured: () => true,
  createVigentPayPayment: mocks.cardGateway,
}))
vi.mock('@/lib/billing/nowpayments', () => ({ createNowPaymentsInvoice: mocks.cryptoGateway }))

import { POST } from '@/app/api/billing/checkout/route'

function checkout(gateway: 'VIGENTPAY' | 'NOWPAYMENTS') {
  return POST(new Request('https://vigent.test/api/billing/checkout', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ kind: 'SUBSCRIPTION', plan: 'STARTER', gateway, amountIRR: 1 }),
  }))
}

beforeEach(() => {
  vi.resetAllMocks()
  vi.stubEnv('INSTAGRAM_MULTI_ACCOUNT_WORKSPACE_ID', 'private-workspace')
  mocks.user.mockResolvedValue({ id: 'user', workspaceId: 'private-workspace' })
  mocks.createPayment.mockImplementation(async ({ data }) => ({ id: 'payment', amount: data.amount }))
  mocks.cardGateway.mockResolvedValue({ success: true, paymentLink: '/card', authority: 'card-authority' })
  mocks.cryptoGateway.mockResolvedValue({ success: true, invoiceUrl: '/crypto', invoiceId: 'crypto-invoice' })
  mocks.commercialConfig.mockResolvedValue({ financeUsdToIRR: null })
})

afterEach(() => vi.unstubAllEnvs())

describe('checkout for private Instagram accounts', () => {
  it.each([0, 1, 4])('bills a fixed price at %i connected pages without counting them for renewal', async (connected) => {
    mocks.connected.mockResolvedValue(connected)
    expect((await checkout('VIGENTPAY')).status).toBe(200)
    expect(mocks.createPayment).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ amount: 32_900_000, currency: 'IRR' }),
    }))
    expect(mocks.cardGateway).toHaveBeenCalledWith(expect.objectContaining({ amount: 32_900_000, orderId: 'payment' }))
    expect(mocks.connected).not.toHaveBeenCalled()
  })

  it('uses only the standard price for an ordinary workspace', async () => {
    mocks.user.mockResolvedValue({ id: 'other', workspaceId: 'another-workspace' })
    expect((await checkout('VIGENTPAY')).status).toBe(200)
    expect(mocks.connected).not.toHaveBeenCalled()
    expect(mocks.cardGateway).toHaveBeenCalledWith(expect.objectContaining({ amount: 8_900_000 }))
  })

  it('does not create a crypto invoice without a configured conversion rate', async () => {
    expect((await checkout('NOWPAYMENTS')).status).toBe(400)
    expect(mocks.createPayment).not.toHaveBeenCalled()
    expect(mocks.cryptoGateway).not.toHaveBeenCalled()
  })

  it('adds the converted fee when the workspace can renew by crypto', async () => {
    mocks.commercialConfig.mockResolvedValue({ financeUsdToIRR: 1_000_000 })
    expect((await checkout('NOWPAYMENTS')).status).toBe(200)
    expect(mocks.createPayment).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ amount: 30, currency: 'USD' }),
    }))
    expect(mocks.cryptoGateway).toHaveBeenCalledWith(expect.objectContaining({ amountUsd: 30, orderId: 'payment' }))
  })
})
