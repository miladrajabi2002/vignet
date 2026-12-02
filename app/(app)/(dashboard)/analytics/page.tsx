import Link from 'next/link'
import { getLocale } from 'next-intl/server'
import { BarChart3, Download, Star } from 'lucide-react'
import { requireUser } from '@/lib/session'
import { prisma } from '@/lib/prisma'
import { PageHeader } from '@/components/dashboard/page-header'
import { KpiStrip, type Kpi } from '@/components/dashboard/overview/kpi-strip'
import { TrendCompare } from '@/components/dashboard/analytics/trend-compare'
import { satisfactionBucket } from '@/lib/ai/turn-signal'
import { dashboardTitle } from '@/lib/dashboard/page-title'
import { weeklyQuality } from '@/lib/analytics/quality'
import { tehranDayStart } from '@/lib/dashboard/overview'

export const generateMetadata = dashboardTitle('تحلیل‌ها', 'Analytics')

/*
 * Analytics (artifact «پنل طلایی»): one strip of numbers, conversations
 * against the period before, the way from a message to a payment, the busy
 * hours of the week, how satisfied customers were and the questions the
 * agent could not answer. The quality score stays (owner's choice). The
 * period is in the address (?days=7|30|90: هفته / ماه / فصل).
 */
const RANGES = [7, 30, 90] as const
type Range = (typeof RANGES)[number]
const DAY_MS = 86_400_000
const WEEK_FA = ['شنبه', 'یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنجشنبه', 'جمعه']
const WEEK_EN = ['Sat', 'Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri']

