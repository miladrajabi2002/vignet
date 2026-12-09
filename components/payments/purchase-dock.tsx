'use client'

import { useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useRouter } from 'next/navigation'
import { Check, ShoppingBag } from '@/components/ui/icons'
import { MobileBottomSheet } from '@/components/ui/mobile-bottom-sheet'
import { SAVED_BEAT_MS, SaveButton, useSaveState } from '@/components/ui/save-button'
import { DecisionStamp, SheetCloseButton, STAMP_BEAT_MS, formatToman, useAgo, useLater } from '@/components/payments/payment-review-sheet'
import { useMediaQuery } from '@/lib/hooks/use-media-query'
import { cn } from '@/lib/utils'

export interface DockPurchase {
	/** The card payment behind it: «رسیدگی شد» marks this one. */
	paymentId: string
	/** Display code, without the leading #. */
	code: string
	total: number
	/** ISO string: when the money was confirmed. */
	paidAt: string
	customerName: string | null
	/** The receipt body (PurchaseCard, plain, without its own actions). */
	card: ReactNode
}

/** Phones dock what waits for the owner above the reply box (as PaymentReviewSheet does). */
const PEEK_QUERY = '(max-width: 767px)'

async function markHandled(paymentId: string) {
	const response = await fetch(`/api/payments/${paymentId}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'handled' }) })
	if (!response.ok) throw new Error('failed')
}

/**
 * «خرید موفق» on phones: a paid order waits for the owner to deliver it, so
 * instead of a banner at the top of a long thread it docks over the reply box
 * as a tab, «خرید موفق · منتظر رسیدگی · مبلغ», the same tab «منتظر تأیید شما»
 * uses for a payment review. A tap opens the receipt in a sheet with
 * «رسیدگی شد»; once every order is handled the tab takes the stamp and the
 * page refreshes without it. Wider screens keep the banner (the server
 * renders it with `data-dock`, which only phones hide).
 */
export function PurchaseDock({ purchases, locale }: { purchases: DockPurchase[]; locale: 'fa' | 'en' }) {
	const fa = locale !== 'en'
	const router = useRouter()
	const later = useLater()
	const triggerRef = useRef<HTMLButtonElement>(null)
	const phone = useMediaQuery(PEEK_QUERY)
	const [slot, setSlot] = useState<HTMLElement | null>(null)
	const [open, setOpen] = useState(false)
	const [handled, setHandled] = useState<string[]>([])
	const [error, setError] = useState<string | null>(null)
	const nf = new Intl.NumberFormat(fa ? 'fa-IR' : 'en-US')

	useEffect(() => {
		setSlot(phone ? document.querySelector<HTMLElement>('[data-composer-peek]') : null)
	}, [phone])

	const left = purchases.filter((purchase) => !handled.includes(purchase.paymentId))
	const allDone = purchases.length > 0 && left.length === 0
	const single = purchases.length === 1 ? purchases[0] : null

	// Read when a timer fires, so two quick taps still agree on which was last.
	const handledRef = useRef<string[]>([])
	const refreshing = useRef(false)
	function refreshSoon(ms: number) {
		if (refreshing.current) return
		refreshing.current = true
		later(ms, () => router.refresh())
	}

	async function handle(paymentId: string) {
		setError(null)
		await markHandled(paymentId)
		// Let the check draw in the button, then record it (the last one closes the sheet).
		later(SAVED_BEAT_MS, () => {
			if (!handledRef.current.includes(paymentId)) handledRef.current = [...handledRef.current, paymentId]
			setHandled(handledRef.current)
			if (handledRef.current.length < purchases.length) return
			setOpen(false)
			refreshSoon(STAMP_BEAT_MS)
		})
	}

	function close() {
		setOpen(false)
		// Some handled, some not: the banner and the inbox flag catch up.
		if (handledRef.current.length) refreshSoon(0)
	}

	if (!slot || !purchases.length) return null
	const total = left.reduce((sum, purchase) => sum + purchase.total, 0)

	return (
		<>
			{createPortal(
				<button
					ref={triggerRef}
					type="button"
					data-tone="ok"
					onClick={() => setOpen(true)}
					disabled={allDone}
					aria-haspopup="dialog"
					aria-expanded={open}
					aria-label={allDone
						? (fa ? 'رسیدگی شد' : 'Handled')
						: `${fa ? 'خرید موفق، منتظر رسیدگی شما' : 'Paid order, waiting for you to deliver'} ${formatToman(total, fa)}`}
					className="conv-peek"
				>
					<span aria-hidden className="conv-peek-grab" />
					{allDone ? (
						<span role="status" className="conv-peek-line conv-peek-done">
							<Check className="size-[15px] shrink-0" strokeWidth={3} aria-hidden />
							<b>{fa ? 'رسیدگی شد' : 'Handled'}</b>
						</span>
					) : (
						<span className="conv-peek-line">
							<ShoppingBag className="size-[15px] shrink-0" aria-hidden />
							<b>{left.length > 1 ? (fa ? `${nf.format(left.length)} خرید موفق` : `${left.length} paid orders`) : (fa ? 'خرید موفق' : 'Paid order')}</b>
							<span className="conv-peek-amt tabular-nums">· {fa ? 'منتظر رسیدگی' : 'to deliver'} · {formatToman(total, fa)}</span>
						</span>
					)}
				</button>,
				slot,
			)}

			<MobileBottomSheet
				open={open}
				onClose={close}
				triggerRef={triggerRef}
				title={single ? (fa ? 'خرید موفق' : 'Paid order') : (fa ? `${nf.format(purchases.length)} خرید موفق` : `${purchases.length} paid orders`)}
				description={fa ? 'منتظر رسیدگی شما' : 'Waiting for you to deliver'}
				closeLabel={fa ? 'بستن خرید موفق' : 'Close paid order'}
				footer={
					<div className="grid gap-2">
						<div className="flex gap-2">
							<SheetCloseButton onClick={close} fa={fa} />
							{single ? <HandleButton onHandle={() => handle(single.paymentId)} onError={setError} fa={fa} className="flex-1 text-[15px]" /> : null}
						</div>
						{error ? <p role="alert" className="text-center text-[13px] text-red-600">{error}</p> : null}
					</div>
				}
			>
				<div className="grid gap-4">
					<p className="text-[13px] leading-7 text-[var(--text-secondary)]">
						{fa
							? `${single?.customerName ?? 'مشتری'} پرداخت کرده است. سفارش را آماده و ارسال کنید (یا خدمت را شروع کنید)، بعد «رسیدگی شد» را بزنید.`
							: `${single?.customerName ?? 'The customer'} has paid. Prepare and send the order (or start the service), then mark it handled.`}
					</p>
					{purchases.map((purchase) => (
						<PurchaseSection
							key={purchase.paymentId}
							purchase={purchase}
							locale={locale}
							done={handled.includes(purchase.paymentId)}
							action={single ? null : <HandleButton onHandle={() => handle(purchase.paymentId)} onError={setError} fa={fa} size="sm" />}
						/>
					))}
				</div>
			</MobileBottomSheet>
		</>
	)
}

/** One order in the sheet: its code and when it was paid, the receipt, and (with several) its own «رسیدگی شد». */
function PurchaseSection({ purchase, locale, done, action }: { purchase: DockPurchase; locale: 'fa' | 'en'; done: boolean; action: ReactNode }) {
	const fa = locale !== 'en'
	const ago = useAgo(purchase.paidAt, locale)
	return (
		<section className="grid gap-3 rounded-2xl bg-[var(--bg-surface)] p-3.5">
			<header className="flex items-center gap-2">
				<p className="flex min-w-0 flex-1 items-baseline gap-1.5 text-[15px] font-bold text-[var(--text-primary)]">
					<span className="shrink-0">{fa ? 'سفارش' : 'Order'}</span>
					<span dir="ltr" className="truncate font-mono">#{purchase.code}</span>
				</p>
				{ago ? <span className="shrink-0 text-[12px] text-[var(--text-muted)]">{ago}</span> : null}
			</header>
			{purchase.card}
			{done ? (
				<div className="flex justify-end"><DecisionStamp tone="good" label={fa ? 'رسیدگی شد' : 'Handled'} /></div>
			) : action ? (
				<div className="flex justify-end">{action}</div>
			) : null}
		</section>
	)
}

/** «رسیدگی شد» that shows its own progress and check before the sheet moves on. */
function HandleButton({ onHandle, onError, fa, size = 'md', className }: { onHandle: () => Promise<void>; onError: (message: string | null) => void; fa: boolean; size?: 'sm' | 'md'; className?: string }) {
	const save = useSaveState(60_000)
	return (
		<SaveButton
			state={save.state}
			size={size}
			icon={<Check className="size-4" strokeWidth={2.6} aria-hidden />}
			onClick={async () => {
				save.start()
				onError(null)
				try {
					await onHandle()
					save.done()
				} catch {
					save.fail()
					onError(fa ? 'ثبت نشد؛ دوباره تلاش کنید.' : 'That did not go through; try again.')
				}
			}}
			label={fa ? 'رسیدگی شد' : 'Mark handled'}
			savingLabel={fa ? 'در حال ثبت…' : 'Saving…'}
			savedLabel={fa ? 'ثبت شد' : 'Done'}
			className={cn(className)}
		/>
	)
}
