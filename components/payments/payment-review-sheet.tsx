'use client'

import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { Check, ChevronLeft, ChevronRight, Flag, Loader2, MessageSquareText, TriangleAlert, X } from '@/components/ui/icons'
import { BankMark } from '@/components/payments/bank-card'
import { PendingPulse } from '@/components/commerce/card-pay-view'
import { reloadOwnerPayment, useOwnerPayment } from '@/components/payments/use-owner-payment'
import { CustomerCardPaySwitch } from '@/components/payments/payment-actions'
import { ContactAvatar } from '@/components/crm/contact-avatar'
import { MobileBottomSheet } from '@/components/ui/mobile-bottom-sheet'
import { SAVED_BEAT_MS, SaveButton, useSaveState } from '@/components/ui/save-button'
import { bankByKey } from '@/lib/payments/card/bins'
import { relativeTime } from '@/lib/format'
import { SETTLE } from '@/lib/motion'
import { useMediaQuery } from '@/lib/hooks/use-media-query'
import { cn } from '@/lib/utils'
import type { CardPayStatus } from '@/lib/payments/card/pay-card'

export interface ReviewPayment {
	id: string
	/** Display code, without the leading #. */
	code: string
	payAmount: number
	bankKey: string
	last4: string
	customerName: string | null
	/** ISO string: when the customer said they paid. */
	claimedAt: string | null
	/** Where it stands; missing = CLAIMED (a review row). */
	status?: CardPayStatus
	/** The public handle the conversation's card knows it by. */
	authority?: string
	expiresAt?: string
	/** Until here a late bank SMS still confirms an expired payment. */
	holdUntil?: string
	/** Tomans already received from short deposits; payAmount is then the rest. */
	partialAmount?: number
	paidAt?: string | null
	confirmedBy?: string | null
}

export type ReviewOutcome = 'confirmed' | 'rejected' | 'cancelled'

/** How long a stamp shows before the page refreshes into its next state. */
export const STAMP_BEAT_MS = 900

/** Timeouts that die with the component. */
export function useLater() {
	const timers = useRef<number[]>([])
	useEffect(() => () => timers.current.forEach((timer) => window.clearTimeout(timer)), [])
	return (ms: number, run: () => void) => { timers.current.push(window.setTimeout(run, ms)) }
}

/** «۸ دقیقه پیش», computed after mount so it never mismatches the server render. */
export function useAgo(iso: string | null, locale: 'fa' | 'en') {
	const [ago, setAgo] = useState('')
	useEffect(() => {
		if (!iso) return
		const update = () => setAgo(relativeTime(iso, locale))
		update()
		const timer = window.setInterval(update, 30_000)
		return () => window.clearInterval(timer)
	}, [iso, locale])
	return ago
}

export function formatToman(value: number, fa: boolean) {
	return `${value.toLocaleString(fa ? 'fa-IR' : 'en-US')} ${fa ? 'تومان' : 'Toman'}`
}

/** A small pill that lands with a settle: the decision, written on the thing it decided. */
export function DecisionStamp({ tone, label }: { tone: 'good' | 'bad' | 'quiet'; label: string }) {
	const reduceMotion = useReducedMotion()
	return (
		<motion.span
			role="status"
			initial={reduceMotion ? { opacity: 0 } : { opacity: 0, scale: 1.3, rotate: -4, filter: 'blur(2px)' }}
			animate={{ opacity: 1, scale: 1, rotate: 0, filter: 'blur(0px)' }}
			transition={reduceMotion ? { duration: 0.12 } : SETTLE}
			className={cn(
				'inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-1 text-[13px] font-bold',
				tone === 'good' && 'border-emerald-200 bg-emerald-50 text-emerald-700',
				tone === 'bad' && 'border-red-200 bg-red-50 text-red-700',
				tone === 'quiet' && 'border-[var(--border-default)] bg-[var(--bg-muted)] text-[var(--text-secondary)]',
			)}
		>
			{tone === 'good' ? <Check className="size-3.5" strokeWidth={3} aria-hidden /> : <X className="size-3.5" strokeWidth={3} aria-hidden />}
			{label}
		</motion.span>
	)
}

/** Label / value rows on a quiet ground, as in the review sheets. */
export function FactRow({ label, children }: { label: string; children: ReactNode }) {
	return (
		<div className="flex items-center justify-between gap-3 py-2.5">
			<dt className="text-[var(--text-muted)]">{label}</dt>
			<dd className="m-0 min-w-0 text-end font-medium text-[var(--text-primary)]">{children}</dd>
		</div>
	)
}