export default async function AnalyticsPage({ searchParams }: { searchParams: Promise<{ days?: string }> }) {
	const requested = Number((await searchParams).days)
	const DAYS: Range = RANGES.includes(requested as Range) ? (requested as Range) : 30
	const user = await requireUser()
	const fa = (await getLocale()) !== 'en'
	const nf = new Intl.NumberFormat(fa ? 'fa-IR' : 'en-US')
	const pct = (value: number) => `${nf.format(value)}${fa ? '٪' : '%'}`
	const workspaceId = user.workspaceId
	const now = new Date()
	const since = tehranDayStart(now, -(DAYS - 1))
	const prevSince = new Date(since.getTime() - DAYS * DAY_MS)

	const [
		workspace,
		total,
		prevTotal,
		resolved,
		prevResolved,
		rows,
		prevRows,
		csatRows,
		buyers,
		orders,
		paid,
		busy,
		unanswered,
		primaryAgent,
		quality,
	] = await Promise.all([
		prisma.workspace.findUniqueOrThrow({ where: { id: workspaceId }, select: { name: true } }),
		prisma.conversation.count({ where: { workspaceId, createdAt: { gte: since } } }),
		prisma.conversation.count({ where: { workspaceId, createdAt: { gte: prevSince, lt: since } } }),
		// Silence-closed chats (24 h idle) are not outcomes.
		prisma.conversation.count({ where: { workspaceId, status: 'RESOLVED', handedOff: false, OR: [{ resolvedReason: null }, { resolvedReason: { not: 'IDLE' } }], createdAt: { gte: since } } }),
		prisma.conversation.count({ where: { workspaceId, status: 'RESOLVED', handedOff: false, OR: [{ resolvedReason: null }, { resolvedReason: { not: 'IDLE' } }], createdAt: { gte: prevSince, lt: since } } }),
		prisma.conversation.findMany({ where: { workspaceId, createdAt: { gte: since } }, select: { createdAt: true } }),
		prisma.conversation.findMany({ where: { workspaceId, createdAt: { gte: prevSince, lt: since } }, select: { createdAt: true } }),
		// Satisfaction is read from the conversations themselves; customers are never asked to rate.
		prisma.conversationSalesInsight.findMany({
			where: { workspaceId, satisfaction: { not: null }, conversation: { lastMessageAt: { gte: since }, deletedAt: null } },
			select: { satisfaction: true },
		}).catch(() => [] as Array<{ satisfaction: number | null }>),
		prisma.conversationSalesInsight.count({ where: { workspaceId, leadType: 'BUYER', conversation: { createdAt: { gte: since }, deletedAt: null } } }).catch(() => 0),
		prisma.orderDraft.count({ where: { workspaceId, submittedAt: { gte: since } } }).catch(() => 0),
		prisma.cardPayment.count({ where: { workspaceId, status: 'PAID', verifiedAt: { gte: since } } }).catch(() => 0),
		// Customer messages per weekday × hour, Tehran time (Saturday first).
		prisma.$queryRaw<Array<{ d: number; h: number; n: bigint }>>`
			SELECT ((EXTRACT(DOW FROM (m."createdAt" AT TIME ZONE 'UTC') AT TIME ZONE 'Asia/Tehran')::int + 1) % 7) AS d,
			       EXTRACT(HOUR FROM (m."createdAt" AT TIME ZONE 'UTC') AT TIME ZONE 'Asia/Tehran')::int AS h,
			       COUNT(*) AS n
			FROM "Message" m
			JOIN "Conversation" c ON c.id = m."conversationId"
			WHERE c."workspaceId" = ${workspaceId} AND NOT c."isPlayground" AND c."deletedAt" IS NULL
			  AND m.role = 'USER' AND m."createdAt" >= ${since}
			GROUP BY 1, 2`.catch(() => []),
		prisma.message.findMany({
			where: { unanswered: true, role: 'USER', createdAt: { gte: since }, conversation: { workspaceId, isPlayground: false, deletedAt: null } },
			orderBy: { createdAt: 'desc' },
			take: 40,
			select: { content: true },
		}).catch(() => []),
		prisma.agent.findFirst({ where: { workspaceId }, orderBy: { createdAt: 'asc' }, select: { id: true } }),
		weeklyQuality(workspaceId, DAYS).catch(() => null),
	])

	// ── Per-day counts, this period and the one before.
	const dayIndex = (at: Date, start: Date) => Math.floor((at.getTime() - start.getTime()) / DAY_MS)
	const current = Array.from({ length: DAYS }, () => 0)
	for (const row of rows) { const i = dayIndex(row.createdAt, since); if (i >= 0 && i < DAYS) current[i] += 1 }
	const previous = Array.from({ length: DAYS }, () => 0)
	for (const row of prevRows) { const i = dayIndex(row.createdAt, prevSince); if (i >= 0 && i < DAYS) previous[i] += 1 }
	const dayFmt = new Intl.DateTimeFormat(fa ? 'fa-IR-u-ca-persian' : 'en-US', { day: 'numeric', month: 'short', timeZone: 'Asia/Tehran' })
	const labels = current.map((_, i) => dayFmt.format(new Date(since.getTime() + i * DAY_MS + DAY_MS / 2)))
	const delta = prevTotal > 0 ? Math.round(((total - prevTotal) / prevTotal) * 100) : null
	const rate = total > 0 ? Math.round((resolved / total) * 100) : null
	const prevRate = prevTotal > 0 ? Math.round((prevResolved / prevTotal) * 100) : null

	// ── Satisfaction: five bands of the 0–100 read, 5 the happiest.
	const bands = [0, 0, 0, 0, 0]
	const decided = { satisfied: 0, dissatisfied: 0 }
	for (const row of csatRows) {
		if (row.satisfaction === null) continue
		bands[Math.min(4, Math.floor(row.satisfaction / 20))] += 1
		const bucket = satisfactionBucket(row.satisfaction)
		if (bucket !== 'neutral') decided[bucket] += 1
	}
	const scored = bands.reduce((a, b) => a + b, 0)
	const csatPct = decided.satisfied + decided.dissatisfied > 0 ? Math.round((decided.satisfied / (decided.satisfied + decided.dissatisfied)) * 100) : null

	// ── Busy hours.
	const heat = Array.from({ length: 7 }, () => Array.from({ length: 24 }, () => 0))
	for (const cell of busy) heat[Number(cell.d)][Number(cell.h)] = Number(cell.n)
	const heatMax = Math.max(1, ...heat.flat())
	let peak = { d: 0, h: 0, n: 0 }
	heat.forEach((row, d) => row.forEach((n, h) => { if (n > peak.n) peak = { d, h, n } }))
	const days = fa ? WEEK_FA : WEEK_EN

	// ── Questions the agent could not answer, most asked first.
	const askedCounts = new Map<string, number>()
	for (const message of unanswered) {
		const text = message.content.replace(/\s+/g, ' ').trim().slice(0, 120)
		if (text) askedCounts.set(text, (askedCounts.get(text) ?? 0) + 1)
	}
	const asked = [...askedCounts.entries()].sort((a, b) => b[1] - a[1])
	const teachHref = primaryAgent ? `/agents/${primaryAgent.id}/improve` : '/agents'

	// ── The funnel, each step a real record.
	const funnel = [
		{ label: fa ? 'گفتگو' : 'Chats', value: total },
		{ label: fa ? 'خریدار احتمالی' : 'Likely buyers', value: buyers },
		{ label: fa ? 'سفارش' : 'Orders', value: orders },
		{ label: fa ? 'پرداخت' : 'Paid', value: paid },
	]
	const funnelPaidPct = total > 0 ? Math.round((paid / total) * 100) : null

	const kpis: Kpi[] = [
		{ href: '/conversations', label: fa ? 'گفتگوها' : 'Conversations', value: nf.format(total), count: total, delta: delta === null ? undefined : { value: delta, text: pct(Math.abs(delta)), hint: fa ? 'نسبت به بازهٔ قبل' : 'vs the period before' } },
		{ href: '/conversations?status=RESOLVED', label: fa ? 'حل‌شده بدون شما' : 'Closed without you', value: rate === null ? '—' : pct(rate), delta: rate !== null && prevRate !== null ? { value: rate - prevRate, text: nf.format(Math.abs(rate - prevRate)), hint: fa ? 'واحد نسبت به بازهٔ قبل' : 'points vs the period before' } : undefined },
		{ href: '/conversations?sales=DISSATISFIED', label: fa ? 'رضایت مشتری' : 'Satisfaction', value: csatPct === null ? '—' : pct(csatPct), note: scored ? (fa ? `از ${nf.format(scored)} گفتگو` : `of ${scored} chats`) : undefined },
		{ href: '/conversations?sales=DISSATISFIED', label: fa ? 'امتیاز کیفیت' : 'Quality score', value: quality?.current.pct == null ? '—' : pct(quality.current.pct), delta: quality && quality.current.pct !== null && quality.previous.pct !== null ? { value: quality.current.pct - quality.previous.pct, text: nf.format(Math.abs(quality.current.pct - quality.previous.pct)), hint: fa ? 'گفتگوهایی که بدون شما و بدون نارضایتی تمام شد' : 'Chats that ended without you and without an unhappy customer' } : undefined },
	]

	const rangeLinks: Array<[Range, string]> = [[7, fa ? 'هفته' : 'Week'], [30, fa ? 'ماه' : 'Month'], [90, fa ? 'فصل' : 'Quarter']]
	const card = 'rounded-[var(--radius-card)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-[14px] shadow-[var(--elev-1)]'

	return (
		<div className="mx-auto flex max-w-none flex-col gap-2.5">
			<PageHeader
				icon={BarChart3}
				title={fa ? 'تحلیل‌ها' : 'Analytics'}
				subtitle={fa ? `عملکرد ایجنت و اتصال‌های شما · ${nf.format(DAYS)} روز گذشته · ${workspace.name}` : `Your agent and apps · last ${DAYS} days · ${workspace.name}`}
				actions={
					<>
						<nav aria-label={fa ? 'بازهٔ زمانی' : 'Period'} className="ui-seg grid-flow-col">
							{rangeLinks.map(([value, label]) => (
								<Link key={value} href={value === 30 ? '/analytics' : `/analytics?days=${value}`} scroll={false} aria-current={DAYS === value ? 'page' : undefined} className="ui-seg-tab min-h-8 px-3.5 text-[12.5px]">{label}</Link>
							))}
						</nav>
						<a href={`/api/dashboard/overview-export?range=${DAYS === 7 ? 'w' : 'm'}`} download className="inline-flex min-h-[2.375rem] items-center gap-1.5 rounded-full bg-black px-4 text-[13px] font-bold text-white shadow-[var(--shadow-control)] hover:opacity-90 max-sm:hidden">
							<Download className="h-4 w-4" aria-hidden="true" />{fa ? 'خروجی' : 'Export'}
						</a>
					</>
				}
			/>

			<KpiStrip items={kpis} label={fa ? 'شاخص‌ها' : 'Key numbers'} locale={fa ? 'fa-IR' : 'en-US'} />

			<div className="grid gap-2.5 lg:grid-cols-[1.7fr_1fr]">
				<section className={card}>
					<div className="flex flex-wrap items-center gap-2">
						<h2 className="m-0 text-[14px] font-bold text-[var(--text-primary)]">{fa ? 'گفتگوها' : 'Conversations'}</h2>
						<span className="ms-auto flex gap-3 text-[12px] text-[var(--text-muted)]">
							<span className="flex items-center gap-1.5"><i className="h-[2.5px] w-3 rounded-sm bg-[var(--chart)]" />{fa ? 'این بازه' : 'This period'}</span>
							<span className="flex items-center gap-1.5"><i className="w-3 border-t-[1.5px] border-dashed border-[var(--text-muted)]" />{fa ? 'بازهٔ قبل' : 'Period before'}</span>
						</span>
					</div>
					<div className="mb-1 mt-1.5 flex flex-wrap items-center gap-2.5">
						<b className="text-[28px] font-bold tabular-nums text-[var(--text-primary)]">{nf.format(total)}</b>
						{delta !== null && <span className={delta < 0 ? 'ui-chip ui-chip-danger' : 'ui-chip ui-chip-signal'} dir="ltr">{delta > 0 ? '+' : delta < 0 ? '−' : ''}{pct(Math.abs(delta))}</span>}
						<span className="text-[12.5px] text-[var(--text-muted)]">{fa ? `در برابر ${nf.format(prevTotal)} در بازهٔ قبل` : `vs ${prevTotal} the period before`}</span>
					</div>
					<TrendCompare current={current} previous={previous} labels={labels} fa={fa} />
				</section>

				<section className={card}>
					<div className="flex items-center gap-2">
						<h2 className="m-0 text-[14px] font-bold text-[var(--text-primary)]">{fa ? 'از پیام تا پرداخت' : 'From message to payment'}</h2>
						{funnelPaidPct !== null && <span className="ui-chip ui-chip-signal ms-auto">{fa ? `${pct(funnelPaidPct)} پرداخت کردند` : `${pct(funnelPaidPct)} paid`}</span>}
					</div>
					<div className="mt-4 space-y-3">
						{funnel.map((step, index) => {
							const width = total > 0 ? Math.max(4, Math.round((step.value / total) * 100)) : 0
							return (
								<div key={step.label}>
									<div className="flex items-center justify-between text-[12.5px]">
										<span className="text-[var(--text-secondary)]">{step.label}</span>
										<b className="tabular-nums text-[var(--text-primary)]">{nf.format(step.value)}{index > 0 && total > 0 ? <span className="ms-1.5 font-normal text-[var(--text-muted)]">{pct(Math.round((step.value / total) * 100))}</span> : null}</b>
									</div>
									<div className="mt-1.5 h-2.5 overflow-hidden rounded-full bg-[var(--bg-muted)]">
										<i className="block h-full rounded-full" style={{ width: `${width}%`, background: index === funnel.length - 1 ? 'var(--chart)' : `rgba(212, 160, 23, ${0.22 + index * 0.18})` }} />
									</div>
								</div>
							)
						})}
					</div>
					<p className="mb-0 mt-4 text-[12px] leading-6 text-[var(--text-muted)]">{fa ? 'خریدار احتمالی را ایجنت از خود گفتگو تشخیص می‌دهد؛ سفارش و پرداخت ثبت‌شده‌ها هستند.' : 'The agent reads likely buyers from the chat itself; orders and payments are recorded ones.'}</p>
				</section>
			</div>

			<div className="grid gap-2.5 lg:grid-cols-[1.45fr_1fr_1fr]">
				<section className={card}>
					<div className="flex flex-wrap items-center gap-2">
						<h2 className="m-0 text-[14px] font-bold text-[var(--text-primary)]">{fa ? 'ساعت‌های شلوغ' : 'Busy hours'}</h2>
						{peak.n > 0 && <span className="text-[12px] text-[var(--text-muted)]">{fa ? 'شلوغ‌ترین: ' : 'Busiest: '}<b className="text-[var(--text-primary)]">{days[peak.d]} {nf.format(peak.h)}:{fa ? '۰۰' : '00'}</b></span>}
					</div>
					<div className="mt-3.5 grid gap-1" dir="ltr" style={{ gridTemplateColumns: 'repeat(24, minmax(0, 1fr))' }}>
						{heat.map((row, d) => row.map((n, h) => (
							<i
								key={`${d}-${h}`}
								title={fa ? `${days[d]} · ساعت ${nf.format(h)} · ${nf.format(n)} پیام` : `${days[d]} · ${h}:00 · ${n} messages`}
								className="block aspect-square rounded-full"
								style={{ background: n === 0 ? 'var(--bg-muted)' : `rgba(212, 160, 23, ${(0.15 + (n / heatMax) * 0.85).toFixed(2)})` }}
							/>
						)))}
					</div>
					<div className="mt-2 flex justify-between text-[11.5px] text-[var(--text-muted)]">
						<span>{fa ? 'شنبه تا جمعه · ساعت ۰ تا ۲۳' : 'Saturday to Friday · 0 to 23'}</span>
						<span className="flex items-center gap-1">{fa ? 'کم' : 'Few'}{[0.2, 0.45, 0.7, 1].map((alpha) => <i key={alpha} className="h-2 w-2 rounded-full" style={{ background: `rgba(212, 160, 23, ${alpha})` }} />)}{fa ? 'زیاد' : 'Many'}</span>
					</div>
				</section>

				<section className={card}>
					<div className="flex items-center gap-2">
						<h2 className="m-0 text-[14px] font-bold text-[var(--text-primary)]">{fa ? 'رضایت مشتری' : 'Customer satisfaction'}</h2>
						<span className="ms-auto text-[12px] text-[var(--text-muted)]">{fa ? `${nf.format(scored)} گفتگو` : `${scored} chats`}</span>
					</div>
					{scored ? (
						<div className="mt-3.5 flex h-[130px] items-end gap-2.5">
							{[4, 3, 2, 1, 0].map((band) => {
								const share = Math.round((bands[band] / scored) * 100)
								return (
									<div key={band} className="flex h-full flex-1 flex-col items-center justify-end gap-1.5">
										<span className="text-[11.5px] tabular-nums text-[var(--text-muted)]">{pct(share)}</span>
										<i className="block w-full rounded-lg" style={{ height: `${Math.max(3, share * 0.9)}%`, background: band === 4 ? 'var(--chart)' : 'var(--bg-muted)' }} />
										<span className="flex items-center gap-0.5 text-[12px] tabular-nums text-[var(--text-primary)]">{nf.format(band + 1)}<Star className="h-3 w-3" aria-hidden="true" /></span>
									</div>
								)
							})}
						</div>
					) : (
						<p className="mt-6 text-center text-[13px] leading-6 text-[var(--text-muted)]">{fa ? 'رضایت از خودِ گفتگوها خوانده می‌شود؛ با اولین گفتگوها همین‌جا دیده می‌شود.' : 'Satisfaction is read from the chats themselves; it appears here with the first ones.'}</p>
					)}
					<p className="mb-0 mt-2 text-[11.5px] text-[var(--text-hint)]">{fa ? 'از لحن و نتیجهٔ گفتگو؛ از مشتری نظرسنجی نمی‌شود.' : 'From the tone and outcome of each chat; customers are never surveyed.'}</p>
				</section>

				<section className={card}>
					<div className="flex items-center gap-2">
						<h2 className="m-0 text-[14px] font-bold text-[var(--text-primary)]">{fa ? 'سؤال‌های بی‌جواب' : 'Unanswered questions'}</h2>
						<span className="ui-chip ui-chip-neutral">{nf.format(asked.length)}</span>
					</div>
					{asked.length ? (
						<ul className="mt-1.5 divide-y divide-[var(--border-subtle)]">
							{asked.slice(0, 4).map(([question, count]) => (
								<li key={question} className="flex items-center gap-3 py-2">
									<b dir="auto" className="min-w-0 flex-1 truncate text-[13px] font-medium text-[var(--text-primary)]" title={question}>{question}</b>
									{count > 1 && <span className="text-[11.5px] text-[var(--text-muted)]">×{nf.format(count)}</span>}
									<Link href={teachHref} className="ui-link whitespace-nowrap text-[12px] font-bold">{fa ? 'یاد بده' : 'Teach'}</Link>
								</li>
							))}
						</ul>
					) : (
						<p className="mt-6 text-center text-[13px] leading-6 text-[var(--text-muted)]">{fa ? 'ایجنت در این بازه به همهٔ سؤال‌ها جواب داد.' : 'The agent answered every question in this period.'}</p>
					)}
				</section>
			</div>
		</div>
	)
}
