import { describe, expect, it, vi } from 'vitest'
import { sendCardPay } from '@/lib/channels/card-pay-delivery'
import {
  cardPayInvoiceText,
  cardPayLinkLabel,
  cardPayMarker,
  composeCardPayMessage,
  composeCardPayNotice,
  parseCardPayDirective,
  type CardPayView,
} from '@/lib/payments/card/pay-card'
import { readPayGatewaySettings } from '@/lib/payments/card/settings'
import {
  composeDetailsAfterPayment,
  composeOrderSummary,
  missingDeliverySlots,
  missingOrderSlots,
  type OrderDraftState,
} from '@/lib/commerce/order-capture'

const card: CardPayView = {
  code: 'A7K2Q9',
  authority: 'auth-12345678',
  url: 'https://vigent.ir/pay/auth-12345678',
  bankKey: 'mellat',
  pan: '6104337812345678',
  holder: 'Sara',
  amount: 1_250_430,
  expiresAt: new Date(Date.now() + 20 * 60_000).toISOString(),
  claim: true,
  status: 'PENDING',
  lang: 'fa',
}

function draft(overrides: Partial<OrderDraftState> = {}): OrderDraftState {
  return {
    code: 'A7K2Q9',
    status: 'COLLECTING',
    items: [{ productId: 'p1', variationId: null, name: 'کرم', variant: null, quantity: 1, unitPrice: 500_000, url: null, maxQuantity: null }],
    customerName: null,
    customerPhone: null,
    city: null,
    address: null,
    postalCode: null,
    note: null,
    expecting: null,
    ...overrides,
  }
}

describe('gateway setting: payment in DMs', () => {
  it('defaults to the payment-page link and keeps an explicit card choice', () => {
    expect(readPayGatewaySettings(null).dmDelivery).toBe('link')
    expect(readPayGatewaySettings({ dmDelivery: 'card' }).dmDelivery).toBe('card')
    expect(readPayGatewaySettings({ dmDelivery: 'nonsense' }).dmDelivery).toBe('link')
  })

  it('carries the delivery mode and pay-first flag through the chat marker', () => {
    const parsed = parseCardPayDirective(`hi\n${cardPayMarker({ ...card, delivery: 'link', needsDetails: true })}`)
    expect(parsed.cardPay?.delivery).toBe('link')
    expect(parsed.cardPay?.needsDetails).toBe(true)
  })
})

describe('sendCardPay on messengers', () => {
  it('link mode sends one invoice with a button and never the card number', async () => {
    const sendText = vi.fn(async () => {})
    const sendCardPayLink = vi.fn(async () => {})
    const sendCardPayCard = vi.fn(async () => {})
    await sendCardPay({ sendText, sendCardPayLink, sendCardPayCard }, 'chat', { ...card, delivery: 'link' })
    expect(sendCardPayLink).toHaveBeenCalledTimes(1)
    expect(sendCardPayCard).not.toHaveBeenCalled()
    expect(sendText).not.toHaveBeenCalled()
  })

  it('link mode without buttons falls back to the invoice text with the URL', async () => {
    const texts: string[] = []
    await sendCardPay({ sendText: async (_chat, text) => { texts.push(text) } }, 'chat', { ...card, delivery: 'link' })
    expect(texts).toHaveLength(1)
    expect(texts[0]).toContain(card.url)
    expect(texts[0]).not.toContain(card.pan)
  })

  it('card mode keeps the copyable card number and amount', async () => {
    const texts: string[] = []
    await sendCardPay({ sendText: async (_chat, text) => { texts.push(text) } }, 'chat', { ...card, delivery: 'card' })
    expect(texts).toContain(card.pan)
    expect(texts).toContain(String(card.amount * 10))
  })

  it('names the button «تکمیل سفارش» for orders and «پرداخت» for deposits (Instagram ≤ 20 chars)', () => {
    expect(cardPayLinkLabel(card)).toBe('تکمیل سفارش')
    expect(cardPayLinkLabel({ ...card, title: 'بیعانهٔ نوبت' })).toBe('پرداخت')
    expect(cardPayLinkLabel({ ...card, lang: 'en' }).length).toBeLessThanOrEqual(20)
  })

  it('the invoice says the address comes after the payment when it does', () => {
    expect(cardPayInvoiceText({ ...card, needsDetails: true })).toContain('بعد از واریز')
    expect(cardPayInvoiceText(card)).not.toContain(card.pan)
  })
})

describe('pay first, details after', () => {
  it('asks only for the product before a gateway payment', () => {
    expect(missingOrderSlots(draft(), false, true)).toEqual([])
    expect(missingOrderSlots(draft(), false, false)).toEqual(['name', 'phone', 'address'])
    expect(missingOrderSlots(draft({ items: [] }), false, true)).toEqual(['product'])
  })

  it('a service order (nothing shipped) needs no address after the payment', () => {
    const service = draft({ items: [{ ...draft().items[0], shipped: false }] })
    expect(missingDeliverySlots(service)).toEqual(['name', 'phone'])
  })

  it('the summary has no empty customer line and says details come after paying', () => {
    const summary = composeOrderSummary(draft({ status: 'AWAITING_CONFIRM' }), 'fa', false, null, false, true, true)
    expect(summary).not.toContain('👤')
    expect(summary).toContain('بعد از پرداخت')
  })

  it('the paid notice does not say «being prepared» while the address is missing, then asks for it', () => {
    const notice = composeCardPayNotice({ status: 'PAID', code: 'A7K2Q9', amount: 500_000, lang: 'fa', detailsPending: true })
    expect(notice).not.toContain('آماده‌سازی')
    const ask = composeDetailsAfterPayment(draft(), ['name', 'phone', 'address'], 'fa', { first: true })
    expect(ask).toContain('شماره موبایل')
    expect(ask).toContain('صفحهٔ پرداخت')
  })

  it('the card message is channel-neutral and mentions the details step', () => {
    const message = composeCardPayMessage({ ...card, needsDetails: true })
    expect(message).not.toContain('کارت زیر')
    expect(message).toContain('بعد از پرداخت')
  })
})
