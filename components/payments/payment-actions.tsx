'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useLocale } from 'next-intl'
import { Ban, Check, CreditCard, RotateCcw, X } from '@/components/ui/icons'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { cn } from '@/lib/utils'
import type { CardPayStatus } from '@/lib/payments/card/pay-card'

/** The owner's decision on one payment. `review` shows confirm + reject; `pending` shows confirm by hand + withdraw. */
export function PaymentActions({ paymentId, mode, compact = false }: { paymentId: string; mode: 'review' | 'pending'; compact?: boolean }) {
	const fa = useLocale() !== 'en'
	const router = useRouter()
	const [busy, setBusy] = useState<string | null>(null)
	const [error, setError] = useState<string | null>(null)

	const root = useRef<HTMLDivElement>(null)

	async function act(action: 'confirm' | 'reject' | 'cancel') {
		setBusy(action)
		setError(null)
		// PY-x3: a decided review row folds away at once (200ms) and the list
		// under it rises; if the decision is not saved, it opens back up.
		const row = mode === 'review' ? root.current?.closest('li') ?? null : null
		const fold = row ? foldRow(row) : null
		try {
			const response = await fetch(`/api/payments/${paymentId}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action }) })
			if (!response.ok && response.status !== 409) throw new Error('failed')
			router.refresh()
		} catch {
			fold?.restore()
			setError(fa ? 'انجام نشد؛ دوباره تلاش کنید.' : 'That did not work; try again.')
		} finally {
			setBusy(null)
		}
	}

	if (mode === 'review') {
		// Two equal buttons side by side, wide enough to hit on a phone.
		return (
			<div ref={root} className="grid gap-2">
				<div className="grid grid-cols-2 gap-2 sm:flex sm:justify-start">
					<Button size="md" variant="primary" loading={busy === 'confirm'} disabled={busy !== null} onClick={() => act('confirm')} className="text-[14px] sm:min-w-44">
						{busy === 'confirm' ? null : <Check className="size-4" strokeWidth={2.6} aria-hidden />}
						{fa ? 'واریز رسیده، تأیید' : 'It arrived, confirm'}
					</Button>
					<Button size="md" variant="outline" loading={busy === 'reject'} disabled={busy !== null} onClick={() => act('reject')} className="border-red-200 text-[14px] text-red-700 hover:border-red-300 hover:bg-red-50 hover:text-red-800 sm:min-w-36">
						{busy === 'reject' ? null : <X className="size-4" strokeWidth={2.6} aria-hidden />}
						{fa ? 'نیامده، رد' : 'Not there, reject'}
					</Button>
				</div>
				{error ? <span role="alert" className="text-xs text-red-600">{error}</span> : null}
			</div>
		)
	}
	return (
		<div className="flex flex-wrap items-center gap-2">
			<Button size="sm" variant="outline" loading={busy === 'confirm'} disabled={busy !== null} onClick={() => act('confirm')}>
				{fa ? 'تأیید دستی' : 'Confirm by hand'}
			</Button>
			{!compact ? (
				<Button size="sm" variant="ghost" loading={busy === 'cancel'} disabled={busy !== null} onClick={() => act('cancel')}>
					{fa ? 'لغو' : 'Withdraw'}
				</Button>
			) : null}
			{error ? <span role="alert" className="text-xs text-red-600">{error}</span> : null}
		</div>
	)
}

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
			<span className="inline-flex items-center gap-2.5 text-[12.5px] text-[var(--text-secondary)]" title={state}>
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

type CardPayAction = 'confirm' | 'reject' | 'cancel'
const AFTER: Record<CardPayAction, CardPayStatus> = { confirm: 'PAID', reject: 'FAILED', cancel: 'CANCELLED' }

/**
 * The payments page's decisions on the payment card in a conversation: an open
 * one is confirmed or withdrawn (a claimed one confirmed or rejected), a closed
 * one whose money did arrive is confirmed late. Each asks once more first.
 */
export function CardPayOwnerActions({ authority, status, onStatus }: { authority: string; status: CardPayStatus; onStatus: (next: CardPayStatus) => void }) {
	const fa = useLocale() !== 'en'
	const router = useRouter()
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
				// Already decided elsewhere (the SMS, another tab): show where it stands.
				const now = (await fetch(`/api/pay/status/${authority}`, { cache: 'no-store' }).then((r) => r.json()).catch(() => null)) as { status?: CardPayStatus } | null
				if (now?.status) onStatus(now.status)
			} else throw new Error('failed')
			router.refresh()
		} catch {
			setError(fa ? 'انجام نشد؛ دوباره تلاش کنید.' : 'That did not work; try again.')
		} finally {
			setBusy(null)
		}
	}

	const base = 'inline-flex min-h-10 items-center justify-center gap-1.5 rounded-2xl border px-3 text-[13px] font-bold transition-[background-color,border-color,color] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] disabled:opacity-60'
	const confirmClass = cn(base, armed === 'confirm' ? 'border-emerald-600 bg-emerald-600 text-white' : 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:border-emerald-300 hover:bg-emerald-100')
	const failed = error ? <span role="alert" className="col-span-2 text-[12px] text-red-600">{error}</span> : null

	if (!open) {
		const why = status === 'EXPIRED' ? (fa ? 'مهلتش تمام شده' : 'It expired') : status === 'FAILED' ? (fa ? 'رد شده بود' : 'It was rejected') : (fa ? 'لغو شده بود' : 'It was withdrawn')
		return (
			<div className="grid gap-2">
				<p className="text-[12px] leading-6 text-neutral-500">
					{fa ? `${why}؛ اگر پولش به حسابتان آمده، تأییدش کنید — پیام تأیید برای مشتری می‌رود.` : `${why}; if the money reached your account, confirm it — the customer is told it is confirmed.`}
				</p>
				<button type="button" disabled={busy !== null} onClick={() => run('confirm')} className={confirmClass}>
					<Check className="size-4" strokeWidth={2.6} aria-hidden />
					{busy === 'confirm' ? '…' : armed === 'confirm' ? (fa ? 'بله، واریز رسیده؛ تأیید شود' : 'Yes, it arrived; confirm') : (fa ? 'واریز رسیده، تأیید دستی' : 'It arrived, confirm by hand')}
				</button>
				{failed}
			</div>
		)
	}
	const stopArmed = armed === stop
	return (
		<div className="grid grid-cols-2 gap-2">
			<button type="button" disabled={busy !== null} onClick={() => run('confirm')} className={confirmClass}>
				<Check className="size-4" strokeWidth={2.6} aria-hidden />
				{busy === 'confirm' ? '…' : armed === 'confirm' ? (fa ? 'بله، واریز رسیده' : 'Yes, it arrived') : review ? (fa ? 'واریز رسیده' : 'It arrived') : (fa ? 'تأیید دستی' : 'Confirm')}
			</button>
			<button type="button" disabled={busy !== null} onClick={() => run(stop)} className={cn(base, stopArmed ? 'border-red-600 bg-red-600 text-white' : 'border-red-200 bg-red-50 text-red-700 hover:border-red-300 hover:bg-red-100')}>
				<X className="size-4" strokeWidth={2.6} aria-hidden />
				{busy === stop ? '…' : stopArmed ? (fa ? 'بله، لغو شود' : 'Yes, withdraw') : review ? (fa ? 'نیامده، رد' : 'Reject') : (fa ? 'لغو' : 'Withdraw')}
			</button>
			{failed}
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

/** Folds a list row to nothing (opacity, then its height) and can open it back up. */
function foldRow(row: HTMLElement) {
	if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
		row.style.display = 'none'
		return { restore: () => { row.style.display = '' } }
	}
	const height = row.offsetHeight
	row.style.overflow = 'hidden'
	const animation = row.animate(
		[
			{ height: `${height}px`, opacity: 1 },
			{ height: `${height}px`, opacity: 0, offset: 0.4 },
			{ height: '0px', opacity: 0, paddingTop: '0px', paddingBottom: '0px' },
		],
		{ duration: 200, easing: 'cubic-bezier(0.55, 0, 1, 0.45)', fill: 'forwards' },
	)
	return {
		restore: () => {
			animation.reverse()
			animation.onfinish = () => {
				animation.cancel()
				row.style.overflow = ''
			}
		},
	}
}
