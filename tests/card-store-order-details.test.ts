import { describe, expect, it, vi } from 'vitest'

// Pay first: a paid card order without the customer's details is not placed
// on the store yet; paid-details.ts schedules it again once they are in.

const draft = {
  id: 'd1', code: 'A7K2Q9', checkoutMode: 'CARD_TRANSFER', status: 'PAID', externalOrderId: null, storeSyncAt: new Date(),
  items: [{ productId: 'p', name: 'کرم', quantity: 1, unitPrice: 100 }], customerName: null, customerPhone: null, city: null, address: null,
}
const update = vi.hoisted(() => vi.fn(async () => ({})))
vi.mock('@/lib/prisma', () => ({ prisma: { orderDraft: { findUnique: vi.fn(async () => draft), update } } }))
const findCheckoutIntegration = vi.hoisted(() => vi.fn())
vi.mock('@/lib/commerce/checkout-service', () => ({
  findCheckoutIntegration,
  parseDraftItems: (items: unknown) => items,
  storeLinesForItems: vi.fn(),
  customerBlock: vi.fn(),
}))
const callStore = vi.hoisted(() => vi.fn())
vi.mock('@/lib/commerce/store-api', () => ({ callStore, StoreApiError: class extends Error {} }))

import { placeCardOrderOnStore } from '@/lib/payments/card/store-order'

describe('card order placement waits for the details', () => {
  it('skips a paid order with no name, phone or address and clears its schedule', async () => {
    expect(await placeCardOrderOnStore('d1')).toBe('skipped')
    expect(update).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ storeSyncAt: null }) }))
    expect(findCheckoutIntegration).not.toHaveBeenCalled()
    expect(callStore).not.toHaveBeenCalled()
  })
})
