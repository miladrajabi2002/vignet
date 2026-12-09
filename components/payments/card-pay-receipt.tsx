'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { CardPayCardView } from '@/components/commerce/card-pay-view'
import { CardPayOwnerActions } from '@/components/payments/card-pay-owner-actions'
import { tehranClock, useLater, STAMP_BEAT_MS } from '@/components/payments/payment-review-sheet'
import { reloadOwnerPayment, useOwnerPayment } from '@/components/payments/use-owner-payment'
import { PAY_TTL_MINUTES } from '@/lib/payments/card/settings'
import type { CardPayStatus, CardPayView } from '@/lib/payments/card/pay-card'

/**
 * The payment card in the owner's thread (owner's call, 2026-12-10): the bank
 * card as the customer sees it, «سفارش …» and «کارت‌به‌کارت» on top, then
 * only the exact amount in rials, large, with one line on where it stands
 * (no rows to copy: the owner does not transfer), the live state in the
 * owner's words and the
 * decisions under it: «تأیید دستی» and «لغو» while it waits for the transfer,
 * «واریز رسیده» and «نیامده، رد» once the customer says they paid, a late
 * confirm once it closed unpaid. Paid: the green panel says how it was
 * confirmed.
 *
 * The state follows the owner's live payment (useOwnerPayment, shared with
 * the bar over the thread), so a bank SMS turns it without a reload.
 */
export function CardPayReceipt({ card, locale }: { card: CardPayView; locale: 'fa' | 'en' }) {
	const fa = locale !== 'en'
	const router = useRouter()
	const later = useLater()
	const { payment, missing } = useOwnerPayment(card.authority)
	const server: CardPayStatus = payment?.status ?? card.status
	// A decision shows at once; the poller catches up a beat later.
	const [optimistic, setOptimistic] = useState<{ from: CardPayStatus; to: CardPayStatus } | null>(null)
	const status = optimistic && optimistic.from === server ? optimistic.to : server

	const deadline = Date.parse(payment?.expiresAt ?? card.expiresAt)
	const sentAt = Number.isFinite(deadline) ? tehranClock(new Date(deadline - PAY_TTL_MINUTES * 60_000).toISOString(), fa) : null
	const paidNote = status === 'PAID'
		? [
			payment?.confirmedBy === 'AUTO' && server === 'PAID' ? (fa ? 'خودکار، با پیامک بانک' : 'By the bank SMS') : (fa ? 'با تأیید شما' : 'Confirmed by you'),
			tehranClock(payment?.paidAt, fa),
		].filter(Boolean).join(' · ')
		: undefined

	// One line under the amount, in the slim receipt's words.
	const detail = status === 'PENDING'
		? [sentAt ? (fa ? `فرستاده ${sentAt}` : `Sent ${sentAt}`) : null, fa ? 'با پیامک بانک خودکار تأیید می‌شود.' : 'The bank SMS confirms it by itself.'].filter(Boolean).join(' · ')
		: status === 'CLAIMED'
			? (fa ? `مشتری ${tehranClock(payment?.claimedAt, fa) ?? ''} گفت واریز کرده؛ پیامک بانک نرسیده.` : `The customer said${payment?.claimedAt ? ` at ${tehranClock(payment.claimedAt, fa)}` : ''} they paid; no bank SMS yet.`).replace(/\s{2,}/g, ' ')
			: undefined

	// No payment to act on (trashed, or another workspace's preview): the card only shows.
	const canAct = Boolean(payment) && !missing
	const heldUntil = payment && Date.parse(payment.holdUntil) > Date.now() ? tehranClock(payment.holdUntil, fa) : null

	return (
		<CardPayCardView
			card={card}
			owner
			live={false}
			canClaim={false}
			status={status}
			paidNote={paidNote}
			detail={detail}
			actions={canAct ? (current) => (
				<CardPayOwnerActions
					authority={card.authority}
					status={current}
					heldUntil={heldUntil}
					onStatus={(next) => {
						setOptimistic({ from: server, to: next })
						reloadOwnerPayment(card.authority)
						// The bar over the thread, the dock and the inbox move with it.
						later(STAMP_BEAT_MS, () => router.refresh())
					}}
				/>
			) : undefined}
		/>
	)
}
