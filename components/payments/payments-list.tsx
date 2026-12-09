'use client'

import { AnimatePresence } from 'framer-motion'
import { LiveArrivalItem, LiveArrivalProvider } from '@/components/crm/live-arrivals'
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useLocale } from 'next-intl'
import { Check, ChevronLeft, Copy, MessageSquareText, PackageCheck, PackageX, ReceiptText, Trash2, X } from '@/components/ui/icons'
import type { ChannelType } from '@prisma/client'
import { SideSheet } from '@/components/ui/side-sheet'
import { StatusChip, type ChipTone } from '@/components/ui/status-chip'
import { ContactAvatar } from '@/components/crm/contact-avatar'
import { ChannelAvatarMark, ChannelDot, channelLabel } from '@/components/crm/channel-badge'
import { BankMark } from '@/components/payments/bank-card'
import { CustomerCardPaySwitch } from '@/components/payments/payment-actions'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { queueUndo } from '@/lib/undo-queue'
import { copyText } from '@/components/commerce/card-pay-view'
import type { PayItem } from '@/lib/payments/card/items'
import { displayOrderCode } from '@/lib/commerce/order-ref'
import { cn } from '@/lib/utils'
import { DANGER_ICON_BUTTON, DANGER_QUIET_TONE } from '@/components/ui/button-styles'

export interface PaymentRowData {
	id: string
	reference: string
	status: string
	confirmedBy: string | null
	source: string
	subject: string
	title: string
	customerName: string | null
	baseAmount: number
	/** What is still to transfer: after a short deposit, the rest. */
	payAmount: number
	/** Tomans already received from short deposits the owner attached. */
	partialAmount: number
	/** Tomans sent beyond the amount, to return or count toward the next purchase. */
	overpaidAmount: number | null
	/** Whether card-to-card is stopped for this customer; null when the payment has no known customer. */
	customerBlocked: boolean | null
	bankKey: string
	last4: string
	siteName: string | null
	createdAt: string
	claimedAt: string | null
	paidAt: string | null
	resolvedAt: string | null
	expiresAt: string
	payUrl: string
	conversation: { id: string; name: string; channel: ChannelType; avatar: string | null; lastMessage: string | null } | null
	items: PayItem[]
	storeOrder: { number: string | null; queued: boolean; error: string | null } | null
}

const STATUS: Record<string, { tone: ChipTone; fa: string; en: string }> = {
	PENDING: { tone: 'warn', fa: 'در انتظار واریز', en: 'Waiting for transfer' },
	CLAIMED: { tone: 'signal', fa: 'منتظر تأیید شما', en: 'Waiting for you' },
	PAID: { tone: 'ok', fa: 'پرداخت‌شده', en: 'Paid' },
	EXPIRED: { tone: 'neutral', fa: 'منقضی', en: 'Expired' },
	FAILED: { tone: 'danger', fa: 'رد شد', en: 'Rejected' },
	CANCELLED: { tone: 'neutral', fa: 'لغو شد', en: 'Cancelled' },
}

function useFormat() {
	const fa = useLocale() !== 'en'
	const numbers = fa ? 'fa-IR' : 'en-US'
	const time = new Intl.DateTimeFormat(fa ? 'fa-IR' : 'en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Tehran' })
	const clock = new Intl.DateTimeFormat(fa ? 'fa-IR' : 'en-GB', { timeStyle: 'short', timeZone: 'Asia/Tehran' })
	return { fa, numbers, time: (value: string) => time.format(new Date(value)), clock: (value: string) => clock.format(new Date(value)), num: (value: number) => value.toLocaleString(numbers) }
}

export function PaymentStatusChip({ status, confirmedBy, size = 'md' }: { status: string; confirmedBy?: string | null; size?: 'sm' | 'md' }) {
	const { fa } = useFormat()
	const tone = STATUS[status] ?? STATUS.CANCELLED
	const byHand = status === 'PAID' && confirmedBy && confirmedBy !== 'AUTO'
	return (
		<StatusChip tone={tone.tone} dot pulse={status === 'PENDING' || status === 'CLAIMED'} className={size === 'sm' ? 'text-[12px]' : undefined}>
			{fa ? tone.fa : tone.en}{byHand ? (fa ? ' · دستی' : ' · by hand') : ''}
		</StatusChip>
	)
}

