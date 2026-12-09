import { describe, expect, it } from 'vitest'
import { isOpenPayment, toOwnerPayment } from '@/lib/payments/card/owner-payment'

const at = '2026-12-09T10:20:00.000Z'

describe('owner view of a payment', () => {
  it('shows the short order code and ISO times', () => {
    const view = toOwnerPayment({
      id: 'p1', authority: 'auth-0001', status: 'CLAIMED', reference: 'ckz8abcdefghijkl7q2kd4', payAmount: 5_580_412,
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
