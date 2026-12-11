'use client'

import { useEffect, useRef, useState } from 'react'
import { useLocale } from 'next-intl'
import { ChevronLeft, ChevronRight, Loader2, Smartphone } from '@/components/ui/icons'
import { MobileBottomSheet } from '@/components/ui/mobile-bottom-sheet'
import { SAVED_BEAT_MS, SaveButton, useSaveState } from '@/components/ui/save-button'
import {
	DECISION_ROW_CLASS,
	DecisionStamp,
	FoldingItem,
	SheetCloseButton,
	useAgo,
	useLandAndFold,
	useLater,
} from '@/components/payments/payment-review-sheet'
import { cn } from '@/lib/utils'

export interface DepositSuggestion {
	id: string
	label: string
	name?: string | null
	amount: string
	hint?: string | null
	short?: boolean
}

type Outcome = 'attached' | 'dismissed'

/**
 * A deposit no order asked for, as one row of «منتظر تصمیم شما». It opens a
 * sheet with the bank SMS and the payments it is close to: pick one and
 * attach it, or dismiss the deposit (asked once more first).
 */
export function UnmatchedDepositRow({
	smsId,
	amount,
	receivedAt,
	smsText,
	suggestions,
}: {
	smsId: string
	/** Whole tomans; null when the SMS did not say. */
	amount: number | null
	receivedAt: string
	smsText: string | null
	suggestions: DepositSuggestion[]
}) {
	const fa = useLocale() !== 'en'
	const locale = fa ? 'fa' : 'en'
	const triggerRef = useRef<HTMLButtonElement>(null)
	const [open, setOpen] = useState(false)
	const [picked, setPicked] = useState<string | null>(suggestions.length === 1 ? suggestions[0].id : null)
	const [armed, setArmed] = useState(false)
	const [dismissing, setDismissing] = useState(false)
	const [error, setError] = useState<string | null>(null)
	const [outcome, setOutcome] = useState<Outcome | null>(null)
	const save = useSaveState(60_000)
	const later = useLater()
	const { folded, land } = useLandAndFold()
	const ago = useAgo(receivedAt, locale)
	const working = save.state !== 'idle' || dismissing
	const Chevron = fa ? ChevronLeft : ChevronRight
	const number = (value: number) => value.toLocaleString(fa ? 'fa-IR' : 'en-US')
	const amountLabel = amount != null ? `${number(amount)} ${fa ? 'تومان' : 'Toman'}` : (fa ? 'مبلغ نامشخص' : 'Unknown amount')

	useEffect(() => {
		if (!armed) return
		const timer = window.setTimeout(() => setArmed(false), 4000)
		return () => window.clearTimeout(timer)
	}, [armed])

	function finish(result: Outcome) {
		setOpen(false)
		setOutcome(result)
		land()
	}

	async function resolve(paymentId: string | null) {
		if (working) return
		if (paymentId === null && !armed) { setArmed(true); return }
		setArmed(false)
		setError(null)
		if (paymentId) save.start()
		else setDismissing(true)
		try {
			const response = await fetch(`/api/payments/sms/${smsId}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ paymentId }) })
			if (!response.ok) throw new Error('failed')
		} catch {
			save.fail()
			setDismissing(false)
			setError(fa ? 'ثبت نشد؛ دوباره تلاش کنید.' : 'That did not go through; try again.')
			return
		}
		if (paymentId) {
			save.done()
			later(SAVED_BEAT_MS, () => finish('attached'))
		} else finish('dismissed')
	}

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
				{/* Owner's pick P1: the same amber row as a payment waiting for you. */}
				<span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-full bg-[var(--warn-soft)] text-[var(--warn-ink)]">
					<Smartphone className="size-[17px]" />
				</span>
				<span className="grid min-w-0 flex-1 leading-6">
					<b className="truncate text-[15px] text-[var(--text-primary)]">{fa ? 'واریزی که به پرداختی نخورد' : 'A deposit that matched no payment'}</b>
					<span className="truncate text-[12px] text-[var(--text-muted)]">
						{fa ? 'پیامک بانک' : 'Bank SMS'}{ago ? ` · ${ago}` : ''}
						{suggestions.length ? ` · ${fa ? `${number(suggestions.length)} پرداخت نزدیک` : `${suggestions.length} close payment${suggestions.length === 1 ? '' : 's'}`}` : ''}
					</span>
				</span>
				<span className="grid shrink-0 justify-items-end">
					{outcome ? (
						<DecisionStamp tone={outcome === 'attached' ? 'good' : 'quiet'} label={outcome === 'attached' ? (fa ? 'وصل شد' : 'Attached') : (fa ? 'نادیده گرفته شد' : 'Dismissed')} />
					) : (
						<>
							<b className="text-[15px] font-extrabold tabular-nums text-[var(--text-primary)]">{amount != null ? number(amount) : '—'}{amount != null ? <span className="ms-1 text-[12px] font-normal text-[var(--text-muted)] md:hidden">{fa ? 'تومان' : 'Toman'}</span> : null}</b>
							<span className="text-[12px] text-[var(--text-muted)] max-md:hidden">{fa ? 'انتخاب پرداخت' : 'Pick the payment'}</span>
						</>
					)}
				</span>
				<Chevron className={cn('size-4 shrink-0 text-[var(--text-muted)] transition-opacity', outcome && 'opacity-0')} aria-hidden />
			</button>

			<MobileBottomSheet
				open={open}
				onClose={() => { if (!working) setOpen(false) }}
				triggerRef={triggerRef}
				mobileOnly={false}
				title={fa ? 'واریز بدون سفارش' : 'Deposit with no order'}
				description={amountLabel}
				closeLabel={fa ? 'بستن واریز بدون سفارش' : 'Close deposit'}
				footer={
					<div className="grid gap-2">
						<div className="flex gap-2">
							<SheetCloseButton onClick={() => setOpen(false)} disabled={working} fa={fa} />
							<SaveButton
								state={save.state}
								dirty={picked !== null}
								disabled={dismissing}
								onClick={() => picked && resolve(picked)}
								label={fa ? 'وصل کن' : 'Attach'}
								savingLabel={fa ? 'در حال وصل کردن…' : 'Attaching…'}
								savedLabel={fa ? 'وصل شد' : 'Attached'}
								className={cn('flex-1 text-[15px]', picked === null && save.state === 'idle' && 'bg-[#c9c8c4] shadow-none hover:bg-[#c9c8c4]')}
							/>
						</div>
						{error ? <p role="alert" className="text-center text-[13px] text-red-600">{error}</p> : null}
					</div>
				}
			>
				<div className="grid gap-4">
					<p className="text-[13px] leading-7 text-[var(--text-secondary)]">
						{fa
							? `${amountLabel} به کارت نشسته ولی با هیچ پرداختی دقیقاً برابر نیست. اگر برای ${suggestions.length > 1 ? 'یکی از این‌ها' : 'این پرداخت'} است، انتخابش کنید.`
							: `${amountLabel} arrived but equals no payment exactly. If it is for ${suggestions.length > 1 ? 'one of these' : 'this payment'}, pick it.`}
					</p>

					{smsText ? (
						<p dir="auto" className="whitespace-pre-line rounded-2xl bg-[var(--bg-surface)] px-3.5 py-3 text-[13px] leading-6 text-[var(--text-secondary)] [overflow-wrap:anywhere]">{smsText}</p>
					) : null}

					<div role="radiogroup" aria-label={fa ? 'پرداخت‌های نزدیک' : 'Close payments'} className="grid gap-2">
						{suggestions.map((suggestion) => {
							const on = picked === suggestion.id
							return (
								<button
									key={suggestion.id}
									type="button"
									role="radio"
									aria-checked={on}
									disabled={working}
									onClick={() => setPicked(suggestion.id)}
									className={cn(
										'flex w-full items-center gap-3 rounded-2xl border p-3 text-start transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]',
										on ? 'border-black bg-[var(--bg-surface)]' : 'border-[var(--border-default)] bg-white hover:border-[var(--border-hover)]',
									)}
								>
									<span aria-hidden className={cn('grid size-5 shrink-0 place-items-center rounded-full border-[1.5px]', on ? 'border-black' : 'border-black/25')}>
										<span className={cn('size-2.5 rounded-full bg-black transition-transform duration-press motion-reduce:transition-none', on ? 'scale-100' : 'scale-0')} />
									</span>
									<span className="grid min-w-0 flex-1 gap-0.5">
										<span className="flex min-w-0 items-baseline gap-2">
											<b dir="ltr" className="shrink-0 font-mono text-[13px] text-[var(--text-primary)]">{suggestion.label}</b>
											{suggestion.name ? <span className="truncate text-[13px] text-[var(--text-secondary)]">{suggestion.name}</span> : null}
										</span>
										{suggestion.hint ? (
											<span className={cn('text-[12px] leading-5', suggestion.short ? 'text-amber-700' : 'text-emerald-700')}>{suggestion.hint}</span>
										) : null}
									</span>
									<span className="shrink-0 text-[15px] font-bold tabular-nums text-[var(--text-primary)]">{suggestion.amount}</span>
								</button>
							)
						})}
					</div>

					<button
						type="button"
						onClick={() => resolve(null)}
						disabled={working}
						className={cn(
							'mx-auto inline-flex min-h-9 items-center gap-1.5 rounded-control px-3 text-[13px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] disabled:opacity-50',
							armed ? 'bg-red-50 text-red-700 hover:bg-red-100' : 'text-[var(--text-muted)] hover:text-red-700',
						)}
					>
						{dismissing ? <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden /> : null}
						{armed ? (fa ? 'بله، نادیده بگیر' : 'Yes, dismiss it') : (fa ? 'هیچ‌کدام؛ نادیده بگیر' : 'None of these; dismiss')}
					</button>
				</div>
			</MobileBottomSheet>
		</FoldingItem>
	)
}