/** Who the payment came from: the conversation's customer and their app. */
function FromChip({ conversation }: { conversation: NonNullable<PaymentRowData['conversation']> }) {
	const { fa } = useFormat()
	return (
		<span className="inline-flex min-w-0 max-w-full items-center gap-1 rounded-full bg-[var(--bg-muted)] py-0.5 pe-2 ps-0.5 text-[12px] font-medium text-[var(--text-primary)]">
			<ContactAvatar src={conversation.avatar} alt="" size="xs" className="!size-[18px] border-0" />
			<span className="truncate">{conversation.name}</span>
			<ChannelDot type={conversation.channel} size="xs" />
			<span className="sr-only">{fa ? `از ${channelLabel(conversation.channel, 'fa')}` : `on ${channelLabel(conversation.channel, 'en')}`}</span>
		</span>
	)
}

function StoreOrderChip({ order }: { order: PaymentRowData['storeOrder'] }) {
	const { fa } = useFormat()
	if (!order) return null
	if (order.number) return <span className="inline-flex items-center gap-1 rounded-full bg-[var(--bg-muted)] px-2 py-0.5 text-[12px] font-medium text-[var(--text-primary)]"><PackageCheck className="size-3.5" aria-hidden />{fa ? 'ووکامرس' : 'WooCommerce'} #{order.number}</span>
	if (order.queued) return <span title={order.error ?? undefined} className="inline-flex items-center gap-1 rounded-full bg-[var(--bg-muted)] px-2 py-0.5 text-[12px] text-[var(--text-secondary)]"><PackageCheck className="size-3.5" aria-hidden />{fa ? 'در صف ووکامرس' : 'Queued for WooCommerce'}</span>
	if (order.error) return <span title={order.error} className="inline-flex items-center gap-1 rounded-full bg-red-50 px-2 py-0.5 text-[12px] font-medium text-red-700"><PackageX className="size-3.5" aria-hidden />{fa ? 'در ووکامرس ثبت نشد' : 'Not on WooCommerce'}</span>
	return null
}

type Action = 'confirm' | 'cancel' | 'reject'

/** Money that does not fit the amount: part received so far, or the extra beyond it. */
function MoneyChip({ row }: { row: PaymentRowData }) {
	const { fa, num } = useFormat()
	if (row.overpaidAmount) return <span className="inline-flex items-center rounded-full bg-amber-50 px-2 py-0.5 text-[12px] font-medium text-amber-800">{fa ? `${num(row.overpaidAmount)} اضافه` : `${num(row.overpaidAmount)} extra`}</span>
	if (row.partialAmount && row.status !== 'PAID') return <span className="inline-flex items-center rounded-full bg-amber-50 px-2 py-0.5 text-[12px] font-medium text-amber-800">{fa ? `${num(row.partialAmount)} رسیده` : `${num(row.partialAmount)} received`}</span>
	return null
}

