import { beforeEach, describe, expect, it, vi } from 'vitest'

// Pay first, details after: the Vigent gateway takes the money before the
// order asks for name, phone and address; the details then come in the chat
// (or on the payment page), and only then is the order placed on the store.

type Row = Record<string, unknown> & { id: string; status: string; updatedAt: Date; conversationId: string }
const drafts: Row[] = []
const payments: Array<Record<string, unknown> & { id: string }> = []
const products = [
  { id: 'cream', name: 'کرم آبرسان', price: 1_250_000, stock: null, active: true, attributes: null, externalUrl: null },
]

function matches(row: Record<string, unknown>, where: Record<string, unknown>): boolean {
  return Object.entries(where).every(([key, value]) => {
    if (key === 'OR') return (value as Array<Record<string, unknown>>).some((clause) => matches(row, clause))
    if (value && typeof value === 'object' && !(value instanceof Date)) {
      const condition = value as Record<string, unknown>
      if (Array.isArray(condition.in)) return condition.in.includes(row[key])
      return true // gt / not: time windows, not under test here
    }
    return row[key] === value
  })
}
const newest = <T extends { updatedAt?: unknown }>(rows: T[]) => [...rows].sort((a, b) => new Date(String(b.updatedAt)).getTime() - new Date(String(a.updatedAt)).getTime())

vi.mock('@/lib/prisma', () => ({
  prisma: {
    orderDraft: {
      findMany: vi.fn(async ({ where }: { where: Record<string, unknown> }) => newest(drafts.filter((row) => matches(row, where)))),
      findFirst: vi.fn(async ({ where }: { where: Record<string, unknown> }) => newest(drafts.filter((row) => matches(row, where)))[0] ?? null),
      findUnique: vi.fn(async ({ where }: { where: { id: string } }) => drafts.find((row) => row.id === where.id) ?? null),
      updateMany: vi.fn(async () => ({ count: 1 })),
      update: vi.fn(async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        const row = drafts.find((item) => item.id === where.id)!
        Object.assign(row, data, { updatedAt: new Date() })
        return row
      }),
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const row = { id: `d${drafts.length + 1}`, updatedAt: new Date(), ...data } as Row
        drafts.push(row)
        return row
      }),
    },
    product: {
      findMany: vi.fn(async ({ where }: { where: { id: { in: string[] } } }) => products.filter((product) => where.id.in.includes(product.id))),
    },
    cardPayment: {
      findFirst: vi.fn(async ({ where }: { where: Record<string, unknown> }) => payments.find((row) => matches(row, where)) ?? null),
      update: vi.fn(async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => Object.assign(payments.find((row) => row.id === where.id)!, data)),
    },
    conversation: { findUnique: vi.fn(async () => ({ id: 'c1', agentId: 'a', channel: 'INSTAGRAM', externalId: 'ig-1' })) },
    $executeRaw: vi.fn(async () => 1),
  },
}))

const issueCardPayForDraft = vi.hoisted(() => vi.fn())
vi.mock('@/lib/payments/card/service', () => ({ issueCardPayForDraft }))
vi.mock('@/lib/crm/confirmed-customer', () => ({ recordConfirmedCustomer: vi.fn(async () => 'contact-1') }))
const recordPaidCustomer = vi.hoisted(() => vi.fn(async () => {}))
vi.mock('@/lib/payments/card/fulfilment', () => ({ recordPaidCustomer }))
const placeCardOrderOnStore = vi.hoisted(() => vi.fn(async () => 'placed'))
vi.mock('@/lib/payments/card/store-order', () => ({ placeCardOrderOnStore }))
const notifyWorkspace = vi.hoisted(() => vi.fn(async () => {}))
vi.mock('@/lib/notifications/create', () => ({ notifyWorkspace }))
const deliverAssistantNotice = vi.hoisted(() => vi.fn(async () => 'sent'))
vi.mock('@/lib/commerce/checkout-service', () => ({ deliverAssistantNotice, lastCustomerLang: async () => 'fa' }))

import { resolveOrderCaptureTurn, type OrderCaptureTurnParams } from '@/lib/commerce/order-service'
import { applyPaidDetails, detailsAskAfterPayment } from '@/lib/payments/card/paid-details'
import { DEFAULT_PAY_GATEWAY_SETTINGS } from '@/lib/payments/card/settings'
import { regexOrderSignals } from './support/regex-reading'

const cardPay = { workspaceId: 'w', settings: DEFAULT_PAY_GATEWAY_SETTINGS, maxAmount: 50_000_000 }

function params(message: string, overrides: Partial<OrderCaptureTurnParams> = {}): OrderCaptureTurnParams {
  return {
    signals: regexOrderSignals(message, overrides.lastAssistantText ?? null),
    enabled: true,
    workspaceId: 'w',
    agentId: 'a',
    conversationId: 'c1',
    contactId: null,
    channel: 'INSTAGRAM',
    message,
    lang: 'fa',
    catalogProducts: [],
    recentCardIds: ['cream'],
    activeEntityId: null,
    variantHint: null,
    lastAssistantText: null,
    prefill: { name: null, phone: null, city: null, address: null },
    restockEnabled: false,
    checkout: null,
    cardPay,
    ...overrides,
  }
}

