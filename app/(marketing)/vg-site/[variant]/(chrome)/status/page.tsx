import type { ReactNode } from 'react'
import { Activity, AlertTriangle, CheckCircle2, Database, Landmark, Layers, MessageCircle, Sparkles, XCircle } from 'lucide-react'
import { runHealthChecks, runServiceChecks, type HealthReport, type ServiceCheck } from '@/lib/health'
import { relativeTime } from '@/lib/format'
import { siteAlternates } from '@/lib/marketing/site-urls'
import { SUPPORT_TELEGRAM_URL } from '@/lib/marketing/contact'
import { ChannelMark, type ChannelKey } from '@/components/ui/channel-mark'
import { MarketingHeroPill } from '@/components/marketing/animated-pill'
import { StatusLive } from '@/components/marketing/status-live'
import { supportPhoneDisplay, supportTel, type SiteLocale } from '@/components/marketing/site/ui'
import { enterSite, type SiteParams } from '@/lib/marketing/enter-site'
import { cn } from '@/lib/utils'

// Rendered per request: the probes are a few indexed reads, and a status page
// must never serve a cached «all good». The client part refreshes it every
// minute while it is open (components/marketing/status-live.tsx).
export const dynamic = 'force-dynamic'

// Static copy, inlined: reading cookies()/headers() via next-intl here would
// add nothing, the locale comes from the site segment.
const COPY = {
	fa: {
		title: 'وضعیت سامانه',
		subtitle: 'سلامت لحظه‌ای ویجنت و سرویس‌هایی که مشتری‌های شما از طریقشان پیام می‌دهند.',
		pill: 'وضعیت سرویس‌ها',
		allOk: 'همهٔ سرویس‌ها عادی کار می‌کنند',
		allOkSub: 'ویجنت و همهٔ اتصال‌ها بدون مشکل پاسخ می‌دهند.',
		providerIssue: (names: string) => `اختلال در ${names}`,
		providerIssueSub: 'ویجنت کار می‌کند؛ مشکل از سمت خود سرویس‌دهنده است و با رفع آن، همه‌چیز خودکار ادامه پیدا می‌کند.',
		degraded: 'اختلال جزئی در ویجنت',
		degradedSub: 'بخشی از زیرساخت کند یا در دسترس نیست. تیم ما در حال بررسی است.',
		down: 'اختلال گسترده',
		downSub: 'ویجنت موقتاً پاسخ نمی‌دهد. تیم ما در حال رفع مشکل است.',
		and: ' و ',
		infraTitle: 'زیرساخت ویجنت',
		infraNote: 'بررسی زنده در همین لحظه',
		servicesTitle: 'سرویس‌های متصل',
		servicesNote: 'از آخرین کار واقعی هر سرویس روی ویجنت',
		healthy: (ok: string, all: string) => `${ok} از ${all} سالم`,
		avg: (ms: string) => `میانگین پاسخ ${ms} میلی‌ثانیه`,
		ms: 'میلی‌ثانیه',
		state: { ok: 'عادی', degraded: 'اختلال', idle: 'بدون فعالیت اخیر', down: 'در دسترس نیست' },
		legendTitle: 'راهنمای وضعیت‌ها',
		legend: {
			ok: 'سرویس پاسخ می‌دهد و در ساعت‌های اخیر کار واقعی انجام داده است.',
			degraded: 'سرویس‌دهنده (مثلاً متا) در بررسی‌های اخیر جواب نداده است.',
			idle: 'مشکلی دیده نشده، فقط در ساعت‌های اخیر کاری برایش نبوده است.',
		},
		helpTitle: 'مشکلی می‌بینید که این‌جا نیست؟',
		helpBody: 'به پشتیبانی خبر بدهید تا بررسی کنیم.',
		telegram: 'تلگرام پشتیبانی',
		never: 'هنوز فعالیتی ثبت نشده',
		names: {
			database: 'پایگاه داده',
			redis: 'صف و حافظهٔ سریع',
			ai: 'پاسخ هوش مصنوعی',
			instagram: 'اینستاگرام',
			telegram: 'تلگرام',
			bale: 'بله',
			rubika: 'روبیکا',
			sms: 'پیامک بانکی درگاه',
		},
		hints: {
			database: 'گفتگوها، محصولات و تنظیمات',
			redis: 'صف پیام‌ها و پاسخ‌های لحظه‌ای',
			ai: 'نوشتن پاسخ برای مشتری‌ها',
			instagram: 'دایرکت و کامنت',
			telegram: 'ربات‌های متصل',
			bale: 'ربات‌های متصل',
			rubika: 'ربات‌های متصل',
			sms: 'تأیید خودکار واریزها',
		},
	},
	en: {
		title: 'System status',
		subtitle: 'Live health of Vigent and the apps your customers message you through.',
		pill: 'Service status',
		allOk: 'All systems operational',
		allOkSub: 'Vigent and every connected app are responding normally.',
		providerIssue: (names: string) => `${names} disruption`,
		providerIssueSub: 'Vigent is up; the issue is on the provider’s side, and everything resumes once they recover.',
		degraded: 'Partial outage',
		degradedSub: 'Part of our infrastructure is slow or unreachable. We are on it.',
		down: 'Major outage',
		downSub: 'Vigent is not responding right now. We are working on a fix.',
		and: ' and ',
		infraTitle: 'Vigent infrastructure',
		infraNote: 'Checked live, right now',
		servicesTitle: 'Connected services',
		servicesNote: 'From each service’s latest real work on Vigent',
		healthy: (ok: string, all: string) => `${ok} of ${all} healthy`,
		avg: (ms: string) => `${ms} ms average`,
		ms: 'ms',
		state: { ok: 'Operational', degraded: 'Disruption', idle: 'No recent activity', down: 'Unreachable' },
		legendTitle: 'What the states mean',
		legend: {
			ok: 'Responding, and did real work in the last few hours.',
			degraded: 'The provider (e.g. Meta) did not answer recent checks.',
			idle: 'Nothing wrong seen; it simply had no work lately.',
		},
		helpTitle: 'Seeing a problem that is not listed?',
		helpBody: 'Tell support and we will look into it.',
		telegram: 'Support on Telegram',
		never: 'No activity yet',
		names: {
			database: 'Database',
			redis: 'Queue and cache',
			ai: 'AI replies',
			instagram: 'Instagram',
			telegram: 'Telegram',
			bale: 'Bale',
			rubika: 'Rubika',
			sms: 'Payment SMS',
		},
		hints: {
			database: 'Conversations, products and settings',
			redis: 'Message queue and live replies',
			ai: 'Writing replies to customers',
			instagram: 'Direct messages and comments',
			telegram: 'Connected bots',
			bale: 'Connected bots',
			rubika: 'Connected bots',
			sms: 'Automatic deposit checks',
		},
	},
} as const

