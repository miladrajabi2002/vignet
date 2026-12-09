'use client'

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { Check } from '@/components/ui/icons'
import { BankCardFace } from '@/components/payments/bank-card'
import { groupDigits } from '@/lib/payments/card/amount'
import { formatPan } from '@/lib/payments/card/bins'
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

/** The owner's own words for each state (the panel's conversation), same colours as the customer's. */
const OWNER_LABEL: Record<CardPayStatus, { fa: string; en: string }> = {
	PENDING: { fa: 'منتظر واریز مشتری', en: 'Waiting for the customer' },
	CLAIMED: { fa: 'منتظر تأیید شما', en: 'Waiting for you' },
	PAID: { fa: 'پرداخت تأیید شد', en: 'Payment confirmed' },
	EXPIRED: { fa: 'مهلت پرداخت تمام شد', en: 'The time to pay ran out' },
	FAILED: { fa: 'رد شد؛ واریزی پیدا نشد', en: 'Rejected; no transfer found' },
	CANCELLED: { fa: 'درخواست پرداخت لغو شد', en: 'Payment request withdrawn' },
}
/** A claim waits on the owner: the panel's calm amber («منتظر تأیید شما»), not the customer's red. */
const OWNER_TONE: Partial<Record<CardPayStatus, string>> = {
	CLAIMED: 'bg-[var(--am-bg,#fff7ed)] text-[var(--am-t1,#9a3412)]',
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
 */
export function useCardPayStatus(
	authority: string,
	initial: CardPayStatus,
	{ live = true, onChange, watch }: { live?: boolean; onChange?: (status: CardPayStatus, paidAt: string | null) => void; watch?: (status: CardPayStatus) => boolean } = {},
) {
	const [status, setStatus] = useState<CardPayStatus>(initial)
	const [paidAt, setPaidAt] = useState<string | null>(null)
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
					const data = (await response.json()) as { status?: CardPayStatus; paidAt?: string | null }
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

	return { status, paidAt, apply }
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
	owner = false,
	status: controlled,
	actions,
	paidNote,
	detail,
}: {
	card: CardPay
	/** The chat's colours; the card itself stays neutral since «پرداخت کردم» is an outline button. */
	accent?: string
	onAccent?: string
	live?: boolean
	/** False in the owner's dashboard: only the customer says «پرداخت کردم». */
	canClaim?: boolean
	/** What the copy button gives: rials by default, since most bank apps take the amount in rials. */
	unit?: 'toman' | 'rial'
	onStatus?: (status: CardPayStatus) => void
	/**
	 * The owner's view in the panel: no rows to copy (they do not transfer),
	 * the amount in rials and `detail` under it, the states in their own
	 * words, `actions` under the state and `paidNote` (how it was confirmed)
	 * in the paid panel.
	 */
	owner?: boolean
	/** The state from outside (the owner's live payment); the card then does not ask by itself. */
	status?: CardPayStatus
	actions?: (status: CardPayStatus) => ReactNode
	paidNote?: string
	/** Owner: one line under the amount («مشتری ۰۱:۳۹ گفت واریز کرده؛ پیامک بانک نرسیده.»). */
	detail?: string
}) {
	const fa = card.lang !== 'en'
	const own = useCardPayStatus(card.authority, card.status, { live: live && !controlled, onChange: (next) => onStatus?.(next) })
	const status = controlled ?? own.status
	const apply = own.apply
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

	const open = OPEN.includes(status)
	const label = (value: CardPayStatus) => (owner ? (fa ? OWNER_LABEL[value].fa : OWNER_LABEL[value].en) : cardPayStatusLabel(value, card.lang))
	const stateText = status === 'PENDING' && left > 0
		? `${label('PENDING')} · ${fa ? `${left.toLocaleString('fa-IR')} دقیقه مهلت` : `${left} min left`}`
		: label(status)
	const tone = (owner && OWNER_TONE[status]) || TONE[status]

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
					{card.needsDetails && canClaim && !owner ? (
						<p className="mt-1 text-[13px] leading-6 text-emerald-900/80">{fa ? 'حالا نام، شماره و آدرس ارسال رو همین‌جا بفرستید.' : 'Now send your name, phone and shipping address right here.'}</p>
					) : null}
					{owner && paidNote ? <p className="text-[12px] text-emerald-900/70">{paidNote}</p> : null}
				</div>
			) : (
				<BankCardFace bankKey={card.bankKey} pan={card.pan} holder={card.holder} lang={card.lang} muted={!open} />
			)}
			{open && owner ? (
				// The owner does not transfer: no rows to copy, only the exact amount to look
				// for in the bank app (in rials, as the bank SMS shows it) and where it stands.
				<div className="grid gap-1 px-1">
					<p className="text-[13px] text-zinc-500">
						<b className="text-[22px] font-extrabold tabular-nums text-zinc-900">{(card.amount * 10).toLocaleString(fa ? 'fa-IR' : 'en-US')}</b>{' '}
						{fa ? 'ریال' : 'Rial'}
					</p>
					{detail ? <p className="text-[13px] leading-6 text-zinc-500">{detail}</p> : null}
				</div>
			) : open && (
				<>
					<CopyRow label={fa ? 'شماره کارت' : 'Card number'} shown={formatPan(card.pan)} value={card.pan} fa={fa} />
					{unit === 'rial' ? (
						<>
							<CopyRow label={fa ? 'مبلغ دقیق (ریال)' : 'Exact amount (Rial)'} shown={groupDigits(card.amount * 10)} value={String(card.amount * 10)} fa={fa} />
							{/* Rials only: a second figure in tomans next to it gets typed into the bank app by mistake. */}
							<p className="text-[12px] leading-6 text-zinc-500">
								{fa ? 'همین عدد را به ریال، بدون رُند کردن واریز کنید.' : 'Transfer exactly this many rials, not rounded.'}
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
			{status !== 'PAID' ? <div role="status" aria-live="polite" className={`flex items-center justify-center gap-2 rounded-2xl px-3 py-2.5 text-center text-[13px] font-medium ${tone}`}>{status === 'PENDING' || (owner && status === 'CLAIMED') ? <PendingPulse /> : null}{stateText}</div> : <span role="status" aria-live="polite" className="sr-only">{stateText}</span>}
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
					// A real button (an outline, quieter than the copy rows' content): easy to hit on a phone.
					className="flex min-h-[44px] items-center justify-center rounded-2xl border border-zinc-300 bg-white px-3 text-[13px] font-bold text-zinc-800 transition-colors hover:border-zinc-400 hover:bg-zinc-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-60"
				>
					{claiming ? (fa ? 'در حال ارسال…' : 'Sending…') : (fa ? 'واریز کردم ولی تأیید نشد' : 'I paid, but it is not confirmed')}
				</button>
			)}
			{actions ? actions(status) : null}
		</div>
	)
}
