'use client'

import { useEffect, useState } from 'react'
import { useLocale } from 'next-intl'
import { Check, Loader2, X } from '@/components/ui/icons'
import { cn } from '@/lib/utils'
import type { CardPayStatus } from '@/lib/payments/card/pay-card'

type CardPayAction = 'confirm' | 'reject' | 'cancel'
const AFTER: Record<CardPayAction, CardPayStatus> = { confirm: 'PAID', reject: 'FAILED', cancel: 'CANCELLED' }

const BASE =
	'spatial-press inline-flex min-h-11 items-center justify-center gap-1.5 rounded-2xl border px-3 text-[13px] font-bold ' +
	'transition-[background-color,border-color,color] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] disabled:opacity-60'
const CONFIRM = 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:border-emerald-300 hover:bg-emerald-100'
const CONFIRM_ARMED = 'border-emerald-600 bg-emerald-600 text-white'
const STOP = 'border-red-200 bg-red-50 text-red-700 hover:border-red-300 hover:bg-red-100'
const STOP_ARMED = 'border-red-600 bg-red-600 text-white'

/**
 * The owner's decisions under the payment card in a conversation (owner's
 * call, 2026-12-10: the bank card as before, with «تأیید دستی» and «لغو»).
 * Open: confirm by hand, or withdraw it (a claimed one: «واریز رسیده» or
 * «نیامده، رد»). Closed but not paid: the money may still have arrived, so
 * it can be confirmed late. Each asks once more first: the first tap arms
 * the button for four seconds, the second one sends.
 */
export function CardPayOwnerActions({ authority, status, onStatus, heldUntil = null }: {
	authority: string
	status: CardPayStatus
	onStatus: (next: CardPayStatus) => void
	/** Tehran clock until which a late bank SMS still confirms it by itself (expired or withdrawn). */
	heldUntil?: string | null
}) {
	const fa = useLocale() !== 'en'
	const [busy, setBusy] = useState<CardPayAction | null>(null)
	const [armed, setArmed] = useState<CardPayAction | null>(null)
	const [error, setError] = useState<string | null>(null)
	useEffect(() => {
		if (!armed) return
		const timer = window.setTimeout(() => setArmed(null), 4000)
		return () => window.clearTimeout(timer)
	}, [armed])

	if (status === 'PAID') return null
	const open = status === 'PENDING' || status === 'CLAIMED'
	const review = status === 'CLAIMED'
	const stop: CardPayAction = review ? 'reject' : 'cancel'

	async function run(action: CardPayAction) {
		if (armed !== action) { setArmed(action); return }
		setArmed(null)
		setBusy(action)
		setError(null)
		try {
			const response = await fetch(`/api/payments/${authority}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action }) })
			if (response.ok) onStatus(AFTER[action])
			else if (response.status === 409) {
				// Already decided elsewhere (the bank SMS, another tab): show where it stands.
				const now = (await fetch(`/api/pay/status/${authority}`, { cache: 'no-store' }).then((r) => r.json()).catch(() => null)) as { status?: CardPayStatus } | null
				if (now?.status) onStatus(now.status)
			} else throw new Error('failed')
		} catch {
			setError(fa ? 'انجام نشد؛ دوباره تلاش کنید.' : 'That did not work; try again.')
		} finally {
			setBusy(null)
		}
	}

	const spinner = <Loader2 className="size-4 animate-spin" aria-hidden />
	const failed = error ? <span role="alert" className="col-span-2 text-[12px] text-red-600">{error}</span> : null

	if (!open) {
		// The state above already says why it closed; this says what can still happen.
		const held = heldUntil && status !== 'FAILED'
		return (
			<div className="grid gap-2">
				<p className="text-[12px] leading-6 text-zinc-500">
					{held
						? (fa ? `اگر پیامک بانک تا ${heldUntil} برسد، خودکار تأیید می‌شود. اگر پولش به حسابتان آمده، همین حالا تأییدش کنید.` : `A bank SMS until ${heldUntil} still confirms it. If the money is already in your account, confirm it now.`)
						: (fa ? 'اگر پولش به حسابتان آمده، تأییدش کنید تا به مشتری خبر داده شود.' : 'If the money reached your account, confirm it and the customer is told.')}
				</p>
				<button type="button" disabled={busy !== null} onClick={() => run('confirm')} className={cn(BASE, armed === 'confirm' ? CONFIRM_ARMED : CONFIRM)}>
					{busy === 'confirm' ? spinner : <Check className="size-4" strokeWidth={2.6} aria-hidden />}
					{armed === 'confirm' ? (fa ? 'بله، واریز رسیده؛ تأیید شود' : 'Yes, it arrived; confirm') : (fa ? 'واریز رسیده، تأیید دستی' : 'It arrived, confirm by hand')}
				</button>
				{failed}
			</div>
		)
	}
	const stopArmed = armed === stop
	return (
		<div className="grid grid-cols-2 gap-2">
			<button type="button" disabled={busy !== null} onClick={() => run('confirm')} className={cn(BASE, armed === 'confirm' ? CONFIRM_ARMED : CONFIRM)}>
				{busy === 'confirm' ? spinner : <Check className="size-4" strokeWidth={2.6} aria-hidden />}
				{armed === 'confirm' ? (fa ? 'بله، واریز رسیده' : 'Yes, it arrived') : review ? (fa ? 'واریز رسیده' : 'It arrived') : (fa ? 'تأیید دستی' : 'Confirm')}
			</button>
			<button type="button" disabled={busy !== null} onClick={() => run(stop)} className={cn(BASE, stopArmed ? STOP_ARMED : STOP)}>
				{busy === stop ? spinner : <X className="size-4" strokeWidth={2.6} aria-hidden />}
				{stopArmed ? (review ? (fa ? 'بله، رد شود' : 'Yes, reject') : (fa ? 'بله، لغو شود' : 'Yes, withdraw')) : review ? (fa ? 'نیامده، رد' : 'Reject') : (fa ? 'لغو' : 'Withdraw')}
			</button>
			{failed}
		</div>
	)
}