/** The ghost «بستن» beside a sheet's primary button. */
export function SheetCloseButton({ onClick, disabled, fa }: { onClick: () => void; disabled?: boolean; fa: boolean }) {
	return (
		<button
			type="button"
			onClick={onClick}
			disabled={disabled}
			className="spatial-press inline-flex min-h-11 shrink-0 items-center justify-center rounded-control bg-[var(--bg-muted)] px-5 text-[15px] font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] disabled:opacity-50"
		>
			{fa ? 'بستن' : 'Close'}
		</button>
	)
}

/** What the sheet is for, from where the payment stands. */
export type ReviewKind = 'claim' | 'pending' | 'late' | 'paid'

export function reviewKind(status: CardPayStatus = 'CLAIMED'): ReviewKind {
	if (status === 'CLAIMED') return 'claim'
	if (status === 'PENDING') return 'pending'
	if (status === 'PAID') return 'paid'
	return 'late'
}

/** «۲۰:۱۴» in Tehran time. */
export function tehranClock(iso: string | null | undefined, fa: boolean): string | null {
	if (!iso) return null
	const date = new Date(iso)
	if (Number.isNaN(date.getTime())) return null
	return new Intl.DateTimeFormat(fa ? 'fa-IR' : 'en-US', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Tehran' }).format(date)
}

/** Seconds until `iso`, ticking once a second while it runs (0 once it has passed). */
export function useSecondsLeft(iso: string | null | undefined) {
	const [left, setLeft] = useState<number | null>(null)
	useEffect(() => {
		const end = iso ? Date.parse(iso) : Number.NaN
		if (!Number.isFinite(end)) { setLeft(null); return }
		const update = () => setLeft(Math.max(0, Math.ceil((end - Date.now()) / 1000)))
		update()
		const timer = window.setInterval(() => {
			update()
			if (Date.now() >= end) window.clearInterval(timer)
		}, 1000)
		return () => window.clearInterval(timer)
	}, [iso])
	return left
}

/** «۱۴:۲۰» from seconds. */
export function formatCountdown(seconds: number, fa: boolean): string {
	const text = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
	return fa ? text.replace(/\d/g, (digit) => '۰۱۲۳۴۵۶۷۸۹'[Number(digit)]) : text
}

const CLOSED_LABEL: Partial<Record<CardPayStatus, { fa: string; en: string }>> = {
	EXPIRED: { fa: 'مهلت تمام شد', en: 'Expired' },
	FAILED: { fa: 'رد شد', en: 'Rejected' },
	CANCELLED: { fa: 'لغو شد', en: 'Withdrawn' },
}

/**
 * The decision sheet, one for every state of a payment: the facts in rows, a
 * tick that the owner saw the money in their bank app, then one confirm
 * button (it turns into «تأیید شد»). A claim can be rejected and an open
 * request withdrawn, each as quiet text under it; a closed one can still be
 * confirmed late; a paid one only shows how it was paid. `onDecided` runs
 * once the button has shown the result; the caller closes the sheet and
 * lands the stamp.
 */
export function PaymentReviewDialog({
	payment,
	locale,
	open,
	onClose,
	onDecided,
	triggerRef,
	children,
}: {
	payment: ReviewPayment
	locale: 'fa' | 'en'
	open: boolean
	onClose: () => void
	onDecided: (outcome: ReviewOutcome) => void
	triggerRef?: RefObject<HTMLElement | null>
	/** Below the rows: links and switches that belong to this payment. */
	children?: ReactNode
}) {
	const fa = locale !== 'en'
	const kind = reviewKind(payment.status)
	const [seen, setSeen] = useState(false)
	const [stopping, setStopping] = useState(false)
	const [error, setError] = useState<string | null>(null)
	const save = useSaveState(60_000)
	const later = useLater()
	const ago = useAgo(kind === 'claim' ? payment.claimedAt : null, locale)
	const secondsLeft = useSecondsLeft(kind === 'pending' ? payment.expiresAt : null)
	const working = save.state !== 'idle' || stopping

	useEffect(() => {
		if (!open) return
		setError(null)
	}, [open])

	const money = formatToman(payment.payAmount, fa)
	const partial = payment.partialAmount ?? 0
	const bank = bankByKey(payment.bankKey)
	const who = payment.customerName ?? (fa ? 'مشتری' : 'The customer')
	const stop: 'reject' | 'cancel' | null = kind === 'claim' ? 'reject' : kind === 'pending' ? 'cancel' : null
	const heldUntil = payment.holdUntil && Date.parse(payment.holdUntil) > Date.now() ? tehranClock(payment.holdUntil, fa) : null
	const closed = CLOSED_LABEL[payment.status ?? 'CLAIMED']

	async function decide(action: 'confirm' | 'reject' | 'cancel') {
		if (working) return
		setError(null)
		if (action === 'confirm') save.start()
		else setStopping(true)
		try {
			const response = await fetch(`/api/payments/${payment.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action }) })
			// 409: someone (or the bank SMS) decided it first; the refresh shows how.
			if (!response.ok && response.status !== 409) throw new Error('failed')
		} catch {
			save.fail()
			setStopping(false)
			setError(fa ? 'ثبت نشد؛ دوباره تلاش کنید.' : 'That did not go through; try again.')
			return
		}
		if (action === 'confirm') {
			save.done()
			// Let the check draw in the button before the sheet leaves.
			later(SAVED_BEAT_MS, () => onDecided('confirmed'))
		} else onDecided(action === 'reject' ? 'rejected' : 'cancelled')
	}

	const title = kind === 'claim' ? (fa ? 'بررسی پرداخت' : 'Payment review') : kind === 'paid' ? (fa ? 'پرداخت' : 'Payment') : (fa ? 'درخواست پرداخت' : 'Payment request')
	const description = kind === 'claim'
		? (fa ? 'منتظر تأیید شما' : 'Waiting for your decision')
		: kind === 'pending'
			? (partial > 0 ? (fa ? 'منتظر بقیهٔ مبلغ' : 'Waiting for the rest') : (fa ? 'منتظر واریز مشتری' : 'Waiting for the customer’s transfer'))
			: kind === 'paid'
				? (fa ? 'پرداخت شد' : 'Paid')
				: (closed ? (fa ? closed.fa : closed.en) : '')
	const lead = kind === 'claim'
		? (fa
			? `${who} می‌گوید این مبلغ را واریز کرده، ولی پیامک بانک هنوز به ویجنت نرسیده. موجودی همین کارت را در همراه‌بانک ببینید.`
			: `${who} says this amount was transferred, but no bank SMS has reached Vigent. Check this card in your bank app.`)
		: kind === 'pending'
			? (fa
				? 'پیامک بانک که برسد، خودکار تأیید می‌شود و به مشتری خبر می‌دهیم. اگر پول را در همراه‌بانک دیدید و پیامکی نیامد، همین‌جا تأیید کنید.'
				: 'When the bank SMS arrives it confirms by itself and the customer is told. If you see the money in your bank app and no SMS came, confirm it here.')
			: kind === 'paid'
				? (payment.confirmedBy === 'AUTO'
					? (fa ? 'پیامک بانک رسید و پرداخت خودکار تأیید شد.' : 'The bank SMS arrived and the payment confirmed by itself.')
					: (fa ? 'این پرداخت با تأیید شما ثبت شد.' : 'You confirmed this payment.'))
				: payment.status === 'EXPIRED' && heldUntil
					? (fa
						? `مهلت تمام شده، ولی اگر پیامک بانک تا ساعت ${heldUntil} برسد هنوز خودکار تأیید می‌شود. پول را در همراه‌بانک دیدید؟ همین حالا تأیید کنید؛ پیام تأیید برای مشتری می‌رود.`
						: `It expired, but a bank SMS until ${heldUntil} still confirms it. Saw the money in your bank app? Confirm now; the customer is told.`)
					: (fa
						? `${payment.status === 'FAILED' ? 'این پرداخت را رد کرده بودید' : payment.status === 'CANCELLED' ? 'این درخواست پرداخت لغو شده' : 'مهلت این پرداخت تمام شده'}. اگر پولش به حسابتان آمده، تأییدش کنید؛ پیام تأیید برای مشتری می‌رود.`
						: `${payment.status === 'FAILED' ? 'You rejected this payment' : payment.status === 'CANCELLED' ? 'This payment request was withdrawn' : 'This payment expired'}. If the money reached your account, confirm it; the customer is told.`)
	const decides = kind !== 'paid'

	return (
		<MobileBottomSheet
			open={open}
			onClose={() => { if (!working) onClose() }}
			triggerRef={triggerRef}
			mobileOnly={false}
			title={title}
			description={description}
			closeLabel={fa ? 'بستن' : 'Close'}
			footer={
				<div className="grid gap-2">
					<div className="flex gap-2">
						<SheetCloseButton onClick={onClose} disabled={working} fa={fa} />
						{decides ? (
							<SaveButton
								state={save.state}
								dirty={seen}
								disabled={stopping}
								onClick={() => decide('confirm')}
								label={fa ? 'واریز رسیده، تأیید' : 'It arrived, confirm'}
								savingLabel={fa ? 'در حال تأیید…' : 'Confirming…'}
								savedLabel={fa ? 'تأیید شد' : 'Confirmed'}
								className={cn('flex-1 text-[15px]', !seen && save.state === 'idle' && 'bg-[#c9c8c4] shadow-none hover:bg-[#c9c8c4]')}
							/>
						) : null}
					</div>
					{error ? <p role="alert" className="text-center text-[13px] text-red-600">{error}</p> : null}
				</div>
			}
		>
			<div className="grid gap-4">
				<p className="text-[13px] leading-7 text-[var(--text-secondary)]">{lead}</p>

				<dl className="divide-y divide-[var(--border-subtle)] rounded-2xl bg-[var(--bg-surface)] px-3.5 py-1 text-[13px]">
					<FactRow label={kind === 'pending' && partial > 0 ? (fa ? 'باقی‌مانده' : 'Still owed') : kind === 'paid' ? (fa ? 'مبلغ' : 'Amount') : (fa ? 'مبلغ دقیق' : 'Exact amount')}>
						<span className="text-[15px] font-extrabold tabular-nums">{money}</span>
					</FactRow>
					{partial > 0 ? (
						<FactRow label={fa ? 'رسیده' : 'Received'}>
							<span className="tabular-nums">{formatToman(partial, fa)}</span>
						</FactRow>
					) : null}
					<FactRow label={fa ? 'به کارت' : 'To card'}>
						<span className="inline-flex items-center gap-2">
							<BankMark bankKey={payment.bankKey} size={20} />
							<span className="text-[var(--text-secondary)]">{fa ? bank.fa : bank.en}</span>
							<span dir="ltr" className="font-mono text-[13px]">…{payment.last4}</span>
						</span>
					</FactRow>
					<FactRow label={fa ? 'سفارش' : 'Order'}>
						<span dir="ltr" className="font-mono text-[13px] font-semibold">#{payment.code}</span>
					</FactRow>
					{kind === 'claim' && payment.claimedAt ? (
						<FactRow label={fa ? 'اعلام مشتری' : 'Customer said paid'}>
							<span className="tabular-nums">{tehranClock(payment.claimedAt, fa)}{ago ? <span className="text-[var(--text-muted)]"> · {ago}</span> : null}</span>
						</FactRow>
					) : null}
					{kind === 'pending' && secondsLeft != null ? (
						<FactRow label={fa ? 'مهلت' : 'Time left'}>
							<span className="tabular-nums">{secondsLeft > 0 ? (fa ? `${Math.ceil(secondsLeft / 60).toLocaleString('fa-IR')} دقیقه مانده` : `${Math.ceil(secondsLeft / 60)} min left`) : (fa ? 'تمام شد' : 'Over')}</span>
						</FactRow>
					) : null}
					{kind === 'claim' || kind === 'pending' ? (
						<FactRow label={fa ? 'پیامک بانک' : 'Bank SMS'}>
							<span className="text-[13px] text-[var(--g-deep,#8a6300)]">{kind === 'claim' ? (fa ? 'نرسیده' : 'Not received') : (fa ? 'هنوز نیامده' : 'Not yet')}</span>
						</FactRow>
					) : null}
					{kind === 'paid' ? (
						<FactRow label={fa ? 'تأیید' : 'Confirmed'}>
							<span className="tabular-nums">
								{payment.confirmedBy === 'AUTO' ? (fa ? 'خودکار، با پیامک بانک' : 'By the bank SMS') : (fa ? 'دستی، با تأیید شما' : 'By you')}
								{payment.paidAt ? <span className="text-[var(--text-muted)]"> · {tehranClock(payment.paidAt, fa)}</span> : null}
							</span>
						</FactRow>
					) : null}
				</dl>

				{decides ? (
					<label
						htmlFor={`seen-${payment.id}`}
						className={cn(
							'flex cursor-pointer select-none items-center gap-3 rounded-2xl border p-3 transition-colors',
							seen ? 'border-[var(--border-hover)] bg-[var(--bg-surface)]' : 'border-[var(--border-default)] hover:border-[var(--border-hover)]',
						)}
					>
						<input
							id={`seen-${payment.id}`}
							type="checkbox"
							checked={seen}
							disabled={working}
							onChange={(event) => setSeen(event.target.checked)}
							className="peer sr-only"
						/>
						<span
							aria-hidden
							className={cn(
								'grid size-[22px] shrink-0 place-items-center rounded-chip border-[1.5px] transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-[var(--focus-ring)] peer-focus-visible:ring-offset-2',
								seen ? 'border-black bg-black text-white' : 'border-black/25 bg-white text-transparent',
							)}
						>
							<Check className={cn('size-3.5 transition-transform duration-press motion-reduce:transition-none', seen ? 'scale-100' : 'scale-50')} strokeWidth={3.2} />
						</span>
						<span className="grid gap-0.5">
							<span className="text-[13px] font-medium text-[var(--text-primary)]">{fa ? 'این مبلغ را در همراه‌بانک دیدم' : 'I saw this amount in my bank app'}</span>
							<span className="text-[12px] leading-5 text-[var(--text-muted)]">
								{kind === 'claim'
									? (fa ? 'تا تأیید نکنید، ایجنت به مشتری نمی‌گوید پرداخت شده.' : 'Until you confirm, the agent does not tell the customer it is paid.')
									: (fa ? 'تأیید که کنید، ایجنت به مشتری خبر می‌دهد.' : 'Once you confirm, the agent tells the customer.')}
							</span>
						</span>
					</label>
				) : null}

				{stop ? (
					<button
						type="button"
						onClick={() => decide(stop)}
						disabled={working}
						className="mx-auto inline-flex min-h-9 items-center gap-1.5 rounded-control px-3 text-[13px] text-[var(--text-muted)] transition-colors hover:text-red-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] disabled:opacity-50"
					>
						{stopping ? <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden /> : null}
						{stop === 'reject' ? (fa ? 'واریز نرسیده؟ رد کن' : 'Not there? Reject') : (fa ? 'لغو این درخواست پرداخت' : 'Withdraw this payment request')}
					</button>
				) : null}

				{children}
			</div>
		</MobileBottomSheet>
	)
}

/** Phones dock the payment that waits for the owner above the reply box. */
const PEEK_QUERY = '(max-width: 767px)'

const STAMP: Record<ReviewOutcome, { fa: string; en: string; noteFa: string; noteEn: string }> = {
	confirmed: { fa: 'پرداخت تأیید شد', en: 'Payment confirmed', noteFa: 'به مشتری خبر داده می‌شود', noteEn: 'the customer is told' },
	rejected: { fa: 'پرداخت رد شد', en: 'Payment rejected', noteFa: 'ایجنت از مشتری رسید می‌خواهد', noteEn: 'the agent asks the customer for proof' },
	cancelled: { fa: 'درخواست پرداخت لغو شد', en: 'Payment request withdrawn', noteFa: 'این کارت دیگر پرداخت نمی‌شود', noteEn: 'this card can no longer be paid' },
}

/**
 * The one place a conversation's open payment waits: «منتظر تأیید شما» when
 * the customer says they paid and no bank SMS matched, «در انتظار واریز»
 * (gold, with the minutes left) while the transfer is still due. A quiet bar
 * opens the decision sheet; after the decision the bar takes the stamp, then
 * the page refreshes into its next state. It follows the payment live, so a
 * bank SMS or a late claim moves it without a reload.
 *
 * Phones (`dock`): the bar leaves the top of the thread and docks over the
 * reply box as a tab (artifact «پنل طلایی»), drawn into the composer's peek
 * slot; a tap opens the same sheet.
 */
export function PaymentReviewSheet({ payment, locale, dock = false }: { payment: ReviewPayment; locale: 'fa' | 'en'; dock?: boolean }) {
	const fa = locale !== 'en'
	const router = useRouter()
	const reduceMotion = useReducedMotion()
	const triggerRef = useRef<HTMLButtonElement>(null)
	const later = useLater()
	const [open, setOpen] = useState(false)
	const [outcome, setOutcome] = useState<ReviewOutcome | null>(null)
	const wait = reviewKind(payment.status) === 'pending'
	const money = formatToman(payment.payAmount, fa)
	const partial = (payment.partialAmount ?? 0) > 0
	const Chevron = fa ? ChevronLeft : ChevronRight
	const phone = useMediaQuery(PEEK_QUERY)
	const [peekSlot, setPeekSlot] = useState<HTMLElement | null>(null)
	useEffect(() => {
		setPeekSlot(dock && phone ? document.querySelector<HTMLElement>('[data-composer-peek]') : null)
	}, [dock, phone])
	const docked = Boolean(peekSlot) && !outcome
	const secondsLeft = useSecondsLeft(wait ? payment.expiresAt : null)
	const clock = secondsLeft == null ? null : secondsLeft > 0 ? formatCountdown(secondsLeft, fa) : (fa ? 'مهلت تمام شد' : 'time is up')

	// The bank SMS, a late «پرداخت کردم» or a short deposit moved it: show the new state.
	const { payment: live } = useOwnerPayment(payment.authority ?? payment.id)
	const moved = Boolean(live) && !outcome && (live!.status !== (payment.status ?? 'CLAIMED') || live!.payAmount !== payment.payAmount)
	useEffect(() => {
		if (moved && !open) router.refresh()
	}, [moved, open, router])

	const waitLabel = partial ? (fa ? 'منتظر بقیهٔ مبلغ' : 'Waiting for the rest') : (fa ? 'در انتظار واریز' : 'Waiting for the transfer')

	return (
		<>
			{docked && peekSlot ? createPortal(
				<button
					ref={triggerRef}
					type="button"
					onClick={() => setOpen(true)}
					aria-haspopup="dialog"
					aria-expanded={open}
					aria-label={wait ? `${waitLabel} ${money}` : `${fa ? 'منتظر تأیید شما، بررسی پرداخت' : 'Waiting for you, payment review'} ${money}`}
					className="conv-peek"
					data-tone={wait ? 'wait' : undefined}
				>
					<span aria-hidden className="conv-peek-grab" />
					<span className="conv-peek-line">
						{wait ? <PendingPulse className="text-[var(--g,#d4a017)]" /> : <Flag className="size-[15px] shrink-0" aria-hidden />}
						<b>{wait ? waitLabel : (fa ? 'منتظر تأیید شما' : 'Waiting for you')}</b>
						<span className="conv-peek-amt tabular-nums">· {money}{wait && clock ? ` · ${clock}` : ''}</span>
					</span>
				</button>,
				peekSlot,
			) : null}
			<AnimatePresence initial={false} mode="wait">
				{outcome ? (
					<motion.div
						key="stamp"
						role="status"
						initial={reduceMotion ? { opacity: 0 } : { opacity: 0, scale: 1.12, filter: 'blur(3px)' }}
						animate={{ opacity: 1, scale: 1, filter: 'blur(0px)' }}
						transition={reduceMotion ? { duration: 0.12 } : SETTLE}
						className={cn(
							'flex min-h-12 shrink-0 items-center gap-2.5 rounded-card border px-3.5 py-2.5 text-[13px]',
							outcome === 'confirmed' ? 'border-emerald-300 bg-emerald-50 text-emerald-900' : outcome === 'rejected' ? 'border-red-200 bg-red-50 text-red-900' : 'border-[var(--border-default)] bg-[var(--bg-muted)] text-[var(--text-primary)]',
						)}
					>
						<span className={cn('grid size-6 shrink-0 place-items-center rounded-full text-white', outcome === 'confirmed' ? 'bg-emerald-600' : outcome === 'rejected' ? 'bg-red-600' : 'bg-[var(--text-muted)]')}>
							{outcome === 'confirmed' ? <Check className="size-3.5" strokeWidth={3} aria-hidden /> : <X className="size-3.5" strokeWidth={3} aria-hidden />}
						</span>
						<b className="text-[15px]">{fa ? STAMP[outcome].fa : STAMP[outcome].en}</b>
						<span dir="ltr" className="font-mono text-[13px] font-bold">#{payment.code}</span>
						<span className="font-bold tabular-nums">{money}</span>
						<span className="min-w-0 flex-1 truncate opacity-80">· {fa ? STAMP[outcome].noteFa : STAMP[outcome].noteEn}</span>
					</motion.div>
				) : docked ? null : wait ? (
					<motion.button
						key="bar"
						ref={triggerRef}
						data-dock={dock ? '' : undefined}
						type="button"
						onClick={() => setOpen(true)}
						aria-haspopup="dialog"
						aria-expanded={open}
						exit={reduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.98 }}
						transition={{ duration: 0.14 }}
						className="pay-review-bar spatial-press group flex min-h-12 w-full shrink-0 flex-wrap items-center gap-x-2.5 gap-y-1 rounded-card border border-gold-200 bg-gold-50/70 px-3.5 py-2.5 text-start transition-colors hover:border-gold-300 hover:bg-gold-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
					>
						<PendingPulse className="text-gold-500" />
						<b className="text-[15px] text-gold-700">{waitLabel}</b>
						<span dir="ltr" className="font-mono text-[13px] font-bold text-[var(--text-primary)]">#{payment.code}</span>
						<span className="text-[13px] font-bold tabular-nums text-[var(--text-primary)]">{money}</span>
						{clock ? <span className="text-[13px] tabular-nums text-gold-600">· {clock}</span> : null}
						<span className="ms-auto inline-flex min-h-8 items-center gap-0.5 rounded-full bg-white/80 pe-2 ps-3 text-[13px] font-semibold text-[var(--text-primary)] shadow-[var(--shadow-xs)] transition-colors group-hover:bg-white">
							{fa ? 'جزئیات' : 'Details'}
							<Chevron className="size-4" aria-hidden />
						</span>
					</motion.button>
				) : (
					<motion.button
						key="bar"
						ref={triggerRef}
						data-dock={dock ? '' : undefined}
						type="button"
						onClick={() => setOpen(true)}
						aria-haspopup="dialog"
						aria-expanded={open}
						exit={reduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.98 }}
						transition={{ duration: 0.14 }}
						className="pay-review-bar spatial-press group flex min-h-12 w-full shrink-0 flex-wrap items-center gap-x-2.5 gap-y-1 rounded-card border border-amber-200 bg-amber-50/70 px-3.5 py-2.5 text-start transition-colors hover:border-amber-300 hover:bg-amber-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
					>
						<TriangleAlert className="size-[17px] shrink-0 text-amber-600" aria-hidden />
						<b className="text-[15px] text-amber-900">{fa ? 'منتظر تأیید شما' : 'Waiting for you'}</b>
						<span className="text-[13px] text-amber-800">{fa ? 'بررسی پرداخت' : 'Payment review'}</span>
						<span dir="ltr" className="font-mono text-[13px] font-bold text-amber-950">#{payment.code}</span>
						<span className="text-[13px] font-bold tabular-nums text-amber-950">{money}</span>
						<span className="ms-auto inline-flex min-h-8 items-center gap-0.5 rounded-full bg-white/80 pe-2 ps-3 text-[13px] font-semibold text-[var(--text-primary)] shadow-[var(--shadow-xs)] transition-colors group-hover:bg-white">
							{fa ? 'بررسی' : 'Review'}
							<Chevron className="size-4" aria-hidden />
						</span>
					</motion.button>
				)}
			</AnimatePresence>

			<PaymentReviewDialog
				payment={live ? { ...payment, ...live } : payment}
				locale={locale}
				open={open}
				onClose={() => setOpen(false)}
				triggerRef={triggerRef}
				onDecided={(result) => {
					setOpen(false)
					setOutcome(result)
					reloadOwnerPayment(payment.authority ?? payment.id)
					later(STAMP_BEAT_MS, () => router.refresh())
				}}
			/>
		</>
	)
}

/** A row that lands its stamp, then folds away while the page refreshes. */
export function useLandAndFold() {
	const router = useRouter()
	const later = useLater()
	const [folded, setFolded] = useState(false)
	const land = () => later(STAMP_BEAT_MS, () => {
		setFolded(true)
		later(280, () => router.refresh())
	})
	return { folded, land }
}

/** The `<li>` that folds its row away: grid rows to 0fr, then gone. */
export function FoldingItem({ folded, children }: { folded: boolean; children: ReactNode }) {
	return (
		<li
			className={cn(
				'grid transition-[grid-template-rows,opacity] duration-[260ms] ease-[cubic-bezier(0.55,0,1,0.45)] motion-reduce:transition-none',
				folded ? 'grid-rows-[0fr] opacity-0' : 'grid-rows-[1fr]',
			)}
		>
			<div className="min-h-0 overflow-hidden">{children}</div>
		</li>
	)
}

/** Shared look of a «منتظر تصمیم شما» row button. */
export const DECISION_ROW_CLASS =
	'group flex w-full items-center gap-3 px-4 py-3 text-start transition-colors hover:bg-[var(--bg-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--focus-ring)] disabled:cursor-default disabled:hover:bg-transparent sm:px-5'

/**
 * One payment in «منتظر تصمیم شما» on the payment gateway page: who, the code
 * and the exact amount in a row that opens the review sheet. The decision
 * lands as a stamp on the row, which then folds away.
 */
export function PaymentReviewRow({
	payment,
	locale,
	name,
	avatar,
	conversationId,
	customerBlocked,
}: {
	payment: ReviewPayment
	locale: 'fa' | 'en'
	name: string
	avatar: string | null
	conversationId: string | null
	/** null when the payment has no customer to switch card-to-card for. */
	customerBlocked: boolean | null
}) {
	const fa = locale !== 'en'
	const triggerRef = useRef<HTMLButtonElement>(null)
	const [open, setOpen] = useState(false)
	const [outcome, setOutcome] = useState<ReviewOutcome | null>(null)
	const { folded, land } = useLandAndFold()
	const ago = useAgo(payment.claimedAt, locale)
	const Chevron = fa ? ChevronLeft : ChevronRight

	return (
		<FoldingItem folded={folded}>
			<button
				ref={triggerRef}
				type="button"
				disabled={outcome !== null}
				onClick={() => setOpen(true)}
				aria-haspopup="dialog"
				className={DECISION_ROW_CLASS}
			>
				<span className="relative shrink-0">
					<ContactAvatar src={avatar} alt={name} size="md" />
					<span aria-hidden className="absolute -bottom-0.5 -end-0.5 size-3 rounded-full bg-amber-500 ring-2 ring-white" />
				</span>
				<span className="grid min-w-0 flex-1 leading-6">
					<b dir="auto" className="ui-name truncate text-[15px] text-[var(--text-primary)]">{name}</b>
					<span className="truncate text-[12px] text-[var(--text-muted)]">
						<span dir="ltr" className="font-mono">#{payment.code}</span>
						{ago ? ` · ${ago}` : ''}
						{' · '}<span dir="ltr" className="font-mono">…{payment.last4}</span>
					</span>
				</span>
				<span className="grid shrink-0 justify-items-end">
					{outcome ? (
						<DecisionStamp tone={outcome === 'confirmed' ? 'good' : 'bad'} label={outcome === 'confirmed' ? (fa ? 'تأیید شد' : 'Confirmed') : (fa ? 'رد شد' : 'Rejected')} />
					) : (
						<>
							<b className="text-[15px] font-extrabold tabular-nums text-[var(--text-primary)]">{payment.payAmount.toLocaleString(fa ? 'fa-IR' : 'en-US')}</b>
							<span className="text-[12px] text-[var(--text-muted)]">{fa ? 'می‌گوید پرداخت کرده' : 'says they paid'}</span>
						</>
					)}
				</span>
				<Chevron className={cn('size-4 shrink-0 text-[var(--text-muted)] transition-opacity', outcome && 'opacity-0')} aria-hidden />
			</button>

			<PaymentReviewDialog
				payment={{ ...payment, customerName: payment.customerName ?? name }}
				locale={locale}
				open={open}
				onClose={() => setOpen(false)}
				triggerRef={triggerRef}
				onDecided={(result) => {
					setOpen(false)
					setOutcome(result)
					land()
				}}
			>
				{conversationId || customerBlocked !== null ? (
					<div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-dashed border-[var(--border-subtle)] pt-3">
						{conversationId ? (
							<Link href={`/conversations/${conversationId}`} className="ui-link inline-flex items-center gap-1.5 text-[13px]">
								<MessageSquareText className="size-4" aria-hidden />
								{fa ? 'دیدن گفتگو' : 'Open conversation'}
							</Link>
						) : <span />}
						{customerBlocked !== null ? <CustomerCardPaySwitch paymentId={payment.id} blocked={customerBlocked} variant="inline" /> : null}
					</div>
				) : null}
			</PaymentReviewDialog>
		</FoldingItem>
	)
}
