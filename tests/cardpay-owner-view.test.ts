import { describe, expect, it } from 'vitest'
import { cardWasReplaced, isOpenPayment, toOwnerPayment } from '@/lib/payments/card/owner-payment'

const at = '2026-12-09T10:20:00.000Z'

describe('card in the thread after a short deposit', () => {
  it('stays current while the payment still asks for its amount by its deadline', () => {
    expect(cardWasReplaced({ amount: 5_580_412, expiresAt: at }, { payAmount: 5_580_412, expiresAt: at })).toBe(false)
  })

  it('is replaced once the payment asks for the rest', () => {
    expect(cardWasReplaced({ amount: 5_580_412, expiresAt: at }, { payAmount: 3_580_412, expiresAt: at })).toBe(true)
  })

  it('is replaced when the deadline moved, even if an older server sends no amount', () => {
    expect(cardWasReplaced({ amount: 5_580_412, expiresAt: at }, { expiresAt: '2026-12-09T10:41:00.000Z' })).toBe(true)
    expect(cardWasReplaced({ amount: 5_580_412, expiresAt: at }, { expiresAt: at })).toBe(false)
  })

  it('never folds a card whose deadline it cannot read', () => {
    expect(cardWasReplaced({ amount: 5_580_412, expiresAt: '' }, { expiresAt: at })).toBe(false)
  })
})

describe('owner view of a payment', () => {
  it('shows the short order code and ISO times', () => {
    const view = toOwnerPayment({
      id: 'p1', authority: 'auth-0001', status: 'CLAIMED', reference: 'ckz8abcdefghijkl7q2kd4', payAmount: 5_580_412, partialAmount: 0,
      customerName: 'سارا', confirmedBy: null, createdAt: new Date(at), expiresAt: new Date(at), holdUntil: new Date(at),
      claimedAt: new Date(at), paidAt: null, resolvedAt: null, card: { bankKey: 'maskan', last4: '2046' },
    })
    expect(view.code).toBe('7Q2KD4')
    expect(view.claimedAt).toBe(at)
    expect(view.last4).toBe('2046')
    expect(isOpenPayment(view.status)).toBe(true)
    expect(isOpenPayment('EXPIRED')).toBe(false)
  })
})
