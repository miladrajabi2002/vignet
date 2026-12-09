'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { Check } from '@/components/ui/icons'
import { BankCardFace, BankMark } from '@/components/payments/bank-card'
import { groupDigits } from '@/lib/payments/card/amount'
import { formatPan } from '@/lib/payments/card/bins'
import { cardWasReplaced } from '@/lib/payments/card/owner-payment'
import { cardPayStatusLabel, minutesLeft, type CardPayStatus, type CardPayView as CardPay } from '@/lib/payments/card/pay-card'
import { PAY_TTL_MINUTES } from '@/lib/payments/card/settings'

const OPEN: CardPayStatus[] = ['PENDING', 'CLAIMED']

const TONE: Record<CardPayStatus, string> = {
	PENDING: 'bg-amber-50 text-amber-800',
	CLAIMED: 'bg-red-50 text-red-700',
	PAID: 'bg-emerald-50 text-emerald-700',
	EXPIRED: 'bg-zinc-100 text-zinc-600',
	FAILED: 'bg-red-50 text-red-700',
	CANCELLED: 'bg-zinc-100 text-zinc-600',
}

export async function copyText(text: string): Promise<boolean> {
	try {
		await navigator.clipboard.writeText(text)
		return true
	} catch {
		try {
			const area = document.createElement('textarea')
			area.value = text
			area.style.cssText = 'position:fixed;opacity:0;top:0'
			document.body.appendChild(area)
			area.select()
			const ok = document.execCommand('copy')
			area.remove()
			return ok
		} catch {
			return false
		}
	}
}

function CopyRow({ label, shown, value, fa }: { label: string; shown: string; value: string; fa: boolean }) {
	const [done, setDone] = useState(false)
	return (
		<div className="flex items-center justify-between gap-2 rounded-2xl border border-[var(--border-default,#e5e7eb)] bg-zinc-50 py-2 pe-2 ps-3">
			<span className="min-w-0">
				<span className="block text-[12px] leading-5 text-zinc-500">{label}</span>
				<span dir="ltr" className="block truncate font-mono text-[15px] font-semibold tabular-nums text-zinc-900">{shown}</span>
			</span>
			<button
				type="button"
				onClick={async () => {
					if (await copyText(value)) {
						setDone(true)
						window.setTimeout(() => setDone(false), 1500)
					}
				}}
				className={`min-h-[36px] shrink-0 rounded-xl border px-3 text-[13px] font-medium transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 ${done ? 'border-transparent bg-emerald-50 text-emerald-700' : 'border-[var(--border-default,#e5e7eb)] bg-white text-zinc-700 hover:bg-zinc-100'}`}
			>
				{done ? (fa ? 'کپی شد' : 'Copied') : (fa ? 'کپی' : 'Copy')}
			</button>
		</div>
	)
}

/**
 * The live state of a payment: asks the server every few seconds while it is
 * open (slower when the tab is hidden) and stops once it is final. `watch`
 * can keep it asking past that (an expired payment whose amount is still held).
 * With `shown` (the amount and deadline this card carries) it also tells when
 * the payment moved on without it: a short deposit reopens the same payment
 * for the rest under a new amount, sent as a newer card. Then it stops asking.
 */
export function useCardPayStatus(
	authority: string,
	initial: CardPayStatus,
	{ live = true, onChange, watch, shown }: { live?: boolean; onChange?: (status: CardPayStatus, paidAt: string | null) => void; watch?: (status: CardPayStatus) => boolean; shown?: { amount: number; expiresAt: string } } = {},
) {
	const [status, setStatus] = useState<CardPayStatus>(initial)
	const [paidAt, setPaidAt] = useState<string | null>(null)
	const [replaced, setReplaced] = useState(false)
	const card = useRef(shown)
	card.current = shown
	// Bumped when a closed payment opens again (a late «پرداخت کردم»), so it is watched again.
	const [round, setRound] = useState(0)
	const current = useRef(initial)
	const notify = useRef(onChange)
	notify.current = onChange
	const keepWatching = useRef(watch)
	keepWatching.current = watch

	const apply = useCallback((next: CardPayStatus, paid: string | null = null) => {
		if (paid) setPaidAt(paid)
		const previous = current.current
		if (previous === next) return
		current.current = next
		setStatus(next)
		notify.current?.(next, paid)
		if (!OPEN.includes(previous) && OPEN.includes(next)) setRound((count) => count + 1)
	}, [])

	useEffect(() => {
		if (!live) return
		let stopped = false
		let timer: number | undefined
		const tick = async () => {
			try {
				const response = await fetch(`/api/pay/status/${authority}`, { cache: 'no-store' })
				if (response.ok) {
					const data = (await response.json()) as { status?: CardPayStatus; paidAt?: string | null; amount?: number; expiresAt?: string }
					if (!stopped && card.current && cardWasReplaced(card.current, { payAmount: data.amount, expiresAt: data.expiresAt })) {
						setReplaced(true)
						return
					}
					if (!stopped && data.status) {
						apply(data.status, data.paidAt ?? null)
						if (!OPEN.includes(data.status) && !keepWatching.current?.(data.status)) return
					}
				}
			} catch { /* offline: try again on the next tick */ }
			if (!stopped) timer = window.setTimeout(tick, document.hidden ? 15_000 : 5_000)
		}
		void tick()
		return () => {
			stopped = true
			if (timer) window.clearTimeout(timer)
		}
	}, [live, authority, apply, round])

	return { status, paidAt, apply, replaced }
}

