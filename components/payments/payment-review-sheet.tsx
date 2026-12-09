'use client'

import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { Check, ChevronLeft, ChevronRight, Flag, Loader2, MessageSquareText, TriangleAlert, X } from '@/components/ui/icons'
import { BankMark } from '@/components/payments/bank-card'
import { CustomerCardPaySwitch } from '@/components/payments/payment-actions'
import { ContactAvatar } from '@/components/crm/contact-avatar'
import { MobileBottomSheet } from '@/components/ui/mobile-bottom-sheet'
import { SAVED_BEAT_MS, SaveButton, useSaveState } from '@/components/ui/save-button'
import { bankByKey } from '@/lib/payments/card/bins'
import { relativeTime } from '@/lib/format'
import { SETTLE } from '@/lib/motion'
import { useMediaQuery } from '@/lib/hooks/use-media-query'
import { cn } from '@/lib/utils'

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
}

export type ReviewOutcome = 'confirmed' | 'rejected'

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

/**
 * The review sheet: the facts in rows, a tick that the owner saw the money in
 * their bank app, then confirm (the button turns into «تأیید شد») or reject.
 * `onDecided` runs once the button has shown the result; the caller closes
 * the sheet and lands the stamp.
 */
function PaymentReviewDialog({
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
	const [seen, setSeen] = useState(false)
	const [rejecting, setRejecting] = useState(false)
	const [error, setError] = useState<string | null>(null)
	const save = useSaveState(60_000)
	const later = useLater()
	const ago = useAgo(payment.claimedAt, locale)
	const working = save.state !== 'idle' || rejecting

	useEffect(() => {
		if (!open) return
		setError(null)
	}, [open])

	const money = formatToman(payment.payAmount, fa)
	const clock = payment.claimedAt
		? new Intl.DateTimeFormat(fa ? 'fa-IR' : 'en-US', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Tehran' }).format(new Date(payment.claimedAt))
		: null
	const bank = bankByKey(payment.bankKey)

	async function decide(action: 'confirm' | 'reject') {
		if (working) return
		setError(null)
		if (action === 'confirm') save.start()
		else setRejecting(true)
		try {
			const response = await fetch(`/api/payments/${payment.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action }) })
			// 409: someone (or the bank SMS) decided it first; the refresh shows how.
			if (!response.ok && response.status !== 409) throw new Error('failed')
		} catch {
			save.fail()
			setRejecting(false)
			setError(fa ? 'ثبت نشد؛ دوباره تلاش کنید.' : 'That did not go through; try again.')
			return
		}
		if (action === 'confirm') {
			save.done()
			// Let the check draw in the button before the sheet leaves.
			later(SAVED_BEAT_MS, () => onDecided('confirmed'))
		} else onDecided('rejected')
	}

	return (
		<MobileBottomSheet
			open={open}
			onClose={() => { if (!working) onClose() }}
			triggerRef={triggerRef}
			mobileOnly={false}
			title={fa ? 'بررسی پرداخت' : 'Payment review'}
			description={fa ? 'منتظر تأیید شما' : 'Waiting for your decision'}
			closeLabel={fa ? 'بستن بررسی پرداخت' : 'Close payment review'}
			footer={
				<div className="grid gap-2">
					<div className="flex gap-2">
						<SheetCloseButton onClick={onClose} disabled={working} fa={fa} />
						<SaveButton
							state={save.state}
							dirty={seen}
							disabled={rejecting}
							onClick={() => decide('confirm')}
							label={fa ? 'واریز رسیده، تأیید' : 'It arrived, confirm'}
							savingLabel={fa ? 'در حال تأیید…' : 'Confirming…'}
							savedLabel={fa ? 'تأیید شد' : 'Confirmed'}
							className={cn('flex-1 text-[15px]', !seen && save.state === 'idle' && 'bg-[#c9c8c4] shadow-none hover:bg-[#c9c8c4]')}
						/>
					</div>
					{error ? <p role="alert" className="text-center text-[13px] text-red-600">{error}</p> : null}
				</div>
			}
		>
			<div className="grid gap-4">
				<p className="text-[13px] leading-7 text-[var(--text-secondary)]">
					{fa
						? `${payment.customerName ?? 'مشتری'} می‌گوید این مبلغ را واریز کرده، ولی پیامک بانک هنوز به ویجنت نرسیده. موجودی همین کارت را در همراه‌بانک ببینید.`
						: `${payment.customerName ?? 'The customer'} says this amount was transferred, but no bank SMS has reached Vigent. Check this card in your bank app.`}
				</p>

				<dl className="divide-y divide-[var(--border-subtle)] rounded-2xl bg-[var(--bg-surface)] px-3.5 py-1 text-[13px]">
					<FactRow label={fa ? 'مبلغ دقیق' : 'Exact amount'}>
						<span className="text-[15px] font-extrabold tabular-nums">{money}</span>
					</FactRow>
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
					{clock ? (
						<FactRow label={fa ? 'اعلام مشتری' : 'Customer said paid'}>
							<span className="tabular-nums">{clock}{ago ? <span className="text-[var(--text-muted)]"> · {ago}</span> : null}</span>
						</FactRow>
					) : null}
					<FactRow label={fa ? 'پیامک بانک' : 'Bank SMS'}>
						<span className="text-[13px] text-amber-700">{fa ? 'نرسیده' : 'Not received'}</span>
					</FactRow>
				</dl>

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
						<span className="text-[12px] leading-5 text-[var(--text-muted)]">{fa ? 'تا تأیید نکنید، ایجنت به مشتری نمی‌گوید پرداخت شده.' : 'Until you confirm, the agent does not tell the customer it is paid.'}</span>
					</span>
				</label>

				<button
					type="button"
					onClick={() => decide('reject')}
					disabled={working}
					className="mx-auto inline-flex min-h-9 items-center gap-1.5 rounded-control px-3 text-[13px] text-[var(--text-muted)] transition-colors hover:text-red-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] disabled:opacity-50"
				>
					{rejecting ? <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden /> : null}
					{fa ? 'واریز نرسیده؟ رد کن' : 'Not there? Reject'}
				</button>

				{children}
			</div>
		</MobileBottomSheet>
	)
}

/** Phones dock the payment that waits for the owner above the reply box. */
const PEEK_QUERY = '(max-width: 767px)'

/**
 * «بررسی پرداخت» in a conversation: a customer says they paid and no bank SMS
 * matched. A quiet bar opens the review sheet; after the decision the bar
 * takes the stamp, then the page refreshes into the paid-order banner.
 *
 * Phones (`dock`): the bar leaves the top of the thread and docks over the
 * reply box as a tab, «منتظر تأیید شما · مبلغ» (artifact «پنل طلایی»), drawn
 * into the composer's peek slot; a tap opens the same review sheet.
 */
export function PaymentReviewSheet({ payment, locale, dock = false }: { payment: ReviewPayment; locale: 'fa' | 'en'; dock?: boolean }) {
	const fa = locale !== 'en'
	const router = useRouter()
	const reduceMotion = useReducedMotion()
	const triggerRef = useRef<HTMLButtonElement>(null)
	const later = useLater()
	const [open, setOpen] = useState(false)
	const [outcome, setOutcome] = useState<ReviewOutcome | null>(null)
	const money = formatToman(payment.payAmount, fa)
	const Chevron = fa ? ChevronLeft : ChevronRight
	const phone = useMediaQuery(PEEK_QUERY)
	const [peekSlot, setPeekSlot] = useState<HTMLElement | null>(null)
	useEffect(() => {
		setPeekSlot(dock && phone ? document.querySelector<HTMLElement>('[data-composer-peek]') : null)
	}, [dock, phone])
	const docked = Boolean(peekSlot) && !outcome

	return (
		<>
			{docked && peekSlot ? createPortal(
				<button
					ref={triggerRef}
					type="button"
					onClick={() => setOpen(true)}
					aria-haspopup="dialog"
					aria-expanded={open}
					aria-label={`${fa ? 'منتظر تأیید شما، بررسی پرداخت' : 'Waiting for you, payment review'} ${money}`}
					className="conv-peek"
				>
					<span aria-hidden className="conv-peek-grab" />
					<span className="conv-peek-line">
						<Flag className="size-[15px] shrink-0" aria-hidden />
						<b>{fa ? 'منتظر تأیید شما' : 'Waiting for you'}</b>
						<span className="conv-peek-amt tabular-nums">· {money}</span>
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
							outcome === 'confirmed' ? 'border-emerald-300 bg-emerald-50 text-emerald-900' : 'border-red-200 bg-red-50 text-red-900',
						)}
					>
						<span className={cn('grid size-6 shrink-0 place-items-center rounded-full text-white', outcome === 'confirmed' ? 'bg-emerald-600' : 'bg-red-600')}>
							{outcome === 'confirmed' ? <Check className="size-3.5" strokeWidth={3} aria-hidden /> : <X className="size-3.5" strokeWidth={3} aria-hidden />}
						</span>
						<b className="text-[15px]">{outcome === 'confirmed' ? (fa ? 'پرداخت تأیید شد' : 'Payment confirmed') : (fa ? 'پرداخت رد شد' : 'Payment rejected')}</b>
						<span dir="ltr" className="font-mono text-[13px] font-bold">#{payment.code}</span>
						<span className="font-bold tabular-nums">{money}</span>
						<span className="min-w-0 flex-1 truncate opacity-80">
							· {outcome === 'confirmed' ? (fa ? 'به مشتری خبر داده می‌شود' : 'the customer is told') : (fa ? 'ایجنت از مشتری رسید می‌خواهد' : 'the agent asks the customer for proof')}
						</span>
					</motion.div>
				) : docked ? null : (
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
				payment={payment}
				locale={locale}
				open={open}
				onClose={() => setOpen(false)}
				triggerRef={triggerRef}
				onDecided={(result) => {
					setOpen(false)
					setOutcome(result)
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
