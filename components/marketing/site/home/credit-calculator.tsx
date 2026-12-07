'use client'

import { useId, useState } from 'react'
import { cn } from '@/lib/utils'

/**
 * C-4: «روزی چند پیام می‌گیرید؟» → the plan plus the reply credit those
 * messages use in a month. Prices come from the server (the owner panel's
 * plan and reply prices); this island only multiplies.
 */
export type CalcPlan = { id: string; name: string; price: number; reply: number }

const COPY = {
	fa: {
		title: 'هزینهٔ ماهانهٔ شما چقدر می‌شود؟',
		perDay: 'روزی چند پیام مشتری جواب می‌گیرد؟',
		plan: 'پلن',
		credit: 'اعتبار پاسخ',
		total: 'جمع تقریبی ماهانه',
		unit: 'تومان',
		per: (n: string) => `هر پاسخ موفق حدود ${n} تومان`,
		note: 'تخمین با مدل سریع و ۳۰ روز. پاسخ ناموفق و اتوماسیون ثابت اینستاگرام اعتبار مصرف نمی‌کنند.',
		messages: 'پیام در روز',
	},
	en: {
		title: 'What would a month cost you?',
		perDay: 'How many customer messages get an answer per day?',
		plan: 'Plan',
		credit: 'Reply credit',
		total: 'Estimated monthly total',
		unit: '',
		per: (n: string) => `About ${n} per successful reply`,
		note: 'Estimate with the fast model over 30 days. Failed replies and fixed Instagram automations use no credit.',
		messages: 'messages a day',
	},
} as const

const STEPS = [10, 20, 30, 50, 80, 120, 200, 300, 500, 800, 1200, 2000]

export function CreditCalculator({ plans, locale, defaultPlan }: { plans: CalcPlan[]; locale: 'fa' | 'en'; defaultPlan: string }) {
	const c = COPY[locale]
	const id = useId()
	const [step, setStep] = useState(4)
	const [planId, setPlanId] = useState(defaultPlan)
	const plan = plans.find((p) => p.id === planId) ?? plans[0]
	if (!plan) return null
	const perDay = STEPS[step]
	const credit = perDay * 30 * plan.reply
	const fmt = new Intl.NumberFormat(locale === 'fa' ? 'fa-IR' : 'en-US', locale === 'en' ? { style: 'currency', currency: 'USD', maximumFractionDigits: 2 } : { maximumFractionDigits: 0 })
	const money = (n: number) => (locale === 'fa' ? `${fmt.format(Math.round(n))} ${c.unit}` : fmt.format(n))
	return (
		<div className="vg-rv mt-4 rounded-card border border-black/[0.08] bg-white p-4 text-start lg:mt-6 lg:p-7">
			<h3 className="text-[18px] font-bold lg:text-[22px]">{c.title}</h3>
			<div className="mt-4 grid gap-5 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] lg:gap-10">
				<div>
					<label htmlFor={`${id}-n`} className="flex items-baseline justify-between gap-3 text-[13px] text-vg-sub lg:text-[15px]">
						<span>{c.perDay}</span>
						<b className="shrink-0 text-[22px] font-bold tabular-nums text-vg-ink">{new Intl.NumberFormat(locale === 'fa' ? 'fa-IR' : 'en-US').format(perDay)}</b>
					</label>
					<input
						id={`${id}-n`}
						type="range"
						min={0}
						max={STEPS.length - 1}
						step={1}
						value={step}
						onChange={(event) => setStep(Number(event.target.value))}
						aria-valuetext={`${perDay} ${c.messages}`}
						className="mt-3 h-11 w-full cursor-pointer accent-[#d4a017]"
					/>
					<div role="radiogroup" aria-label={c.plan} className="mt-3 flex flex-wrap gap-2">
						{plans.map((p) => (
							<button
								key={p.id}
								type="button"
								role="radio"
								aria-checked={p.id === plan.id}
								onClick={() => setPlanId(p.id)}
								className={cn('vg-press min-h-11 rounded-full border px-4 text-[13px] font-medium lg:text-[15px]', p.id === plan.id ? 'border-vg-ink bg-vg-ink text-white' : 'border-black/10 bg-white text-vg-ink')}
							>
								{p.name}
							</button>
						))}
					</div>
				</div>
				<dl className="divide-y divide-black/[0.06] rounded-control bg-vg-bg px-4 text-[13px] lg:text-[15px]">
					<div className="flex items-baseline justify-between gap-3 py-3">
						<dt className="text-vg-sub">{c.plan} {plan.name}</dt>
						<dd className="tabular-nums">{money(plan.price)}</dd>
					</div>
					<div className="flex items-baseline justify-between gap-3 py-3">
						<dt className="text-vg-sub">{c.credit}<span className="block text-[12px] text-vg-cap">{c.per(locale === 'fa' ? new Intl.NumberFormat('fa-IR').format(Math.round(plan.reply)) : fmt.format(plan.reply))}</span></dt>
						<dd className="tabular-nums">{money(credit)}</dd>
					</div>
					<div className="flex items-baseline justify-between gap-3 py-3">
						<dt className="font-bold">{c.total}</dt>
						<dd className="text-[22px] font-bold tabular-nums">{money(plan.price + credit)}</dd>
					</div>
				</dl>
			</div>
			<p className="mt-3 text-[12px] leading-[1.8] text-vg-cap lg:text-[13px]">{c.note}</p>
		</div>
	)
}