type Copy = (typeof COPY)[SiteLocale]
type Tone = 'ok' | 'warn' | 'bad' | 'idle'

const TONE: Record<Tone, { dot: string; chip: string; color: string }> = {
	ok: { dot: 'bg-emerald-500', chip: 'bg-emerald-50 text-emerald-800', color: 'var(--success)' },
	warn: { dot: 'bg-amber-500', chip: 'bg-amber-50 text-amber-900', color: 'var(--warning)' },
	bad: { dot: 'bg-red-500', chip: 'bg-red-50 text-red-800', color: 'var(--danger)' },
	idle: { dot: 'bg-black/25', chip: 'bg-black/[0.05] text-vg-sub', color: 'var(--text-muted)' },
}

const SERVICE_TONE: Record<ServiceCheck['state'], Tone> = { ok: 'ok', degraded: 'warn', idle: 'idle' }

const CHANNEL: Partial<Record<ServiceCheck['name'], ChannelKey>> = {
	instagram: 'INSTAGRAM',
	telegram: 'TELEGRAM',
	bale: 'BALE',
	rubika: 'RUBIKA',
}

const HEART_TRACE = 'M0 20 H130 L142 20 L150 8 L160 33 L170 4 L180 27 L188 20 H270 L278 20 L284 13 L290 26 L296 20 H400'
const FLAT_TRACE = 'M0 20 H400'

export async function generateMetadata({ params }: { params: SiteParams }) {
	const { locale } = await enterSite(params)
	const t = COPY[locale]
	return { title: t.title, description: t.subtitle, alternates: siteAlternates(locale, '/status') }
}

/** The headline: our own infrastructure first, then any provider that is down. */
function overall(report: HealthReport, services: ServiceCheck[], t: Copy): { tone: Tone; title: string; body: string } {
	if (report.status === 'down') return { tone: 'bad', title: t.down, body: t.downSub }
	if (report.status === 'degraded') return { tone: 'warn', title: t.degraded, body: t.degradedSub }
	const troubled = services.filter((service) => service.state === 'degraded').map((service) => t.names[service.name])
	if (troubled.length) return { tone: 'warn', title: t.providerIssue(troubled.join(t.and)), body: t.providerIssueSub }
	return { tone: 'ok', title: t.allOk, body: t.allOkSub }
}

