import { describe, expect, it } from 'vitest'
import { bookingReceiptFrom } from '@/lib/conversations/activity'

/** W7: the booking card shows only what the booking tool's own result said. */
describe('booking receipt facts', () => {
	it('keeps the service, day, time and status from a confirmed booking', () => {
		expect(bookingReceiptFrom({ ok: true, service: 'کوتاهی مو', dateLabel: 'جمعه ۱۷ آذر', localTime: '17:00', status: 'CONFIRMED', location: 'شعبه ۲' }))
			.toEqual({ service: 'کوتاهی مو', date: 'جمعه ۱۷ آذر', time: '17:00', status: 'CONFIRMED' })
	})

	it('marks a booking held for a deposit and a moved one', () => {
		expect(bookingReceiptFrom({ ok: true, service: 'ماساژ', dateLabel: 'شنبه', localTime: '10:30', status: 'AWAITING_PAYMENT' })?.status).toBe('AWAITING_PAYMENT')
		expect(bookingReceiptFrom({ ok: true, rescheduled: true, service: 'ماساژ', dateLabel: 'شنبه', localTime: '11:00' }))
			.toEqual({ service: 'ماساژ', date: 'شنبه', time: '11:00', rescheduled: true })
	})

	it('stores no customer details and drops unknown statuses', () => {
		const receipt = bookingReceiptFrom({ service: 'x', dateLabel: 'd', localTime: 't', status: 'NO_SHOW', customerName: 'سارا', customerPhone: '09120000000' })
		expect(receipt).toEqual({ service: 'x', date: 'd', time: 't' })
	})

	it('records nothing without the three facts', () => {
		expect(bookingReceiptFrom({ ok: true, service: 'x' })).toBeNull()
		expect(bookingReceiptFrom(null)).toBeNull()
	})
})
