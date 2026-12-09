'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { ChevronLeft, ChevronRight } from '@/components/ui/icons'
import { BankMark } from '@/components/payments/bank-card'
import { PaymentStatusChip, paymentStatusLabel } from '@/components/payments/payment-status-chip'
import { buttonClass } from '@/components/ui/button-styles'
import { PaymentReviewDialog, formatToman, tehranClock, useLater, STAMP_BEAT_MS } from '@/components/payments/payment-review-sheet'
import { reloadOwnerPayment, useOwnerPayment } from '@/components/payments/use-owner-payment'
import { bankByKey } from '@/lib/payments/card/bins'
import { displayOrderCode } from '@/lib/commerce/order-ref'
import { PAY_TTL_MINUTES } from '@/lib/payments/card/settings'
import type { CardPayStatus, CardPayView } from '@/lib/payments/card/pay-card'
import { cn } from '@/lib/utils'

const TTL_MS = PAY_TTL_MINUTES * 60_000

/** Minutes left (rounded up), ticking every 15 s while a payment is open. */
function useMinutesLeft(expiresAt: string, running: boolean) {
	const [left, setLeft] = useState<number | null>(null)
	useEffect(() => {
		const end = Date.parse(expiresAt)
		if (!running || !Number.isFinite(end)) { setLeft(null); return }
		const update = () => setLeft(Math.max(0, end - Date.now()))
		update()
		const timer = window.setInterval(update, 15_000)
		return () => window.clearInterval(timer)
	}, [expiresAt, running])
	return left
}

/**
 * The payment card in the owner's thread, as a slim receipt (P1-A): the bank,
 * the order code, where it stands, the amount in tomans, which card and when,
 * and a deadline bar that empties slowly. No card number, no copy buttons and
 * no decision buttons: the owner does not transfer the money. A tap opens the
 * decision sheet; while the customer says they paid, a «بررسی» in the shared
 * secondary button's look sits at its foot.
 */