/** Runs a decision on a payment; it asks once more before acting unless `immediate`. */
function usePaymentAction(paymentId: string, onDone?: () => void) {
	const router = useRouter()
	const { fa } = useFormat()
	const [busy, setBusy] = useState<Action | null>(null)
	const [armed, setArmed] = useState<Action | null>(null)
	const [error, setError] = useState<string | null>(null)
	useEffect(() => {
		if (!armed) return
		const timer = window.setTimeout(() => setArmed(null), 4000)
		return () => window.clearTimeout(timer)
	}, [armed])
	async function run(action: Action, immediate = false) {
		if (!immediate && armed !== action) { setArmed(action); return }
		setArmed(null)
		setBusy(action)
		setError(null)
		try {
			const response = await fetch(`/api/payments/${paymentId}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action }) })
			if (!response.ok && response.status !== 409) throw new Error('failed')
			onDone?.()
			router.refresh()
		} catch {
			setError(fa ? 'انجام نشد؛ دوباره تلاش کنید.' : 'That did not work; try again.')
		} finally {
			setBusy(null)
		}
	}
	return { busy, armed, error, run }
}

function CopyLinkButton({ url, compact }: { url: string; compact?: boolean }) {
	const { fa } = useFormat()
	const [done, setDone] = useState(false)
	const label = done ? (fa ? 'کپی شد' : 'Copied') : (fa ? 'کپی لینک' : 'Copy link')
	return (
		<button
			type="button"
			title={fa ? 'کپی لینک صفحهٔ پرداخت' : 'Copy the payment page link'}
			onClick={async (event) => {
				event.stopPropagation()
				if (await copyText(url)) { setDone(true); window.setTimeout(() => setDone(false), 1500) }
			}}
			className={cn('inline-flex min-h-9 items-center justify-center gap-1.5 rounded-full border px-3 text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]', done ? 'border-transparent bg-emerald-50 text-emerald-700' : 'border-[var(--border-default)] bg-white text-[var(--text-primary)] hover:border-[var(--border-hover)]', compact && 'size-9 justify-center px-0')}
		>
			{done ? <Check className="size-4" aria-hidden /> : <Copy className="size-4" aria-hidden />}
			{compact ? <span className="sr-only">{label}</span> : label}
		</button>
	)
}

/** The decisions on an open payment, side by side: confirm in green, withdraw in red, each asking once more. */
function DecisionButtons({ row, size = 'row', onDone }: { row: PaymentRowData; size?: 'row' | 'sheet'; onDone?: () => void }) {
	const { fa } = useFormat()
	const { busy, armed, error, run } = usePaymentAction(row.id, onDone)
	const review = row.status === 'CLAIMED'
	const big = size === 'sheet'
	const base = cn('inline-flex items-center justify-center gap-1.5 rounded-full border font-bold transition-[background-color,border-color,color] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] disabled:opacity-60', big ? 'min-h-12 rounded-2xl px-4 text-[15px]' : 'min-h-9 px-3 text-[13px]')
	const confirmArmed = armed === 'confirm'
	const stopArmed = armed === 'cancel' || armed === 'reject'
	const stop: Action = review ? 'reject' : 'cancel'
	return (
		<div className={cn('flex items-center gap-1.5', big && 'grid grid-cols-2 gap-2')} onClick={(event) => event.stopPropagation()}>
			<button type="button" disabled={busy !== null} onClick={() => run('confirm')} className={cn(base, confirmArmed ? 'border-emerald-600 bg-emerald-600 text-white' : 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:border-emerald-300 hover:bg-emerald-100')}>
				<Check className="size-4" strokeWidth={2.6} aria-hidden />
				{busy === 'confirm' ? '…' : confirmArmed ? (fa ? 'بله، واریز رسیده' : 'Yes, it arrived') : review ? (fa ? 'واریز رسیده' : 'It arrived') : (fa ? 'تأیید دستی' : 'Confirm')}
			</button>
			<button type="button" disabled={busy !== null} onClick={() => run(stop)} className={cn(base, stopArmed ? 'border-red-600 bg-red-600 text-white' : 'border-red-200 bg-red-50 text-red-700 hover:border-red-300 hover:bg-red-100')}>
				<X className="size-4" strokeWidth={2.6} aria-hidden />
				{busy === stop ? '…' : stopArmed ? (fa ? 'بله، لغو شود' : 'Yes, withdraw') : review ? (fa ? 'نیامده، رد' : 'Reject') : (fa ? 'لغو' : 'Withdraw')}
			</button>
			{error ? <span role="alert" className="col-span-2 text-[12px] text-red-600">{error}</span> : null}
		</div>
	)
}

/**
 * A closed payment (expired, withdrawn, rejected) whose money did arrive:
 * the owner confirms it and everything a paid one does follows.
 */
function LateConfirm({ row, onDone }: { row: PaymentRowData; onDone?: () => void }) {
	const { fa } = useFormat()
	const { busy, armed, error, run } = usePaymentAction(row.id, onDone)
	const confirmArmed = armed === 'confirm'
	const why = row.status === 'EXPIRED' ? (fa ? 'مهلتش تمام شده' : 'It expired') : row.status === 'FAILED' ? (fa ? 'رد شده بود' : 'It was rejected') : (fa ? 'لغو شده بود' : 'It was withdrawn')
	const follows = row.conversation
		? (fa ? 'پیام تأیید برای مشتری می‌رود' : 'the customer is told it is confirmed')
		: row.source === 'API' ? (fa ? 'سایت خبر پرداخت موفق را می‌گیرد' : 'the site is told it was paid') : null
	return (
		<div className="grid gap-2">
			<p className="text-[13px] leading-6 text-[var(--text-secondary)]">
				{fa ? `${why}؛ اگر پولش به حسابتان آمده، تأییدش کنید` : `${why}; if the money reached your account, confirm it`}
				{follows ? (fa ? ` — ${follows} و همه‌چیز مثل یک پرداخت موفق پیش می‌رود.` : ` — ${follows} and it goes on like any paid one.`) : (fa ? '.' : '.')}
			</p>
			<button type="button" disabled={busy !== null} onClick={() => run('confirm')} className={cn('inline-flex min-h-12 items-center justify-center gap-1.5 rounded-2xl border px-4 text-[15px] font-bold transition-[background-color,border-color,color] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] disabled:opacity-60', confirmArmed ? 'border-emerald-600 bg-emerald-600 text-white' : 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:border-emerald-300 hover:bg-emerald-100')}>
				<Check className="size-4" strokeWidth={2.6} aria-hidden />
				{busy === 'confirm' ? '…' : confirmArmed ? (fa ? 'بله، واریز رسیده؛ تأیید شود' : 'Yes, it arrived; confirm') : (fa ? 'واریز رسیده، تأیید دستی' : 'It arrived, confirm by hand')}
			</button>
			{error ? <span role="alert" className="text-[12px] text-red-600">{error}</span> : null}
			{/* The usual next step after an expiry: send the same amount again. */}
			{row.source !== 'API' ? (
				<Link
					href={`/payments?again=${row.baseAmount}&desc=${encodeURIComponent(row.title)}`}
					onClick={onDone}
					className="inline-flex min-h-11 items-center justify-center rounded-2xl border border-[var(--border-default)] px-4 text-[13px] font-bold text-[var(--text-primary)] hover:border-[var(--border-hover)]"
				>
					{fa ? 'ساخت لینک تازه با همین مبلغ' : 'New link for the same amount'}
				</Link>
			) : null}
		</div>
	)
}

/**
 * Trashes a closed payment after the shared confirm dialog says what goes
 * with it; the «بازگردانی» snackbar brings it back for a few minutes. `icon` is the desktop row's square button; `sheet` the
 * full-width one at the foot of the detail sheet.
 */
function DeletePaymentButton({ row, variant, onDone }: { row: PaymentRowData; variant: 'icon' | 'sheet'; onDone?: () => void }) {
	const router = useRouter()
	const { fa, num } = useFormat()
	const [confirming, setConfirming] = useState(false)
	const [busy, setBusy] = useState(false)
	const [error, setError] = useState<string | null>(null)
	const label = fa ? 'حذف تراکنش' : 'Delete payment'
	const paid = row.status === 'PAID'
	const description = [
		`#${displayOrderCode(row.reference)} · ${num(row.baseAmount)} ${fa ? 'تومان' : 'Toman'} · ${row.title}.`,
		paid
			? (fa ? 'از فهرست پرداخت‌ها، آمار درآمد و سابقهٔ خرید مشتری پاک می‌شود. پولی که واریز شده و سفارش دست نمی‌خورند.' : 'It leaves the payments list, the revenue figures and the customer’s purchase history. The money received and the order are not touched.')
			: (fa ? 'از فهرست پرداخت‌ها پاک می‌شود و لینک پرداختش دیگر باز نمی‌شود.' : 'It leaves the payments list and its payment link stops opening.'),
		row.source === 'API' ? (fa ? 'سایت متصل هم دیگر نمی‌تواند وضعیتش را استعلام کند.' : 'The connected site can no longer look it up either.') : null,
	].filter(Boolean).join(' ')

	async function remove() {
		setBusy(true)
		setError(null)
		try {
			const response = await fetch(`/api/payments/${row.id}`, { method: 'DELETE' })
			if (response.status === 409) throw new Error(fa ? 'پرداخت باز را اول لغو کنید، بعد حذفش کنید.' : 'Withdraw the open payment first, then delete it.')
			if (!response.ok && response.status !== 404) throw new Error(fa ? 'حذف نشد؛ دوباره تلاش کنید.' : 'It was not deleted; try again.')
			setConfirming(false)
			if (response.ok) queueUndo('payment', [row.id], fa ? 'تراکنش' : 'payment')
			onDone?.()
			router.refresh()
		} catch (cause) {
			setError(cause instanceof Error ? cause.message : String(cause))
		} finally {
			setBusy(false)
		}
	}

	// The dialog portals out of the row, but React still bubbles its clicks to the row.
	return (
		<span className="contents" onClick={(event) => event.stopPropagation()}>
			<button
				type="button"
				title={label}
				onClick={() => { setError(null); setConfirming(true) }}
				className={cn(
					'inline-flex items-center justify-center gap-1.5 border font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]',
					variant === 'icon'
						? cn(DANGER_ICON_BUTTON, 'border-[var(--border-default)] bg-white hover:border-[var(--danger-border)]')
						: cn('min-h-11 w-full rounded-2xl px-4 text-[13px]', DANGER_QUIET_TONE),
				)}
			>
				<Trash2 className="size-4" aria-hidden />
				{variant === 'icon' ? <span className="sr-only">{label}</span> : label}
			</button>
			<ConfirmDialog
				open={confirming}
				title={fa ? 'این تراکنش حذف شود؟' : 'Delete this payment?'}
				description={description}
				confirmLabel={label}
				cancelLabel={fa ? 'انصراف' : 'Cancel'}
				busy={busy}
				error={error}
				undoNote={fa ? 'تا چند ثانیه بعد از حذف، «بازگردانی» پایین صفحه برش می‌گرداند.' : 'For a few seconds after deleting, Undo at the bottom of the screen brings it back.'}
				onConfirm={remove}
				onClose={() => { if (!busy) setConfirming(false) }}
			/>
		</span>
	)
}

function Detail({ row, onClose }: { row: PaymentRowData; onClose: () => void }) {
	const { fa, num, time, clock } = useFormat()
	const open = row.status === 'PENDING' || row.status === 'CLAIMED'
	const late = row.status === 'EXPIRED' || row.status === 'CANCELLED' || row.status === 'FAILED'
	const minutes = Math.max(0, Math.ceil((new Date(row.expiresAt).getTime() - Date.now()) / 60_000))
	const steps: Array<{ label: string; at: string | null; state: 'done' | 'now' | 'bad' }> = [
		{ label: row.conversation ? (fa ? `ساخته و در گفتگوی ${channelLabel(row.conversation.channel, 'fa')} فرستاده شد` : `Created and sent on ${channelLabel(row.conversation.channel, 'en')}`) : row.source === 'API' ? (fa ? `از سایت ${row.siteName ?? ''} ساخته شد` : `Created by ${row.siteName ?? 'the site'}`) : (fa ? 'لینک پرداخت ساخته شد' : 'Payment link created'), at: row.createdAt, state: 'done' },
		...(row.claimedAt ? [{ label: fa ? 'مشتری گفت پرداخت کرده' : 'The customer said they paid', at: row.claimedAt, state: 'done' as const }] : []),
		row.status === 'PAID'
			? { label: row.confirmedBy === 'AUTO' ? (fa ? 'پیامک بانک رسید؛ خودکار تأیید شد' : 'The bank SMS arrived; confirmed automatically') : (fa ? 'دستی تأیید شد' : 'Confirmed by hand'), at: row.paidAt, state: 'done' }
			: row.status === 'PENDING' ? { label: fa ? 'منتظر پیامک واریز بانک' : 'Waiting for the bank’s deposit SMS', at: null, state: 'now' }
			: row.status === 'CLAIMED' ? { label: fa ? 'منتظر تصمیم شما' : 'Waiting for your decision', at: null, state: 'now' }
			: row.status === 'EXPIRED' ? { label: fa ? 'مهلت تمام شد' : 'Expired', at: row.expiresAt, state: 'bad' }
			: row.status === 'FAILED' ? { label: fa ? 'رد شد' : 'Rejected', at: row.resolvedAt, state: 'bad' }
			: { label: fa ? 'لغو شد' : 'Withdrawn', at: row.resolvedAt, state: 'bad' },
	]
	const itemsTotal = row.items.reduce((sum, item) => sum + (item.unitPrice ?? 0) * item.quantity, 0)

	return (
		<SideSheet
			fit
			title={row.title}
			subtitle={`#${displayOrderCode(row.reference)}`}
			onClose={onClose}
			closeLabel={fa ? 'بستن' : 'Close'}
			className="md:w-[min(28rem,calc(100vw-1.5rem))]"
			icon={<BankMark bankKey={row.bankKey} size={40} />}
			footer={open ? (
				<div className="grid gap-2">
					<DecisionButtons row={row} size="sheet" onDone={onClose} />
					<CopyLinkButton url={row.payUrl} />
					<p className="text-center text-[12px] leading-5 text-[var(--text-muted)]">{fa ? 'برای حذف این تراکنش، اول «لغو» را بزنید.' : 'To delete this payment, withdraw it first.'}</p>
				</div>
			) : (
				<div className="grid gap-2">
					{late ? <LateConfirm row={row} onDone={onClose} /> : null}
					<DeletePaymentButton row={row} variant="sheet" onDone={onClose} />
				</div>
			)}
		>
			<div className="grid gap-5">
				<div className="grid justify-items-center gap-1.5 rounded-2xl bg-[var(--bg-surface)] px-4 py-5 text-center">
					<PaymentStatusChip status={row.status} confirmedBy={row.confirmedBy} />
					<p className="text-[28px] font-extrabold tabular-nums leading-10 text-[var(--text-primary)]">{num(row.baseAmount)} <span className="text-[13px] font-normal text-[var(--text-muted)]">{fa ? 'تومان' : 'Toman'}</span></p>
					<p className="text-[13px] text-[var(--text-muted)]">
						{fa ? 'واریز دقیق' : 'Exact transfer'} <span className="font-bold tabular-nums text-[var(--text-secondary)]">{num(row.payAmount)}</span> · {fa ? 'به کارت' : 'to'} <span dir="ltr" className="font-mono">••{row.last4}</span>
						{row.payAmount > row.baseAmount ? (
							<span className="mt-0.5 block text-[12px]">
								{fa
									? `${num(row.payAmount - row.baseAmount)} تومانِ اضافه شناسهٔ این واریز است تا پیامک بانک خودکار به همین سفارش وصل شود.`
									: `The extra ${num(row.payAmount - row.baseAmount)} Toman identifies this transfer so the bank SMS matches it automatically.`}
							</span>
						) : null}
						{row.status === 'PENDING' && minutes > 0 ? <> · {fa ? `${num(minutes)} دقیقه مانده` : `${minutes} min left`}</> : null}
					</p>
					{row.partialAmount ? (
						<p className="text-[13px] text-amber-800">
							{row.status === 'PAID'
								? (fa ? `در دو مرحله رسید: اول ${num(row.partialAmount)} تومان، بعد بقیه` : `Arrived in two parts: ${num(row.partialAmount)} Toman first, then the rest`)
								: (fa ? `${num(row.partialAmount)} تومان رسیده؛ بقیه از مشتری خواسته شده` : `${num(row.partialAmount)} Toman received; the customer was asked for the rest`)}
						</p>
					) : null}
					{row.overpaidAmount ? (
						<p className="text-[13px] text-amber-800">{fa ? `مشتری ${num(row.overpaidAmount)} تومان بیشتر واریز کرده؛ برگردانید یا در خرید بعدی حساب کنید.` : `The customer sent ${num(row.overpaidAmount)} Toman more; return it or count it toward the next purchase.`}</p>
					) : null}
					<StoreOrderChip order={row.storeOrder} />
				</div>

				{row.conversation ? (
					<div className="grid gap-2">
						<p className="text-[12px] font-medium text-[var(--text-muted)]">{fa ? 'گفتگو' : 'Conversation'}</p>
						<Link href={`/conversations/${row.conversation.id}`} className="group grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 rounded-2xl border border-[var(--border-default)] bg-white p-3 transition-colors hover:border-[var(--border-hover)]">
							<span className="relative">
								<ContactAvatar src={row.conversation.avatar} alt="" size="md" />
								<ChannelAvatarMark type={row.conversation.channel} />
							</span>
							<span className="min-w-0">
								<b className="block truncate text-[13px] text-[var(--text-primary)]">{row.conversation.name}</b>
								<span className="block truncate text-[12px] text-[var(--text-muted)]">{row.conversation.lastMessage ? `«${row.conversation.lastMessage}»` : channelLabel(row.conversation.channel, fa ? 'fa' : 'en')}</span>
							</span>
							<span className="inline-flex items-center gap-1 text-[13px] font-medium text-[var(--text-secondary)] group-hover:text-[var(--text-primary)]"><MessageSquareText className="size-4" aria-hidden />{fa ? 'باز کردن' : 'Open'}</span>
						</Link>
						{row.customerBlocked != null ? <CustomerCardPaySwitch paymentId={row.id} blocked={row.customerBlocked} /> : null}
					</div>
				) : row.customerName ? (
					<p className="text-[13px] text-[var(--text-secondary)]">{fa ? 'مشتری: ' : 'Customer: '}<b className="text-[var(--text-primary)]">{row.customerName}</b></p>
				) : null}

				{row.items.length ? (
					<div className="grid gap-2">
						<p className="text-[12px] font-medium text-[var(--text-muted)]">{fa ? 'اقلام' : 'Items'}</p>
						<ul className="grid gap-0 rounded-2xl border border-[var(--border-default)] px-3.5">
							{row.items.map((item, index) => (
								<li key={index} className="flex items-center justify-between gap-3 border-b border-[var(--border-subtle)] py-2.5 text-[13px] last:border-b-0">
									<span className="min-w-0"><span className="block truncate text-[var(--text-primary)]">{item.name}</span><span className="text-[12px] text-[var(--text-muted)]">{fa ? `${num(item.quantity)} عدد` : `× ${item.quantity}`}</span></span>
									{item.unitPrice != null ? <span className="shrink-0 tabular-nums font-medium">{num(item.unitPrice * item.quantity)}</span> : null}
								</li>
							))}
							{itemsTotal && itemsTotal !== row.baseAmount ? <li className="flex justify-between py-2 text-[12px] text-[var(--text-muted)]"><span>{fa ? 'جمع اقلام' : 'Items total'}</span><span className="tabular-nums">{num(itemsTotal)}</span></li> : null}
						</ul>
					</div>
				) : null}

				<div className="grid gap-2">
					<p className="text-[12px] font-medium text-[var(--text-muted)]">{fa ? 'مسیر پرداخت' : 'Timeline'}</p>
					<ol className="grid gap-0">
						{steps.map((step, index) => (
							<li key={index} className="grid grid-cols-[1rem_minmax(0,1fr)_auto] items-center gap-2.5 py-1.5 text-[13px] text-[var(--text-secondary)]">
								<span className={cn('relative mx-auto size-2.5 rounded-full text-amber-500', step.state === 'done' ? 'bg-emerald-500' : step.state === 'now' ? 'bg-amber-500 ring-4 ring-amber-100' : 'bg-[var(--border-strong)]')}>{step.state === 'now' && <span className="ui-live-ring" />}</span>
								<span>{step.label}</span>
								<time className="text-[12px] tabular-nums text-[var(--text-muted)]" title={step.at ? time(step.at) : undefined}>{step.at ? clock(step.at) : '—'}</time>
							</li>
						))}
					</ol>
				</div>
			</div>
		</SideSheet>
	)
}

/**
 * The payments as a list: on desktop each row carries its decisions as
 * buttons; on phones a row is one tap target. Tapping or clicking a row
 * opens its detail (side sheet / bottom sheet) with the conversation, the
 * items and the timeline.
 */
export function PaymentsList({ rows }: { rows: PaymentRowData[] }) {
	const { fa, num, time } = useFormat()
	const router = useRouter()
	const [openId, setOpenId] = useState<string | null>(null)
	const selected = rows.find((row) => row.id === openId) ?? null
	// R1-A: a claim made in a chat is decided in that conversation, so its row opens it.
	const inChat = (row: PaymentRowData) => (row.status === 'CLAIMED' && row.conversation ? row.conversation.id : null)
	const openRow = (row: PaymentRowData) => {
		const chat = inChat(row)
		if (chat) router.push(`/conversations/${chat}`)
		else setOpenId(row.id)
	}

	return (
		<>
			<div aria-hidden className="hidden grid-cols-[2.25rem_minmax(0,1.6fr)_minmax(0,.9fr)_minmax(0,.9fr)_minmax(13rem,auto)] gap-4 border-y border-[var(--border-subtle)] bg-[var(--bg-surface)] px-5 py-2 text-[12px] font-medium text-[var(--text-muted)] md:grid">
				<span />
				<span>{fa ? 'پرداخت' : 'Payment'}</span>
				<span>{fa ? 'مبلغ' : 'Amount'}</span>
				<span>{fa ? 'وضعیت' : 'Status'}</span>
				<span className="text-end">{fa ? 'کارها' : 'Actions'}</span>
			</div>
			<LiveArrivalProvider ids={rows.map((row) => row.id)}>
			<ul className="divide-y divide-[var(--border-subtle)] border-t border-[var(--border-subtle)] md:border-t-0">
				{rows.map((row) => {
					const open = row.status === 'PENDING' || row.status === 'CLAIMED'
					const meta = [row.conversation ? null : row.subject, row.siteName, !row.conversation && row.customerName && row.title !== row.customerName ? row.customerName : null, time(row.createdAt)].filter(Boolean).join(' · ')
					return (
						<li key={row.id}>
							{/* PY-x2: a new payment comes in like a new conversation or order. */}
							<LiveArrivalItem itemId={row.id}>
							<div
								role="button"
								tabIndex={0}
								aria-label={inChat(row)
									? (fa ? `منتظر تأیید شما در گفتگو: ${row.title}، ${num(row.payAmount)} تومان` : `Waiting for you in the chat: ${row.title}, ${row.payAmount} Toman`)
									: (fa ? `جزئیات ${row.title}، ${num(row.baseAmount)} تومان` : `Details of ${row.title}, ${row.baseAmount} Toman`)}
								onClick={() => openRow(row)}
								onKeyDown={(event) => {
									// Keys on the buttons inside (and the dialogs they open) are theirs.
									if (event.target !== event.currentTarget) return
									if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); openRow(row) }
								}}
								className={cn(
									'grid cursor-pointer grid-cols-[2.25rem_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 px-4 py-3 transition-colors hover:bg-[var(--bg-surface)] focus-visible:bg-[var(--bg-surface)] focus-visible:outline-none active:bg-[var(--bg-hover)] sm:px-5 md:grid-cols-[2.25rem_minmax(0,1.6fr)_minmax(0,.9fr)_minmax(0,.9fr)_minmax(13rem,auto)] md:gap-x-4',
									openId === row.id && 'bg-[var(--bg-surface)]',
								)}
							>
								<span className="row-span-2 md:row-span-1"><BankMark bankKey={row.bankKey} size={36} /></span>
								<div className="min-w-0">
									<p className="flex min-w-0 items-center gap-2">
										<span className="truncate text-[13px] font-bold text-[var(--text-primary)]">{row.title}</span>
										<span dir="ltr" className="hidden shrink-0 font-mono text-[12px] text-[var(--text-muted)] sm:inline">#{displayOrderCode(row.reference)}</span>
									</p>
									<p className="mt-0.5 hidden min-w-0 items-center gap-1.5 text-[12px] text-[var(--text-muted)] md:flex">
										{row.conversation ? <FromChip conversation={row.conversation} /> : null}
										<span className="truncate">{meta}</span>
									</p>
								</div>
								<div className="text-end md:text-start">
									<p className="whitespace-nowrap text-[15px] font-bold tabular-nums text-[var(--text-primary)]">{num(row.baseAmount)} <span className="text-[12px] font-normal text-[var(--text-muted)]">{fa ? 'تومان' : 'Toman'}</span></p>
									<p className="hidden truncate text-[12px] text-[var(--text-muted)] md:block">{fa ? 'واریز دقیق' : 'Exact'} <span className="tabular-nums">{num(row.payAmount)}</span> · <span dir="ltr" className="font-mono">••{row.last4}</span></p>
								</div>
								{/* Phones: status and where it came from on the second line, a chevron at the end. */}
								<div className="col-start-2 col-end-4 flex min-w-0 items-center gap-1.5 md:col-auto">
									<PaymentStatusChip status={row.status} confirmedBy={row.confirmedBy} size="sm" />
									<MoneyChip row={row} />
									<span className="hidden md:inline-flex"><StoreOrderChip order={row.storeOrder} /></span>
									<span className="flex min-w-0 md:hidden">{row.conversation ? <FromChip conversation={row.conversation} /> : <span className="truncate text-[12px] text-[var(--text-muted)]">{row.subject}</span>}</span>
									<ChevronLeft className="ms-auto size-4 shrink-0 text-[var(--text-hint)] md:hidden ltr:rotate-180" aria-hidden />
								</div>
								<div className="hidden items-center justify-end gap-1.5 md:flex">
									{inChat(row) ? (
										<span className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-[var(--border-default)] px-3.5 text-[13px] font-medium text-[var(--text-primary)]"><MessageSquareText className="size-4" aria-hidden />{fa ? 'بررسی در گفتگو' : 'Review in chat'}</span>
									) : open ? (
										<>
											<CopyLinkButton url={row.payUrl} compact />
											<DecisionButtons row={row} />
										</>
									) : (
										<>
											<span className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-[var(--border-default)] px-3.5 text-[13px] font-medium text-[var(--text-secondary)]"><ReceiptText className="size-4" aria-hidden />{fa ? 'جزئیات' : 'Details'}</span>
											<DeletePaymentButton row={row} variant="icon" onDone={() => { if (openId === row.id) setOpenId(null) }} />
										</>
									)}
								</div>
							</div>
							</LiveArrivalItem>
						</li>
					)
				})}
			</ul>
			</LiveArrivalProvider>
			<AnimatePresence>
			{selected ? <Detail row={selected} onClose={() => setOpenId(null)} /> : null}
			</AnimatePresence>
		</>
	)
}

