import { Activity, AlertTriangle, CheckCircle2, Clock3, Server, XCircle } from 'lucide-react'
import { runHealthChecks, runServiceChecks, type HealthReport, type ServiceCheck } from '@/lib/health'
import { formatDateTime, relativeTime } from '@/lib/format'
import type { Locale } from '@/lib/locale'
import { siteAlternates } from '@/lib/marketing/site-urls'
import { MarketingHeroPill } from '@/components/marketing/animated-pill'
import { enterSite, type SiteParams } from '@/lib/marketing/enter-site'

// ISR with a 60-second window: a status page does not need per-request health
// probes (industry norm is 30–60s granularity), and serving cached HTML drops
// TTFB from a full SSR+probe round-trip to a few milliseconds. The health
// checks still run on every background revalidation, so the page stays at most
// one minute stale.
// The [variant] segment is pre-rendered, and its ISR copy kept showing a
// day-old check; render per request instead. The probes are a few indexed
// reads, cheap enough for a page this rarely opened.
export const dynamic = 'force-dynamic'

// Static fa copy (messages/fa.json `status`) — inlined because reading
// cookies()/headers() via next-intl would force dynamic rendering.
const STATUS_COPY = {
        title: 'وضعیت سامانه',
        subtitle: 'سلامت لحظه‌ای پلتفرم ویجنت',
        operational: 'همهٔ سرویس‌ها عملیاتی هستند',
        degraded: 'اختلال جزئی',
        down: 'اختلال گسترده',
        lastChecked: 'آخرین بررسی',
        database: 'پایگاه داده',
        redis: 'کش و صف (Redis)',
        ms: 'میلی‌ثانیه',
        unreachable: 'در دسترس نیست',
        healthyServices: 'سرویس‌های سالم',
        averageResponse: 'میانگین پاسخ',
        infraTitle: 'زیرساخت‌های ویجنت',
        infraSubtitle: 'بررسی زنده اتصال و زمان پاسخ هر سرویس',
        servicesTitle: 'سرویس‌هایی که مشتری‌های شما به آن وصل‌اند',
        servicesSubtitle: 'از آخرین کار واقعی هر سرویس روی ویجنت',
        ai: 'پاسخ هوش مصنوعی',
        instagram: 'اینستاگرام (Meta)',
        telegram: 'تلگرام',
        bale: 'بله',
        rubika: 'روبیکا',
        sms: 'پیامک بانکی درگاه',
} as const

const EN_STATUS_COPY: Record<keyof typeof STATUS_COPY, string> = {
        title: 'System status', subtitle: 'Live health of the Vigent platform',
        operational: 'All systems operational', degraded: 'Partial outage', down: 'Major outage',
        lastChecked: 'Last checked', database: 'Database', redis: 'Cache and queue (Redis)',
        ms: 'ms', unreachable: 'Unreachable', healthyServices: 'Healthy services', averageResponse: 'Average response',
        infraTitle: 'Vigent infrastructure', infraSubtitle: 'Live connectivity and response time',
        servicesTitle: 'Connected services', servicesSubtitle: 'Based on recent activity on Vigent',
        ai: 'AI replies', instagram: 'Instagram (Meta)', telegram: 'Telegram', bale: 'Bale', rubika: 'Rubika', sms: 'Payment SMS',
}

const SERVICE_STATE: Record<ServiceCheck['state'], string> = {
        ok: 'عادی',
        degraded: 'اختلال در سرویس‌دهنده',
        idle: 'بدون فعالیت اخیر',
}
const EN_SERVICE_STATE: Record<ServiceCheck['state'], string> = { ok: 'Operational', degraded: 'Provider disruption', idle: 'No recent activity' }

const HEART_TRACE = 'M0 20 H130 L142 20 L150 8 L160 33 L170 4 L180 27 L188 20 H270 L278 20 L284 13 L290 26 L296 20 H400'
const FLAT_TRACE = 'M0 20 H400'

const META: Record<HealthReport['status'], { color: string; Icon: typeof CheckCircle2; tone: string }> = {
        operational: { color: 'var(--success)', Icon: CheckCircle2, tone: 'border-emerald-600/20 bg-emerald-50 text-emerald-800' },
        degraded: { color: 'var(--warning)', Icon: AlertTriangle, tone: 'border-amber-600/25 bg-amber-50 text-amber-900' },
        down: { color: 'var(--danger)', Icon: XCircle, tone: 'border-red-600/20 bg-red-50 text-red-800' },
}

