import type { Plan } from '@prisma/client'
import { Infinity as InfinityIcon } from 'lucide-react'
import { planUrgency, type PlanStanding } from '@/lib/billing/plan-standing'
import { cn } from '@/lib/utils'

/*
 * The plan as the shell shows it (artifact «پنل طلایی»): a ring whose arc is
 * the share of the 30-day period still left, with the days inside, beside
 * «پلن حرفه‌ای» and «۸۴۰ هزار تومان · ۱۸ روز». Used at the foot of the rail
 * and in the phone header's plan chip.
 */

export const PLAN_TITLE: Record<Plan, { fa: string; en: string }> = {
	TRIAL: { fa: 'دوره آزمایشی', en: 'Trial' },
	STARTER: { fa: 'پلن استارتر', en: 'Starter plan' },
	PRO: { fa: 'پلن حرفه‌ای', en: 'Professional plan' },
	BUSINESS: { fa: 'پلن سازمانی', en: 'Business plan' },
}

export type ShellAccount = {
	fa: boolean
	plan: Plan
	planTitle: string
	/** Days left in the period; negative once it has ended. */
	daysLeft: number | null
	active: boolean
	creditToman: number
	businessName: string
}

const RING_STROKE = { ok: 'var(--text-primary)', soon: '#d97706', critical: '#dc2626', expired: '#dc2626' } as const

export function DaysRing({ account, size = 32 }: { account: ShellAccount; size?: number }) {
	const standing: PlanStanding = { plan: account.plan, active: account.active, daysLeft: account.daysLeft }
	const urgency = planUrgency(standing)
	const days = account.daysLeft === null ? null : account.daysLeft > 3650 ? null : Math.max(0, account.daysLeft)
	const r = size / 2 - 2.5
	const c = 2 * Math.PI * r
	const share = days === null ? (account.daysLeft !== null && account.daysLeft > 3650 ? 1 : 0) : Math.min(1, days / 30)
	const nf = new Intl.NumberFormat(account.fa ? 'fa-IR' : 'en-US')
	return (
		<span className="days-ring" style={{ width: size, height: size, fontSize: size >= 32 ? 11 : 10.5 }} aria-hidden="true">
			<svg className="days-ring-track" viewBox={`0 0 ${size} ${size}`} width={size} height={size}>
				<circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--bg-muted)" strokeWidth="3" />
				{share > 0 && (
					<circle
						cx={size / 2}
						cy={size / 2}
						r={r}
						fill="none"
						stroke={RING_STROKE[urgency]}
						strokeWidth="3"
						strokeLinecap="round"
						strokeDasharray={`${(c * share).toFixed(1)} ${c.toFixed(1)}`}
					/>
				)}
			</svg>
			{days === null ? (
				// ∞ is not in IRANSans; a fallback font's glyph never sits in the middle.
				<InfinityIcon size={Math.round(size * 0.45)} strokeWidth={2.5} />
			) : (
				<span className={cn(urgency === 'soon' && 'text-amber-700', (urgency === 'critical' || urgency === 'expired') && 'text-red-700')}>
					{urgency === 'expired' ? '!' : nf.format(days)}
				</span>
			)}
		</span>
	)
}

function shortToman(value: number, fa: boolean) {
	const nf = new Intl.NumberFormat(fa ? 'fa-IR' : 'en-US', { maximumFractionDigits: 1 })
	if (value >= 1_000_000) return fa ? `${nf.format(value / 1_000_000)} میلیون تومان` : `${nf.format(value / 1_000_000)}M toman`
	if (value >= 1_000) return fa ? `${nf.format(Math.round(value / 1_000))} هزار تومان` : `${nf.format(Math.round(value / 1_000))}K toman`
	return fa ? `${nf.format(value)} تومان` : `${nf.format(value)} toman`
}

/** «۸۴۰ هزار تومان · ۱۸ روز», or how long ago the period ended. */
export function planLine(account: ShellAccount, order: 'credit-first' | 'days-first' = 'credit-first') {
	const { fa, daysLeft } = account
	const nf = new Intl.NumberFormat(fa ? 'fa-IR' : 'en-US')
	const credit = shortToman(account.creditToman, fa)
	const days = daysLeft === null
		? null
		: daysLeft > 3650
			? (fa ? 'بدون تاریخ پایان' : 'no end date')
			: daysLeft > 0
				? (fa ? `${nf.format(daysLeft)} روز` : `${nf.format(daysLeft)} days`)
				: daysLeft === 0
					? (fa ? 'امروز تمام می‌شود' : 'ends today')
					: (fa ? `${nf.format(-daysLeft)} روز پیش تمام شد` : `ended ${nf.format(-daysLeft)} days ago`)
	if (!days) return credit
	return order === 'credit-first' ? `${credit} · ${days}` : `${days} · ${credit}`
}

export function planUrgent(account: ShellAccount) {
	return planUrgency({ active: account.active, daysLeft: account.daysLeft })
}
