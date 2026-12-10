'use client'

import { useEffect, useState } from 'react'
import { LOW_CREDIT_REPLY_THRESHOLD } from '@/lib/billing/credit-estimates'
import { cn } from '@/lib/utils'

const TICKS = 24
/** The meter is full at ten times the low-credit line; more credit stays full. */
const FULL_AT = LOW_CREDIT_REPLY_THRESHOLD * 10

/**
 * W3 (owner's pick): the AI credit as a row of ticks under the balance, read
 * in replies of the economical model. Under the low-credit line (the same 20
 * replies the low-credit alert uses) the ticks turn amber and the meter says
 * so. When the server balance has grown since this tab last showed it (a
 * top-up came back from the gateway and was recorded), the new ticks fill in
 * one after another. The query string alone never fills anything.
 */
export function CreditMeter({
	replies,
	balanceIRR,
	scope,
	locale,
}: {
	/** Whole replies the balance buys on the economical model. */
	replies: number
	balanceIRR: number
	/** Keeps one workspace's last seen balance apart from another's. */
	scope: string
	locale: 'fa' | 'en'
}) {
	const fa = locale === 'fa'
	const filled = replies <= 0 ? 0 : Math.max(1, Math.round((Math.min(replies, FULL_AT) / FULL_AT) * TICKS))
	const low = replies < LOW_CREDIT_REPLY_THRESHOLD
	const [shown, setShown] = useState(filled)
	const [from, setFrom] = useState(filled)

	useEffect(() => {
		const key = `vg-credit-seen:${scope}`
		let seen: number | null = null
		try {
			const raw = window.sessionStorage.getItem(key)
			seen = raw === null ? null : Number(raw)
			window.sessionStorage.setItem(key, String(balanceIRR))
		} catch {
			/* storage blocked: show the meter as is */
		}
		if (seen === null || !Number.isFinite(seen) || seen >= balanceIRR || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
			// Nothing to fill in: show the current count (also after a lower balance).
			setFrom(filled)
			setShown(filled)
			return
		}
		const before = Math.max(0, Math.min(filled, Math.round((filled * seen) / balanceIRR)))
		setFrom(before)
		setShown(before)
		const frame = window.requestAnimationFrame(() => window.requestAnimationFrame(() => setShown(filled)))
		return () => window.cancelAnimationFrame(frame)
	}, [balanceIRR, filled, scope])

	const nf = new Intl.NumberFormat(fa ? 'fa-IR' : 'en-US')
	// Words only when they matter: the replies per model are listed below.
	const warning = replies <= 0
		? (fa ? 'اعتبار تمام شده است.' : 'The credit has run out.')
		: low
			? (fa ? 'اعتبار رو به اتمام است.' : 'The credit is running low.')
			: null
	const label = warning ?? (fa ? `حدود ${nf.format(replies)} پاسخ` : `About ${nf.format(replies)} replies`)

	return (
		<span className="mt-2 flex flex-col gap-1.5">
			<span
				role="meter"
				aria-valuemin={0}
				aria-valuemax={FULL_AT}
				aria-valuenow={Math.min(replies, FULL_AT)}
				aria-valuetext={label}
				aria-label={fa ? 'اعتبار هوش مصنوعی' : 'AI credit'}
				className={cn('credit-ticks', low && 'credit-ticks--low')}
			>
				{Array.from({ length: TICKS }, (_, index) => (
					<span
						key={index}
						data-on={index < shown || undefined}
						style={index >= from && index < filled ? { transitionDelay: `${(index - from) * 25}ms` } : undefined}
					/>
				))}
			</span>
			{warning && (
				<span className="text-[12px] font-semibold leading-5 text-[var(--warn-ink)]" aria-hidden>
					{warning}
				</span>
			)}
		</span>
	)
}
