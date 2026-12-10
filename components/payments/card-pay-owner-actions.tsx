'use client'

import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useLocale } from 'next-intl'
import { animate, motion, useMotionValue, useReducedMotion, useTransform } from 'framer-motion'
import { Check, ChevronLeft, ChevronRight, Loader2, X } from '@/components/ui/icons'
import { EASE } from '@/lib/motion'
import { cn } from '@/lib/utils'
import type { CardPayStatus } from '@/lib/payments/card/pay-card'

type CardPayAction = 'confirm' | 'reject' | 'cancel'
const AFTER: Record<CardPayAction, CardPayStatus> = { confirm: 'PAID', reject: 'FAILED', cancel: 'CANCELLED' }

const BASE =
	'spatial-press inline-flex min-h-11 items-center justify-center gap-1.5 rounded-2xl border px-3 text-[13px] font-bold ' +
	'transition-[background-color,border-color,color] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] disabled:opacity-60'
const STOP = 'border-red-200 bg-red-50 text-red-700 hover:border-red-300 hover:bg-red-100'
const STOP_ARMED = 'border-red-600 bg-red-600 text-white'

/**
 * The owner's decisions under the payment card in a conversation (owner's
 * call, 2026-12-10: the bank card as before, with «تأیید دستی» and «لغو»).
 * Open: confirm by hand, or withdraw it (a claimed one: «واریز رسیده» or
 * «نیامده، رد»). Closed but not paid: the money may still have arrived, so
 * it can be confirmed late.
 *
 * Confirming is a slide (owner's pick W4, the same day): the knob has to be
 * dragged across, so it is never pressed by accident. Let go early and it
 * slides back. Tapping the knob (or Enter/Space on it) keeps the old two-step:
 * the first arms it for four seconds, the second sends. Withdrawing and
 * rejecting stay two taps. Either way PAID shows only after the server says so.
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
		return send(action)
	}

	/** Sends a decision; true only when the server recorded it. */
	async function send(action: CardPayAction): Promise<boolean> {
		setArmed(null)
		setBusy(action)
		setError(null)
		try {
			const response = await fetch(`/api/payments/${authority}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action }) })
			if (response.ok) { onStatus(AFTER[action]); return true }
			if (response.status === 409) {
				// Already decided elsewhere (the bank SMS, another tab): show where it stands.
				const now = (await fetch(`/api/pay/status/${authority}`, { cache: 'no-store' }).then((r) => r.json()).catch(() => null)) as { status?: CardPayStatus } | null
				if (now?.status) onStatus(now.status)
				return false
			}
			throw new Error('failed')
		} catch {
			setError(fa ? 'انجام نشد؛ دوباره تلاش کنید.' : 'That did not work; try again.')
			return false
		} finally {
			setBusy(null)
		}
	}

	const slide = (label: string) => (
		<SlideToConfirm
			label={label}
			armedLabel={fa ? 'دوباره بزنید تا تأیید شود' : 'Tap again to confirm'}
			knobLabel={fa ? `${label}؛ برای تأیید بکشید یا دو بار بزنید` : `${label}; slide, or tap twice, to confirm`}
			armed={armed === 'confirm'}
			busy={busy === 'confirm'}
			disabled={busy !== null}
			onTap={() => run('confirm')}
			onSlid={() => send('confirm')}
		/>
	)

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
				{slide(fa ? 'بکشید: واریز رسیده، تأیید شود' : 'Slide: it arrived, confirm')}
				{failed}
			</div>
		)
	}
	const stopArmed = armed === stop
	return (
		<div className="grid gap-2">
			{slide(review ? (fa ? 'بکشید: واریز رسیده' : 'Slide: it arrived') : (fa ? 'بکشید تا تأیید شود' : 'Slide to confirm'))}
			<button type="button" disabled={busy !== null} onClick={() => run(stop)} className={cn(BASE, stopArmed ? STOP_ARMED : STOP)}>
				{busy === stop ? spinner : <X className="size-4" strokeWidth={2.6} aria-hidden />}
				{stopArmed ? (review ? (fa ? 'بله، رد شود' : 'Yes, reject') : (fa ? 'بله، لغو شود' : 'Yes, withdraw')) : review ? (fa ? 'نیامده، رد' : 'Reject') : (fa ? 'لغو' : 'Withdraw')}
			</button>
			{failed}
		</div>
	)
}

/**
 * The confirm track: a knob at the start that is dragged to the far end. The
 * green fill follows the knob (a transform, not a width); past 90% it sends,
 * otherwise it slides back on the arriving curve. A failed send slides back
 * too. A tap without a drag goes to `onTap` (the arm-then-send path).
 */
function SlideToConfirm({ label, armedLabel, knobLabel, armed, busy, disabled, onTap, onSlid }: {
	label: string
	armedLabel: string
	knobLabel: string
	armed: boolean
	busy: boolean
	disabled: boolean
	onTap: () => void
	onSlid: () => Promise<boolean>
}) {
	const reduce = useReducedMotion()
	const trackRef = useRef<HTMLDivElement>(null)
	const knobRef = useRef<HTMLButtonElement>(null)
	const dragged = useRef(false)
	// Travel in px and which way is forward (-1 in RTL: the knob starts on the right).
	const [travel, setTravel] = useState(0)
	const [sign, setSign] = useState<1 | -1>(-1)
	const x = useMotionValue(0)
	const progress = useTransform(x, (value) => (travel > 0 ? Math.min(1, Math.max(0, (value * sign) / travel)) : 0))
	const fill = useTransform(progress, (value) => {
		const track = trackRef.current?.clientWidth ?? 0
		const knob = knobRef.current?.offsetWidth ?? 0
		return track > 0 ? Math.min(1, (value * travel + knob + 8) / track) : 0
	})
	const labelOpacity = useTransform(progress, [0, 0.6], [1, 0])

	useLayoutEffect(() => {
		const track = trackRef.current
		const knob = knobRef.current
		if (!track || !knob) return
		const measure = () => {
			setSign(getComputedStyle(track).direction === 'rtl' ? -1 : 1)
			setTravel(Math.max(0, track.clientWidth - knob.offsetWidth - 8))
		}
		measure()
		const observer = new ResizeObserver(measure)
		observer.observe(track)
		return () => observer.disconnect()
	}, [])

	const settle = (to: number) => animate(x, to, reduce ? { duration: 0 } : { duration: 0.28, ease: EASE.enter })

	const onDragEnd = async () => {
		// The click that may follow this pointer-up belongs to the drag, not a tap.
		window.requestAnimationFrame(() => { dragged.current = false })
		if (disabled) return
		// Distance only: a quick flick that stops short is not a confirmation.
		if (progress.get() < 0.9) {
			settle(0)
			return
		}
		settle(travel * sign)
		const done = await onSlid()
		if (!done) settle(0)
	}

	const Arrow = sign === -1 ? ChevronLeft : ChevronRight
	return (
		<div ref={trackRef} className="relative h-12 overflow-hidden rounded-2xl border border-emerald-200 bg-emerald-50 touch-pan-y">
			<motion.div aria-hidden className="absolute inset-0 origin-right bg-emerald-600 ltr:origin-left" style={{ scaleX: fill }} />
			<motion.span
				aria-hidden
				className={cn('pointer-events-none absolute inset-0 flex items-center justify-center px-14 text-[13px] font-bold', armed ? 'text-emerald-900' : 'text-emerald-800')}
				style={{ opacity: labelOpacity }}
			>
				{armed ? armedLabel : label}
			</motion.span>
			<motion.button
				ref={knobRef}
				type="button"
				aria-label={armed ? armedLabel : knobLabel}
				disabled={disabled}
				drag={disabled ? false : 'x'}
				dragConstraints={sign === -1 ? { left: -travel, right: 0 } : { left: 0, right: travel }}
				dragElastic={0.04}
				dragMomentum={false}
				onDragStart={() => { dragged.current = true }}
				onDragEnd={onDragEnd}
				onClick={() => {
					if (!dragged.current) onTap()
				}}
				style={{ x }}
				className={cn(
					'absolute start-1 top-1 grid size-10 cursor-grab touch-none place-items-center rounded-xl bg-emerald-600 text-white shadow-[var(--elev-1)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] active:cursor-grabbing disabled:opacity-60',
					armed && 'ring-2 ring-emerald-300',
				)}
			>
				{busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : armed ? <Check className="size-4" strokeWidth={2.6} aria-hidden /> : <Arrow className="size-5" strokeWidth={2.4} aria-hidden />}
			</motion.button>
		</div>
	)
}
