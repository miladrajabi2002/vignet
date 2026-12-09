'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useLocale } from 'next-intl'
import { Ban, Check, CreditCard, RotateCcw } from '@/components/ui/icons'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { cn } from '@/lib/utils'

/**
 * Card-to-card for the customer behind a payment, as a switch: on, the agent
 * sends them the card; off, it offers the other ways to pay. `row` is the
 * detail sheet's full row with its explanation; `inline` sits beside other
 * buttons.
 */
export function CustomerCardPaySwitch({ paymentId, blocked, variant = 'row' }: { paymentId: string; blocked: boolean; variant?: 'row' | 'inline' }) {
	const fa = useLocale() !== 'en'
	const router = useRouter()
	const [allowed, setAllowed] = useState(!blocked)
	const [busy, setBusy] = useState(false)
	const [error, setError] = useState(false)
	// Another payment of the same customer may have flipped it.
	useEffect(() => { setAllowed(!blocked) }, [blocked])

	async function change(next: boolean) {
		setAllowed(next)
		setBusy(true)
		setError(false)
		try {
			const response = await fetch(`/api/payments/${paymentId}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: next ? 'unblock' : 'block' }) })
			if (!response.ok) throw new Error('failed')
			router.refresh()
		} catch {
			setAllowed(!next)
			setError(true)
		} finally {
			setBusy(false)
		}
	}

	const title = fa ? 'کارت‌به‌کارت برای این مشتری' : 'Card-to-card for this customer'
	const state = allowed
		? (fa ? 'ایجنت برایش کارت و مبلغ را می‌فرستد.' : 'The agent sends them the card and the amount.')
		: (fa ? 'بسته است؛ ایجنت کارت نمی‌فرستد و راه‌های دیگر پرداخت را پیشنهاد می‌کند.' : 'Off: the agent sends no card and offers the other ways to pay.')
	const failed = error ? <span role="alert" className="block text-[12px] text-red-600">{fa ? 'ذخیره نشد؛ دوباره تلاش کنید.' : 'Not saved; try again.'}</span> : null

	if (variant === 'inline') {
		return (
			<span className="inline-flex items-center gap-2.5 text-[13px] text-[var(--text-secondary)]" title={state}>
				<Switch checked={allowed} onChange={change} pending={busy} disabled={busy} aria-label={title} />
				<span>{allowed ? (fa ? 'کارت‌به‌کارت این مشتری باز است' : 'Card-to-card on for this customer') : (fa ? 'کارت‌به‌کارت این مشتری بسته است' : 'Card-to-card off for this customer')}{failed}</span>
			</span>
		)
	}
	return (
		<div className={cn('flex items-center gap-3 rounded-2xl border p-3 transition-colors', allowed ? 'border-[var(--border-default)]' : 'border-amber-200 bg-amber-50/70')}>
			<span className={cn('grid size-9 shrink-0 place-items-center rounded-xl', allowed ? 'bg-[var(--bg-muted)] text-[var(--text-primary)]' : 'bg-amber-100 text-amber-800')}>
				{allowed ? <CreditCard className="size-4" aria-hidden /> : <Ban className="size-4" aria-hidden />}
			</span>
			<span className="min-w-0 flex-1">
				<b className="block text-[13px] text-[var(--text-primary)]">{title}</b>
				<span className="block text-[12px] leading-5 text-[var(--text-muted)]">{state}</span>
				{failed}
			</span>
			<Switch checked={allowed} onChange={change} pending={busy} disabled={busy} aria-label={title} />
		</div>
	)
}

/**
 * A paid order the owner delivered (sent the goods, started the service).
 * Marking it takes the «خرید موفق» flag off the conversation; «لغو رسیدگی»
 * puts it back in «منتظر رسیدگی».
 */
export function PaymentHandledButton({ paymentId, handled, size = 'sm', className }: { paymentId: string; handled: boolean; size?: 'sm' | 'md'; className?: string }) {
	const fa = useLocale() !== 'en'
	const router = useRouter()
	const [busy, setBusy] = useState(false)
	const [error, setError] = useState<string | null>(null)

	async function toggle() {
		setBusy(true)
		setError(null)
		try {
			const response = await fetch(`/api/payments/${paymentId}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: handled ? 'unhandled' : 'handled' }) })
			if (!response.ok) throw new Error('failed')
			router.refresh()
		} catch {
			setError(fa ? 'انجام نشد؛ دوباره تلاش کنید.' : 'That did not work; try again.')
		} finally {
			setBusy(false)
		}
	}

	return (
		<span className={cn('inline-grid gap-1', className)}>
			{handled ? (
				<Button size={size} variant="outline" loading={busy} onClick={toggle} title={fa ? 'برگرداندن به «منتظر رسیدگی»' : 'Back to «to handle»'} className="bg-white">
					{busy ? null : <RotateCcw className="size-4" aria-hidden />}
					{fa ? 'لغو رسیدگی' : 'Not handled yet'}
				</Button>
			) : (
				<Button size={size} variant="primary" loading={busy} onClick={toggle}>
					{busy ? null : <Check className="size-4" strokeWidth={2.6} aria-hidden />}
					{fa ? 'رسیدگی شد' : 'Mark handled'}
				</Button>
			)}
			{error ? <span role="alert" className="text-xs text-red-600">{error}</span> : null}
		</span>
	)
}
