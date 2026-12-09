import Link from 'next/link'
import { ContactAvatar } from '@/components/crm/contact-avatar'
import { channelLabel } from '@/lib/channels/labels'

export type ContactsStats = {
	activeMonth: number
	activePrevMonth: number
	wroteThisWeek: number
	total: number
	stages: { lead: number; qualified: number; customer: number; lost: number }
	newMonth: number
	waiting: number
	faces: Array<{ id: string; name: string; src: string | null; channel?: string | null }>
}

const SPOTS: Array<[number, number, number]> = [[46, 30, 4], [38, 4, 10], [42, 62, 30], [32, 10, 62], [28, 84, 2], [36, 40, 58]]
const TINTS = ['#ead3c8', '#d9d5e3', '#e6d9b8', '#eadfc8', '#dcd6cc', '#d3dcd6']

/**
 * The summary cards over the customer list (artifact «پنل طلایی» · نمای
 * مشتریان): customers active this month as a cluster of their pictures, the
 * list by stage, the ones new this month and the ones waiting for you.
 */
export function ContactsSummary({ stats, fa }: { stats: ContactsStats; fa: boolean }) {
	const nf = new Intl.NumberFormat(fa ? 'fa-IR' : 'en-US')
	const pct = (value: number) => `${nf.format(value)}${fa ? '٪' : '%'}`
	const delta = stats.activePrevMonth > 0 ? Math.round(((stats.activeMonth - stats.activePrevMonth) / stats.activePrevMonth) * 100) : null
	const share = stats.total > 0 ? Math.round((stats.activeMonth / stats.total) * 100) : null
	const who = (face: ContactsStats['faces'][number]) => (face.channel ? `${face.name} · ${channelLabel(face.channel, fa ? 'fa' : 'en')}` : face.name)
	const quiet = stats.activeMonth === 0 && stats.faces.length === 0
	const stageTotal = Math.max(1, stats.stages.lead + stats.stages.qualified + stats.stages.customer + stats.stages.lost)
	const balls: Array<{ key: keyof ContactsStats['stages']; label: string; tone: string; ink: string }> = [
		// Pale gold stays pale in dark too, so its label keeps a fixed dark ink.
		{ key: 'lead', label: fa ? 'احتمالی' : 'Lead', tone: 'var(--g-tint2)', ink: '#2a2418' },
		{ key: 'qualified', label: fa ? 'جدی' : 'Qualified', tone: 'var(--g-tint)', ink: 'var(--text-primary)' },
		{ key: 'customer', label: fa ? 'مشتری' : 'Customer', tone: 'var(--text-primary)', ink: 'var(--on-ink)' },
		{ key: 'lost', label: fa ? 'از دست‌رفته' : 'Lost', tone: 'rgba(var(--ink-rgb), 0.07)', ink: 'var(--text-primary)' },
	]
	const sizes = balls.map((ball) => Math.round(38 + 50 * Math.sqrt(stats.stages[ball.key] / stageTotal)))
	return (
		<div className="ct-sum">
			<Link href="/contacts?stage=" className="ov-today ct-sum-hero ui-card-hover" aria-label={fa ? `مشتریان فعال این ماه: ${nf.format(stats.activeMonth)}` : `Active this month: ${stats.activeMonth}`}>
				<span className="ov-today-title">{fa ? 'مشتریان فعال این ماه' : 'Active this month'}</span>
				{stats.wroteThisWeek > 0 && (
					<span className="ov-today-live"><i aria-hidden="true" />{fa ? `${nf.format(stats.wroteThisWeek)} نفر این هفته پیام دادند` : `${stats.wroteThisWeek} wrote this week`}</span>
				)}
				{quiet && (
					<span className="ov-today-quiet">
						<span className="ov-today-quiet-ring" aria-hidden="true"><i /><i /><i /></span>
						{fa ? 'این ماه هنوز مشتری‌ای پیام نداده است.' : 'No customer has written this month yet.'}
					</span>
				)}
				<span className="ov-today-faces" aria-hidden="true">
					{stats.faces.slice(0, SPOTS.length).map((face, index) => {
						const [size, left, top] = SPOTS[index]
						return (
							<span key={face.id} className="ov-bub" title={who(face)} style={{ width: size, height: size, left: `${left}%`, top: `${top}%`, background: TINTS[index], fontSize: size / 2.7 }}>
								{face.src ? <ContactAvatar src={face.src} alt="" size="md" className="!h-full !w-full !border-0" /> : face.name.trim().slice(0, 1)}
							</span>
						)
					})}
				</span>
				{!quiet && (
				<span className="ov-today-num">
					<b>{nf.format(stats.activeMonth)}</b>
					<small>
						{delta !== null ? `${delta > 0 ? '+' : delta < 0 ? '−' : ''}${pct(Math.abs(delta))} ${fa ? 'نسبت به ماه قبل' : 'vs last month'}` : ''}
						{delta !== null && share !== null ? ' · ' : ''}
						{share !== null ? `${pct(share)} ${fa ? 'از کل' : 'of all'}` : ''}
					</small>
				</span>
				)}
			</Link>

			<div className="ct-sum-card">
				<span className="text-[13px] text-[var(--text-secondary)]">{fa ? 'بر اساس مرحله' : 'By stage'}</span>
				<div className="relative mt-1 flex h-[100px] items-center gap-1.5" aria-hidden="true">
					{balls.map((ball, index) => (
						<span key={ball.key} title={`${ball.label} · ${nf.format(stats.stages[ball.key])} ${fa ? 'نفر' : 'people'} · ${pct(Math.round((stats.stages[ball.key] * 100) / stageTotal))}`} className="grid shrink-0 place-items-center rounded-full text-center leading-tight" style={{ width: sizes[index], height: sizes[index], background: ball.tone, color: ball.ink }}>
							<span>
								<b className="block text-[12px] font-bold tabular-nums">{nf.format(stats.stages[ball.key])}</b>
								{sizes[index] >= 56 && <small className="block text-[12px] opacity-75">{ball.label}</small>}
							</span>
						</span>
					))}
				</div>
				<p className="m-0 text-[12px] text-[var(--text-muted)]">
					{balls.slice(0, 3).map((ball) => `${ball.label} ${pct(Math.round((stats.stages[ball.key] * 100) / stageTotal))}`).join(' · ')}
				</p>
			</div>

			<div className="grid gap-2.5" style={{ gridTemplateRows: '1fr 1fr' }}>
				<Link href="/contacts" className="ct-sum-card ct-sum-mini ui-card-hover">
					<span className="text-[13px] text-[var(--text-secondary)]">{fa ? 'جدید این ماه' : 'New this month'}</span>
					<span className="flex items-center gap-2">
						<b className="text-[22px] font-bold tabular-nums text-[var(--text-primary)]">{nf.format(stats.newMonth)}</b>
						<span className="flex-1" />
						<span className="flex">
							{stats.faces.slice(0, 3).map((face, index) => (
								<span key={face.id} title={who(face)} className="grid h-7 w-7 place-items-center overflow-hidden rounded-full text-[12px] font-bold text-[#2a2418] ring-2 ring-[var(--bg-elevated)]" style={{ marginInlineStart: index ? -8 : 0, background: TINTS[index] }}>
									{face.src ? <ContactAvatar src={face.src} alt="" size="sm" className="!h-full !w-full !border-0" /> : face.name.trim().slice(0, 1)}
								</span>
							))}
						</span>
					</span>
				</Link>
				<Link href="/conversations?status=HANDED_OFF" className="ct-sum-card ct-sum-mini ui-card-hover">
					<span className="text-[13px] text-[var(--text-secondary)]">{fa ? 'منتظر پاسخ شما' : 'Waiting for you'}</span>
					<span className="flex items-center gap-2">
						<b className="text-[22px] font-bold tabular-nums text-[var(--text-primary)]">{nf.format(stats.waiting)}</b>
						<span className="flex-1" />
						{stats.waiting > 0 && <span className="ui-chip ui-chip-warn">{fa ? 'گفتگوی سپرده‌شده' : 'handed to you'}</span>}
					</span>
				</Link>
			</div>
		</div>
	)
}