/** A dot that keeps pulsing while a payment waits for its transfer. */
export function PendingPulse({ className }: { className?: string }) {
	return (
		<span aria-hidden className={`relative inline-flex size-2 shrink-0 ${className ?? ''}`}>
			<span className="ui-live-ring" />
			<span className="relative inline-flex size-2 rounded-full bg-current" />
		</span>
	)
}

/** When «پرداخت کردم» may show: three minutes after the card was sent (its deadline minus the fixed twenty). */
const CLAIM_AFTER_MS = 3 * 60_000
function claimTime(expiresAt: string): number | null {
	const end = Date.parse(expiresAt)
	return Number.isFinite(end) ? end - PAY_TTL_MINUTES * 60_000 + CLAIM_AFTER_MS : null
}

/**
 * The payment card in a conversation: the business's bank card, the exact
 * amount, two copy buttons and the live state. With `live` it asks the server
 * for the state every few seconds while the payment is open, so the card
 * turns green by itself when the bank's SMS arrives.
 */
export function CardPayCardView({
	card,
	live = true,
	canClaim = true,
	unit = 'rial',
	onStatus,
}: {
	card: CardPay
	/** The chat's colours; the card itself stays neutral since «پرداخت کردم» became a quiet link. */
	accent?: string
	onAccent?: string
	live?: boolean
	/** False in the owner's dashboard: only the customer says «پرداخت کردم». */
	canClaim?: boolean
	/** What the copy button gives: rials by default, since most bank apps take the amount in rials. */
	unit?: 'toman' | 'rial'
	onStatus?: (status: CardPayStatus) => void
}) {
	const fa = card.lang !== 'en'
	const { status, apply, replaced } = useCardPayStatus(card.authority, card.status, { live, onChange: (next) => onStatus?.(next), shown: card })
	const [left, setLeft] = useState(() => minutesLeft(card.expiresAt))
	const [claiming, setClaiming] = useState(false)
	const claimAt = claimTime(card.expiresAt)
	const [claimShown, setClaimShown] = useState(false)

	useEffect(() => {
		if (status !== 'PENDING') return
		const timer = window.setInterval(() => setLeft(minutesLeft(card.expiresAt)), 20_000)
		return () => window.clearInterval(timer)
	}, [status, card.expiresAt])

	// «پرداخت کردم» waits three minutes after the card was sent, as on the
	// payment page: most transfers are matched by the bank SMS before that.
	useEffect(() => {
		if (!canClaim || !card.claim || status !== 'PENDING' || claimAt == null) return
		const wait = claimAt - Date.now()
		if (wait <= 0) { setClaimShown(true); return }
		const timer = window.setTimeout(() => setClaimShown(true), wait)
		return () => window.clearTimeout(timer)
	}, [canClaim, card.claim, status, claimAt])

	if (replaced) {
		return (
			<div dir={fa ? 'rtl' : 'ltr'} role="status" className="flex w-full max-w-[340px] items-center gap-2 rounded-2xl border border-dashed border-zinc-300 bg-zinc-50 px-3 py-2 text-[12px] leading-5 text-zinc-500">
				<BankMark bankKey={card.bankKey} size={16} className="opacity-60 grayscale" />
				<span>{fa ? <>این کارت <b className="font-semibold text-zinc-700">جایگزین شد</b>؛ کارت تازه پایین‌تر است ↓</> : <>This card was <b className="font-semibold text-zinc-700">replaced</b>; the new one is further down ↓</>}</span>
			</div>
		)
	}

	const open = OPEN.includes(status)
	const stateText = status === 'PENDING' && left > 0
		? `${cardPayStatusLabel('PENDING', card.lang)} · ${fa ? `${left.toLocaleString('fa-IR')} دقیقه مهلت` : `${left} min left`}`
		: cardPayStatusLabel(status, card.lang)

	return (
		<div
			dir={fa ? 'rtl' : 'ltr'}
			className="flex w-full max-w-[340px] flex-col gap-2.5 rounded-3xl border border-[var(--border-default,#e5e7eb)] bg-white p-3.5 shadow-[0_12px_32px_-20px_rgba(0,0,0,.35)]"
		>
			<div className="flex items-center justify-between gap-2">
				<span className="text-[15px] font-extrabold text-zinc-900">{card.title ? card.title : <>{fa ? 'سفارش' : 'Order'} <span dir="ltr" className="font-mono">{card.code}</span></>}</span>
				<span className="rounded-full bg-zinc-100 px-2.5 py-0.5 text-[12px] text-zinc-600">{fa ? 'کارت‌به‌کارت' : 'Card transfer'}</span>
			</div>
			{status === 'PAID' ? (
				<div className="grid justify-items-center gap-1.5 rounded-2xl bg-emerald-50 px-3 py-5 text-center">
					<span className="grid size-12 place-items-center rounded-full bg-emerald-600 text-white shadow-[0_0_0_6px_rgba(16,185,129,.15)]"><Check className="size-6" strokeWidth={3} aria-hidden /></span>
					<p className="mt-1 text-[15px] font-extrabold text-emerald-800">{fa ? 'پرداخت تأیید شد' : 'Payment confirmed'}</p>
					<p className="text-[13px] text-emerald-900/80"><span dir="ltr" className="font-mono font-bold tabular-nums">{groupDigits(card.amount)}</span> {fa ? 'تومان' : 'Toman'}</p>
					{card.needsDetails && canClaim ? (
						<p className="mt-1 text-[13px] leading-6 text-emerald-900/80">{fa ? 'حالا نام، شماره و آدرس ارسال رو همین‌جا بفرستید.' : 'Now send your name, phone and shipping address right here.'}</p>
					) : null}
				</div>
			) : (
				<BankCardFace bankKey={card.bankKey} pan={card.pan} holder={card.holder} lang={card.lang} muted={!open} />
			)}
			{open && (
				<>
					<CopyRow label={fa ? 'شماره کارت' : 'Card number'} shown={formatPan(card.pan)} value={card.pan} fa={fa} />
					{unit === 'rial' ? (
						<>
							<CopyRow label={fa ? 'مبلغ دقیق (ریال)' : 'Exact amount (Rial)'} shown={groupDigits(card.amount * 10)} value={String(card.amount * 10)} fa={fa} />
							<p className="text-[12px] leading-6 text-zinc-500">
								{fa ? 'همین عدد را به ریال، بدون رُند کردن واریز کنید. به تومان: ' : 'Transfer exactly this many rials, not rounded. In tomans: '}
								<span dir="ltr" className="font-mono tabular-nums">{groupDigits(card.amount)}</span>
							</p>
						</>
					) : (
						<>
							<CopyRow label={fa ? 'مبلغ دقیق (تومان)' : 'Exact amount (Toman)'} shown={groupDigits(card.amount)} value={String(card.amount)} fa={fa} />
							<p className="text-[12px] leading-6 text-zinc-500">
								{fa ? 'همین مبلغ را بدون رُند کردن واریز کنید؛ پرداخت از روی همین عدد شناخته می‌شود. به ریال: ' : 'Transfer exactly this amount; the payment is recognised by it. In rials: '}
								<span dir="ltr" className="font-mono tabular-nums">{groupDigits(card.amount * 10)}</span>
							</p>
						</>
					)}
				</>
			)}
			{status !== 'PAID' ? <div role="status" aria-live="polite" className={`flex items-center justify-center gap-2 rounded-2xl px-3 py-2.5 text-center text-[13px] font-medium ${TONE[status]}`}>{status === 'PENDING' ? <PendingPulse /> : null}{stateText}</div> : <span role="status" aria-live="polite" className="sr-only">{stateText}</span>}
			{canClaim && card.claim && status === 'PENDING' && claimShown && (
				<button
					type="button"
					disabled={claiming}
					onClick={async () => {
						setClaiming(true)
						try {
							const response = await fetch(`/api/pay/status/${card.authority}`, { method: 'POST' })
							const data = (await response.json().catch(() => null)) as { status?: CardPayStatus } | null
							if (data?.status) apply(data.status)
						} finally {
							setClaiming(false)
						}
					}}
					className="mx-auto min-h-[36px] rounded-xl px-2 text-[12px] text-zinc-500 underline decoration-zinc-300 underline-offset-[3px] transition-colors hover:text-zinc-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-60"
				>
					{claiming ? (fa ? 'در حال ارسال…' : 'Sending…') : (fa ? 'واریز کردید و تأیید نشد؟ خبر بدهید' : 'Paid and not confirmed? Let us know')}
				</button>
			)}
		</div>
	)
}