export default async function StatusPage({ params }: { params: SiteParams }) {
	const { locale } = await enterSite(params)
	const t = COPY[locale]
	const nf = new Intl.NumberFormat(locale === 'fa' ? 'fa-IR' : 'en-US')
	const [report, services] = await Promise.all([runHealthChecks(), runServiceChecks()])
	const head = overall(report, services, t)
	const healthy = report.checks.filter((check) => check.ok)
	const averageLatency = Math.round(healthy.reduce((sum, check) => sum + check.latencyMs, 0) / Math.max(healthy.length, 1))
	const HeadIcon = head.tone === 'ok' ? CheckCircle2 : head.tone === 'bad' ? XCircle : AlertTriangle

	return (
		<div className="marketing-page-shell min-h-screen px-3 pb-20 pt-24 sm:px-5 sm:pt-32">
			<div className="mx-auto max-w-[760px]">
				<header className="text-center">
					<MarketingHeroPill>
						<span className="inline-flex items-center gap-2"><Activity className="h-3.5 w-3.5" />{t.pill}</span>
					</MarketingHeroPill>
					<h1 className="mt-5 text-[28px] font-bold tracking-[-0.04em] sm:text-[48px] rtl:tracking-normal">{t.title}</h1>
					<p className="mx-auto mt-3 max-w-xl text-[15px] leading-8 text-vg-sub">{t.subtitle}</p>
				</header>

				{/* One card says it all: the state, in words, then the two figures behind it. */}
				<section aria-labelledby="status-headline" className="relative mt-10 overflow-hidden rounded-sheet border border-black/[0.08] bg-white shadow-[var(--elev-2)] sm:mt-12">
					<div className="flex flex-col items-center px-6 pb-5 pt-8 text-center sm:px-10 sm:pt-10">
						<span className={cn('relative grid size-14 place-items-center rounded-full', TONE[head.tone].chip)}>
							{head.tone !== 'bad' ? <span aria-hidden className="vg-ring absolute inset-0 rounded-full border border-current" /> : null}
							<HeadIcon aria-hidden className="relative size-7" strokeWidth={1.8} />
						</span>
						<h2 id="status-headline" className="mt-5 text-[22px] font-bold leading-[1.5] sm:text-[28px]">{head.title}</h2>
						<p className="mt-2 max-w-md text-[15px] leading-7 text-vg-sub">{head.body}</p>
					</div>

					{/* The live trace: a heartbeat while we answer, a flat line in a full outage. */}
					<svg aria-hidden viewBox="0 0 400 40" preserveAspectRatio="none" fill="none" className="vg-anim h-8 w-full">
						<path d={report.status === 'down' ? FLAT_TRACE : HEART_TRACE} stroke="currentColor" className="text-black/[0.08]" strokeWidth="1.5" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
						{report.status !== 'down' ? <path className="vg-beat" d={HEART_TRACE} pathLength={400} style={{ stroke: TONE[head.tone].color }} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" /> : null}
					</svg>

					<div className="flex flex-col items-center gap-2 border-t border-black/[0.06] px-5 py-3 sm:flex-row sm:justify-between sm:px-6">
						<p className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[13px] text-vg-sub">
							<span>{t.healthy(nf.format(healthy.length), nf.format(report.checks.length))}</span>
							{healthy.length ? <><span aria-hidden className="text-vg-dim">·</span><span>{t.avg(nf.format(averageLatency))}</span></> : null}
						</p>
						<StatusLive checkedAt={report.checkedAt} locale={locale} />
					</div>
				</section>

				<Group title={t.infraTitle} note={t.infraNote}>
					{report.checks.map((check) => {
						const name = check.name as 'database' | 'redis'
						const tone: Tone = check.ok ? 'ok' : 'bad'
						return (
							<Row
								key={check.name}
								mark={<Tile>{name === 'database' ? <Database className="size-[18px]" strokeWidth={1.8} /> : <Layers className="size-[18px]" strokeWidth={1.8} />}</Tile>}
								name={t.names[name] ?? check.name}
								hint={t.hints[name] ?? ''}
								tone={tone}
								state={check.ok ? t.state.ok : t.state.down}
								meta={check.ok ? <bdi className="tabular-nums">{`${nf.format(check.latencyMs)} ${t.ms}`}</bdi> : null}
							/>
						)
					})}
				</Group>

				<Group title={t.servicesTitle} note={t.servicesNote}>
					{services.map((service) => {
						const channel = CHANNEL[service.name]
						return (
							<Row
								key={service.name}
								mark={channel ? <ChannelMark channel={channel} /> : <Tile>{service.name === 'ai' ? <Sparkles className="size-[18px]" strokeWidth={1.8} /> : <Landmark className="size-[18px]" strokeWidth={1.8} />}</Tile>}
								name={t.names[service.name]}
								hint={t.hints[service.name]}
								tone={SERVICE_TONE[service.state]}
								state={t.state[service.state]}
								meta={service.lastActivityAt ? relativeTime(service.lastActivityAt, locale) || t.never : t.never}
							/>
						)
					})}
				</Group>

				<section aria-label={t.legendTitle} className="mt-8 rounded-card bg-black/[0.03] px-5 py-4 sm:px-6">
					<h2 className="text-[13px] font-bold text-vg-sub">{t.legendTitle}</h2>
					<ul className="mt-2.5 space-y-2 text-[13px] leading-6 text-vg-sub">
						{(['ok', 'degraded', 'idle'] as const).map((state) => (
							<li key={state} className="flex items-start gap-2.5">
								<span aria-hidden className={cn('mt-[9px] size-2 shrink-0 rounded-full', TONE[SERVICE_TONE[state]].dot)} />
								<span><b className="font-semibold text-vg-ink">{t.state[state]}</b>: {t.legend[state]}</span>
							</li>
						))}
					</ul>
				</section>

				<section className="mt-4 flex flex-col items-center gap-4 rounded-card border border-black/[0.08] bg-white px-5 py-5 text-center sm:flex-row sm:justify-between sm:px-6 sm:text-start">
					<div className="flex flex-col items-center gap-3 sm:flex-row">
						<span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-control bg-vg-tint text-vg-signal"><MessageCircle className="size-[18px]" strokeWidth={1.8} /></span>
						<div>
							<h2 className="text-[15px] font-bold">{t.helpTitle}</h2>
							<p className="mt-0.5 text-[13px] text-vg-sub">{t.helpBody}</p>
						</div>
					</div>
					<div className="flex shrink-0 items-center gap-2">
						<a href={SUPPORT_TELEGRAM_URL} target="_blank" rel="noopener noreferrer" className="vg-press vg-btn-dark inline-flex h-11 items-center rounded-control bg-vg-ink px-4 text-[13px] font-semibold text-white">{t.telegram}</a>
						<a href={supportTel(locale)} className="vg-press vg-btn-ghost inline-flex h-11 items-center rounded-control border border-black/[0.12] px-4 text-[13px] font-semibold text-vg-ink">
							<bdi dir="ltr" className="tabular-nums">{supportPhoneDisplay(locale)}</bdi>
						</a>
					</div>
				</section>
			</div>
		</div>
	)
}

function Group({ title, note, children }: { title: string; note: string; children: ReactNode }) {
	return (
		<section className="mt-10">
			<div className="flex items-baseline justify-between gap-3 px-1">
				<h2 className="text-[15px] font-bold">{title}</h2>
				<p className="text-[12px] text-vg-cap">{note}</p>
			</div>
			<ul className="mt-3 divide-y divide-black/[0.06] overflow-hidden rounded-card border border-black/[0.08] bg-white shadow-[var(--elev-1)]">
				{children}
			</ul>
		</section>
	)
}

function Tile({ children }: { children: ReactNode }) {
	return <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-xl bg-black/[0.05] text-vg-ink">{children}</span>
}

function Row({ mark, name, hint, tone, state, meta }: { mark: ReactNode; name: string; hint: string; tone: Tone; state: string; meta: ReactNode }) {
	return (
		<li className="flex min-h-[72px] items-center gap-3 px-4 py-3 sm:px-5">
			{mark}
			<div className="min-w-0 flex-1">
				<p className="truncate text-[15px] font-semibold">{name}</p>
				<p className="truncate text-[13px] text-vg-cap">{hint}</p>
			</div>
			<div className="flex shrink-0 flex-col items-end gap-1">
				<span className={cn('inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[12px] font-semibold', TONE[tone].chip)}>
					<span aria-hidden className={cn('size-1.5 rounded-full', TONE[tone].dot)} />
					{state}
				</span>
				{meta ? <span className="text-[12px] text-vg-cap">{meta}</span> : null}
			</div>
		</li>
	)
}