export async function generateMetadata({ params }: { params: SiteParams }) {
        const { locale } = await enterSite(params)
        const t = locale === 'fa' ? STATUS_COPY : EN_STATUS_COPY
        return { title: t.title, description: t.subtitle, alternates: siteAlternates(locale, '/status') }
}

export default async function StatusPage({ params }: { params: SiteParams }) {
        const { locale } = await enterSite(params)
        const t = locale === 'fa' ? STATUS_COPY : EN_STATUS_COPY
        const format = locale === 'fa' ? 'fa-IR' : 'en-US'
        const [report, services] = await Promise.all([runHealthChecks(), runServiceChecks()])
        const { color, Icon, tone } = META[report.status]
        const healthy = report.checks.filter((check) => check.ok).length
        const averageLatency = Math.round(report.checks.reduce((sum, check) => sum + check.latencyMs, 0) / Math.max(report.checks.length, 1))
        const checkedAt = formatDateTime(new Date(report.checkedAt), locale)

        return (
                <div className="marketing-page-shell min-h-screen px-3 pb-20 pt-24 sm:px-5 sm:pt-28">
                        <div className="mx-auto max-w-[1200px]">
                                <header className="marketing-page-hero px-1 pb-10 pt-2 sm:px-2 sm:pb-12 sm:pt-4">
                                        <div className="relative z-10 grid gap-8 lg:grid-cols-[1fr_auto] lg:items-end">
                                                <div>
                                                <MarketingHeroPill><span className="inline-flex items-center gap-2"><Activity className="h-3.5 w-3.5" />{locale === 'fa' ? 'وضعیت سرویس‌ها' : 'Service status'}</span></MarketingHeroPill>
                                                        <h1 className="mt-5 text-[clamp(1.75rem,7.6vw,2.25rem)] font-bold tracking-[-0.04em] sm:text-5xl rtl:tracking-normal">{t.title}</h1>
                                                        <p className="mt-4 max-w-2xl text-[15px] leading-8 text-vg-sub">{t.subtitle}</p>
                                                        {/* A live trace: the pulse runs while services answer; a
                                                            full outage shows a flat line instead of a heartbeat. */}
                                                        <svg aria-hidden viewBox="0 0 400 40" fill="none" className="vg-anim mt-6 h-8 w-full max-w-md">
                                                                <path d={report.status === 'down' ? FLAT_TRACE : HEART_TRACE} stroke="rgba(17,17,17,0.12)" strokeWidth="1.5" strokeLinejoin="round" />
                                                                {report.status !== 'down' ? <path className="vg-beat" d={HEART_TRACE} pathLength={400} style={{ stroke: color }} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /> : null}
                                                        </svg>
                                                </div>
                                                <div className={`inline-flex min-h-12 items-center gap-3 self-start rounded-full border px-5 text-sm font-medium lg:self-auto ${tone}`}>
                                                        <span className="relative inline-flex">
                                                                {report.status !== 'down' ? <span aria-hidden className="vg-ring absolute -inset-1 rounded-full border border-current" /> : null}
                                                                <Icon className="relative h-5 w-5" />
                                                        </span>
                                                        {t[report.status]}
                                                </div>
                                        </div>
                                </header>

                                <section className="relative z-10 mt-6 grid grid-cols-3 gap-2 sm:mt-8 sm:gap-3">
                                        <Metric icon={Server} label={t.healthyServices} value={`${healthy.toLocaleString(format)} ${locale === 'fa' ? 'از' : 'of'} ${report.checks.length.toLocaleString(format)}`} />
                                        <Metric icon={Activity} label={t.averageResponse} value={`${averageLatency.toLocaleString(format)} ${t.ms}`} />
                                        <Metric icon={Clock3} label={t.lastChecked} value={checkedAt} small />
                                </section>

                                <section className="mt-10 overflow-hidden rounded-sheet border border-black/[0.08] bg-white shadow-[var(--elev-2)]">
                                        <div className="flex items-center justify-between border-b border-black/[0.07] px-5 py-4 sm:px-6">
                                                <div>
                                                        <h2 className="text-sm font-bold text-black">{t.infraTitle}</h2>
                                                        <p className="mt-1 text-xs text-black/45">{t.infraSubtitle}</p>
                                                </div>
                                                <span className="h-2.5 w-2.5 rounded-full" style={{ background: color, boxShadow: `0 0 0 6px color-mix(in srgb, ${color} 12%, transparent)` }} />
                                        </div>
                                        <div className="grid md:grid-cols-2">
                                                {report.checks.map((check, index) => (
                                                        <div key={check.name} className={`flex min-h-20 items-center justify-between gap-4 px-5 py-4 sm:px-6 ${index % 2 === 0 ? 'md:border-e md:border-black/[0.07]' : ''} ${index < report.checks.length - 1 ? 'border-b border-black/[0.07]' : ''} ${index >= report.checks.length - 2 ? 'md:border-b-0' : ''}`}>
                                                                <div className="flex min-w-0 items-center gap-3">
                                                                        <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl ${check.ok ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-700'}`}>
                                                                                {check.ok ? <CheckCircle2 className="h-4 w-4" /> : <XCircle className="h-4 w-4" />}
                                                                        </span>
                                                                        <span className="truncate text-sm font-medium text-black">{t[check.name as keyof typeof STATUS_COPY] ?? check.name}</span>
                                                                </div>
                                                                <span className="shrink-0 rounded-full bg-black/[0.035] px-3 py-1.5 font-mono text-xs text-black/50">
                                                                        {check.ok ? `${check.latencyMs.toLocaleString(format)} ${t.ms}` : t.unreachable}
                                                                </span>
                                                        </div>
                                                ))}
                                        </div>
                                </section>

                                <ServicesSection services={services} locale={locale} />
                        </div>
                </div>
        )
}

function ago(iso: string | null): string {
        if (!iso) return '—'
        const minutes = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60_000))
        if (minutes < 1) return 'همین الان'
        if (minutes < 60) return `${minutes.toLocaleString('fa-IR')} دقیقه پیش`
        const hours = Math.round(minutes / 60)
        if (hours < 48) return `${hours.toLocaleString('fa-IR')} ساعت پیش`
        return `${Math.round(hours / 24).toLocaleString('fa-IR')} روز پیش`
}