export function CardPayReceipt({ card, locale }: { card: CardPayView; locale: 'fa' | 'en' }) {
	const fa = locale !== 'en'
	const router = useRouter()
	const later = useLater()
	const triggerRef = useRef<HTMLButtonElement>(null)
	const [open, setOpen] = useState(false)
	const { payment, missing } = useOwnerPayment(card.authority)
	const status: CardPayStatus = payment?.status ?? card.status
	const amount = payment?.payAmount ?? card.amount
	const minutes = useMinutesLeft(payment?.expiresAt ?? card.expiresAt, status === 'PENDING')
	const Chevron = fa ? ChevronLeft : ChevronRight
	const bank = bankByKey(card.bankKey)
	const last4 = card.pan.slice(-4)

	const sentAt = tehranClock(new Date(Date.parse(payment?.expiresAt ?? card.expiresAt) - TTL_MS).toISOString(), fa)
	const toCard = <>{fa ? `به ${bank.fa}` : `To ${bank.en}`} <span dir="ltr" className="font-mono">•• {last4}</span></>
	const dim = status === 'EXPIRED' || status === 'FAILED' || status === 'CANCELLED'
	const heldUntil = payment && Date.parse(payment.holdUntil) > Date.now() ? tehranClock(payment.holdUntil, fa) : null

	const chip = paymentStatusLabel(status, fa)

	const line = status === 'PENDING'
		? <>{toCard}{sentAt ? (fa ? ` · فرستاده ${sentAt}` : ` · sent ${sentAt}`) : null}</>
		: status === 'CLAIMED'
			? (fa ? `مشتری ${tehranClock(payment?.claimedAt, fa) ?? ''} گفت واریز کرده؛ پیامک بانک نرسیده.` : `The customer said at ${tehranClock(payment?.claimedAt, fa) ?? ''} they paid; no bank SMS yet.`).replace(/\s{2,}/g, ' ')
			: status === 'PAID'
				? (payment
					? `${payment.confirmedBy === 'AUTO' ? (fa ? 'خودکار، با پیامک بانک' : 'By the bank SMS') : (fa ? 'با تأیید شما' : 'Confirmed by you')}${payment.paidAt ? ` · ${tehranClock(payment.paidAt, fa)}` : ''}`
					: toCard)
				: status === 'EXPIRED'
					? (heldUntil
						? (fa ? `اگر پیامک بانک تا ${heldUntil} برسد، هنوز خودکار تأیید می‌شود.` : `A bank SMS until ${heldUntil} still confirms it.`)
						: (fa ? 'مهلت پرداخت تمام شد.' : 'The time to pay ran out.'))
					: status === 'FAILED'
						? (fa ? `شما ${tehranClock(payment?.resolvedAt, fa) ?? ''} رد کردید؛ ایجنت از مشتری رسید خواست.` : 'You rejected it; the agent asked the customer for proof.').replace(/\s{2,}/g, ' ')
						: (fa ? 'این درخواست پرداخت دیگر باز نیست.' : 'This payment request is no longer open.')

	const minutesLeft = minutes == null ? null : Math.ceil(minutes / 60_000)
	const hot = minutes != null && minutes <= 3 * 60_000
	// No payment to open (trashed, or another workspace's preview): the receipt only shows.
	const canOpen = Boolean(payment) && !missing

	const body = (
		<>
			<span className="flex items-center gap-2">
				<BankMark bankKey={card.bankKey} size={22} className={cn(dim && 'opacity-60 grayscale')} />
				<span className="min-w-0 flex-1 truncate text-[12px] text-[var(--text-muted)]">
					<span dir="ltr" className="font-mono">#{displayOrderCode(card.code)}</span>
				</span>
				{/* The payments page's chip, so a state reads the same everywhere. */}
				<PaymentStatusChip status={status} confirmedBy={payment?.confirmedBy} size="sm" className="shrink-0" />
				{canOpen && status !== 'CLAIMED' ? <Chevron className="size-4 shrink-0 text-[var(--text-muted)] opacity-70 transition-opacity group-hover:opacity-100" aria-hidden /> : null}
			</span>
			<span className="text-[13px] text-[var(--text-muted)]">
				<b className={cn('text-[18px] font-extrabold tabular-nums text-[var(--text-primary)]', status === 'CANCELLED' && 'text-[var(--text-muted)] line-through decoration-[1.5px]')}>
					{amount.toLocaleString(fa ? 'fa-IR' : 'en-US')}
				</b>{' '}
				{fa ? 'تومان' : 'Toman'}
			</span>
			<span className="text-[12px] leading-5 text-[var(--text-muted)]">{line}</span>
			{status === 'PENDING' && minutesLeft != null ? (
				<span className="grid gap-1">
					<span aria-hidden className="block h-1 overflow-hidden rounded-full bg-[var(--bg-muted)]">
						<span
							className={cn('block h-full rounded-full transition-[width] duration-sheet motion-reduce:transition-none', hot ? 'bg-orange-700' : 'bg-gold-500')}
							style={{ width: `${Math.max(0, Math.min(100, (minutes! / TTL_MS) * 100))}%` }}
						/>
					</span>
					<span className={cn('flex justify-between text-[12px]', hot ? 'font-bold text-orange-700' : 'text-[var(--text-muted)]')}>
						<span>{minutesLeft > 0 ? (fa ? `${minutesLeft.toLocaleString('fa-IR')} دقیقه مانده` : `${minutesLeft} min left`) : (fa ? 'مهلت تمام شد' : 'Time is up')}</span>
						<span className="font-normal text-[var(--text-muted)]">{fa ? `مهلت ${PAY_TTL_MINUTES.toLocaleString('fa-IR')} دقیقه` : `${PAY_TTL_MINUTES} min to pay`}</span>
					</span>
				</span>
			) : null}
			{status === 'CLAIMED' && canOpen ? (
				// The shared secondary button's look (the whole receipt is the control).
				<span className={buttonClass('secondary', 'sm', 'mt-1.5 w-full group-hover:bg-[var(--bg-hover)] group-hover:text-[var(--text-primary)]')}>
					{fa ? 'بررسی' : 'Review'}
				</span>
			) : null}
		</>
	)

	const shell = 'grid w-full max-w-[300px] gap-1.5 overflow-hidden rounded-card border border-[var(--border-default)] bg-[var(--bg-elevated,#ffffff)] p-3 text-start shadow-[var(--shadow-xs)]'

	if (!canOpen || !payment) {
		return <div dir={fa ? 'rtl' : 'ltr'} role="group" aria-label={fa ? 'درخواست پرداخت' : 'Payment request'} className={shell}>{body}</div>
	}

	return (
		<>
			<button
				ref={triggerRef}
				type="button"
				dir={fa ? 'rtl' : 'ltr'}
				onClick={() => setOpen(true)}
				aria-haspopup="dialog"
				aria-expanded={open}
				aria-label={`${fa ? 'درخواست پرداخت' : 'Payment request'} #${displayOrderCode(card.code)}، ${chip}، ${formatToman(amount, fa)}`}
				className={cn(shell, 'spatial-press group transition-colors hover:border-[var(--border-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]')}
			>
				{body}
			</button>
			<PaymentReviewDialog
				payment={payment}
				locale={locale}
				open={open}
				onClose={() => setOpen(false)}
				triggerRef={triggerRef}
				onDecided={() => {
					setOpen(false)
					reloadOwnerPayment(card.authority)
					// The bar over the reply box and the inbox move with it.
					later(STAMP_BEAT_MS, () => router.refresh())
				}}
			/>
		</>
	)
}