/** The gateway issued a card, then the bank's SMS confirmed it. */
function markPaid(draftId: string) {
  const row = drafts.find((item) => item.id === draftId)!
  Object.assign(row, { status: 'PAID', checkoutMode: 'CARD_TRANSFER', paidAt: new Date(), expecting: null, updatedAt: new Date() })
  payments.push({ id: 'pay1', orderDraftId: draftId, status: 'PAID', customerName: null, customerPhone: null })
}

beforeEach(() => {
  drafts.length = 0
  payments.length = 0
  vi.clearAllMocks()
  issueCardPayForDraft.mockImplementation(async (input: { draftId: string; needsDetails?: boolean }) => {
    const row = drafts.find((item) => item.id === input.draftId)!
    Object.assign(row, { status: 'AWAITING_TRANSFER', checkoutMode: 'CARD_TRANSFER' })
    return { text: `کارت ${input.needsDetails ? '(needsDetails)' : ''}`, view: {} }
  })
})

describe('pay first, details after', () => {
  it('summarizes without asking for details, then issues the card flagged for details', async () => {
    const start = await resolveOrderCaptureTurn(params('میخوام همینو بخرم'))
    expect(start.kind).toBe('reply')
    const text = start.kind === 'reply' ? start.text : ''
    expect(text).toContain('خلاصهٔ سفارشتون')
    expect(text).not.toContain('شماره موبایل')
    expect(text).toContain('بعد از پرداخت')

    const confirm = await resolveOrderCaptureTurn(params('بله'))
    expect(confirm.kind === 'reply' && confirm.text).toContain('(needsDetails)')
    expect(issueCardPayForDraft).toHaveBeenCalledWith(expect.objectContaining({ needsDetails: true, customerName: null }))
  })

  it('after payment, one message with name, phone and address completes the order and places it', async () => {
    await resolveOrderCaptureTurn(params('میخوام همینو بخرم'))
    await resolveOrderCaptureTurn(params('بله'))
    markPaid(drafts[0].id)

    const ask = await detailsAskAfterPayment(drafts[0].id, 'fa')
    expect(ask).toContain('شماره موبایل')
    expect(drafts[0].expecting).toBe('name')

    const done = await resolveOrderCaptureTurn(params('سارا محمدی 09123456789 تهران، خیابان ولیعصر، کوچه گلستان، پلاک ۱۲', { lastAssistantText: ask }))
    expect(done.kind === 'reply' && done.text).toContain('ثبت شد ✅')
    expect(drafts[0].customerName).toBe('سارا محمدی')
    expect(String(drafts[0].customerPhone)).toContain('9123456789')
    expect(drafts[0].expecting).toBeNull()
    expect(drafts[0].storeSyncAt).toBeInstanceOf(Date)
    await vi.waitFor(() => expect(placeCardOrderOnStore).toHaveBeenCalledWith(drafts[0].id))
    expect(recordPaidCustomer).toHaveBeenCalledTimes(1)
    expect(notifyWorkspace).toHaveBeenCalledWith(expect.objectContaining({ title: expect.stringContaining('مشخصات ارسال') }))
  })

  it('a partial answer asks only for what is left', async () => {
    await resolveOrderCaptureTurn(params('میخوام همینو بخرم'))
    await resolveOrderCaptureTurn(params('بله'))
    markPaid(drafts[0].id)
    await detailsAskAfterPayment(drafts[0].id, 'fa')

    const partial = await resolveOrderCaptureTurn(params('09123456789'))
    const text = partial.kind === 'reply' ? partial.text : ''
    expect(text).not.toContain('شماره موبایل')
    expect(text).toContain('آدرس')
    expect(placeCardOrderOnStore).not.toHaveBeenCalled()
  })

  it('the payment page fills only missing fields and cannot change a completed order', async () => {
    await resolveOrderCaptureTurn(params('میخوام همینو بخرم'))
    await resolveOrderCaptureTurn(params('بله'))
    markPaid(drafts[0].id)
    await detailsAskAfterPayment(drafts[0].id, 'fa')

    const first = await applyPaidDetails(drafts[0].id, { name: 'سارا محمدی', phone: '09123456789', city: 'تهران', address: 'خیابان ولیعصر، پلاک ۱۲' }, 'page')
    expect(first?.kind).toBe('complete')
    expect(deliverAssistantNotice).toHaveBeenCalledTimes(1)

    const again = await applyPaidDetails(drafts[0].id, { name: 'someone else', address: 'elsewhere' }, 'page')
    expect(again?.kind).toBe('complete')
    expect(drafts[0].customerName).toBe('سارا محمدی')
    expect(notifyWorkspace).toHaveBeenCalledTimes(1)
  })

  it('a cart the gateway refuses asks for the details before going to the operator', async () => {
    issueCardPayForDraft.mockResolvedValueOnce({ error: 'NO_CARD' })
    await resolveOrderCaptureTurn(params('میخوام همینو بخرم'))
    const refused = await resolveOrderCaptureTurn(params('بله'))
    expect(refused.kind).toBe('reply')
    expect(refused.kind === 'reply' && refused.text).toContain('شماره موبایل')
    expect(drafts[0].status).toBe('COLLECTING')
    expect(drafts[0].expecting).toBe('name')
  })
})