function ServicesSection({ services, locale }: { services: ServiceCheck[]; locale: Locale }) {
        const t = locale === 'fa' ? STATUS_COPY : EN_STATUS_COPY
        const states = locale === 'fa' ? SERVICE_STATE : EN_SERVICE_STATE
        return (
                <section className="mt-6 overflow-hidden rounded-sheet border border-black/[0.08] bg-white shadow-[var(--elev-2)]">
                        <div className="border-b border-black/[0.07] px-5 py-4 sm:px-6">
                                <h2 className="text-sm font-bold text-black">{t.servicesTitle}</h2>
                                <p className="mt-1 text-xs text-black/45">{t.servicesSubtitle}</p>
                        </div>
                        <ul className="grid md:grid-cols-2">
                                {services.map((service) => (
                                        <li key={service.name} className="flex min-h-16 items-center justify-between gap-4 border-b border-black/[0.07] px-5 py-3.5 sm:px-6">
                                                <span className="flex min-w-0 items-center gap-3">
                                                        <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${service.state === 'ok' ? 'bg-emerald-500' : service.state === 'degraded' ? 'bg-amber-500' : 'bg-black/20'}`} aria-hidden />
                                                        <span className="truncate text-sm font-medium text-black">{t[service.name]}</span>
                                                </span>
                                                <span className="shrink-0 text-end text-xs text-black/50">
                                                        <span className={service.state === 'degraded' ? 'font-bold text-amber-700' : ''}>{states[service.state]}</span>
                                                        <span className="block">{locale === 'fa' ? ago(service.lastActivityAt) : service.lastActivityAt ? (relativeTime(service.lastActivityAt, locale) || '—') : '—'}</span>
                                                </span>
                                        </li>
                                ))}
                        </ul>
                </section>
        )
}

function Metric({ icon: Icon, label, value, small = false }: { icon: typeof Activity; label: string; value: string; small?: boolean }) {
        return (
                // Phones: three figures share one row (no icon tile), so the list of
                // services they summarise is still on the first screen.
                <div className="spatial-surface flex items-center gap-4 rounded-card p-3 max-sm:flex-col max-sm:items-start max-sm:justify-center sm:min-h-28 sm:p-5">
                        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-black text-white max-sm:hidden"><Icon className="h-4 w-4" /></span>
                <div className="min-w-0 max-sm:w-full"><p className="text-xs leading-5 text-black/45">{label}</p><p className={`mt-1 font-semibold text-black ${small ? 'text-xs leading-5 sm:truncate' : 'text-[15px] tabular-nums sm:text-lg'}`}>{value}</p></div>
                </div>
        )
}
