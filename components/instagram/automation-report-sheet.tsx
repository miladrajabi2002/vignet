'use client'

import Link from 'next/link'
import { useEffect, useState, type ReactNode } from 'react'
import { useLocale } from 'next-intl'
import {
  AlertTriangle,
  CalendarCheck2,
  ChevronLeft,
  ChevronRight,
  GraduationCap,
  Lightbulb,
  MessagesSquare,
  Send,
  ShoppingBag,
  TrendingUp,
  Users,
  type LucideIcon,
} from '@/components/ui/icons'
import { AnimatePresence } from 'framer-motion'
import { SideSheet } from '@/components/ui/side-sheet'
import { Skeleton as Shimmer } from '@/components/ui/skeleton'
import type { Automation, AutomationType } from '@/components/instagram/types'
import type { AutomationReport } from '@/lib/instagram/automation-report'
import type { AutomationReportDetail, AutomationReportPerson } from '@/lib/instagram/automation-report-detail'
import { cn } from '@/lib/utils'

/**
 * One scenario's report, opened from its card: how many people set it off
 * and the trend against the 30 days before, people per day, the funnel
 * (set it off → got the answer → kept talking → ordered / booked / enrolled),
 * the follow gate, a few tips read from those figures, the busiest hours,
 * what people wrote most, and the latest people with a link to each chat.
 *
 * The totals are already on the page (`report`); the rest is fetched when the
 * sheet opens.
 */
export function AutomationReportSheet({
  agentId,
  automation,
  report,
  onClose,
}: {
  agentId: string
  automation: Automation | null
  report?: AutomationReport
  onClose: () => void
}) {
  const locale = useLocale()
  const fa = locale !== 'en'
  // Keep the last scenario while the sheet animates out.
  const [shown, setShown] = useState<{ automation: Automation; report?: AutomationReport } | null>(null)
  if (automation && (shown?.automation !== automation || shown.report !== report)) {
    setShown({ automation, report })
  }

  const [details, setDetails] = useState<Record<string, AutomationReportDetail | 'error'>>({})
  const id = automation?.id
  useEffect(() => {
    if (!id || details[id]) return
    const controller = new AbortController()
    fetch(`/api/agents/${agentId}/instagram/automations/${id}/report`, { signal: controller.signal })
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error('REPORT_FAILED'))))
      .then((data: { detail: AutomationReportDetail }) => setDetails((all) => ({ ...all, [id]: data.detail })))
      .catch((error: unknown) => {
        if ((error as { name?: string })?.name === 'AbortError') return
        setDetails((all) => ({ ...all, [id]: 'error' }))
      })
    return () => controller.abort()
  }, [agentId, id, details])

  const current = shown?.automation
  const detail = current ? details[current.id] : undefined

  // Desktop: the edge drawer every other detail opens in; phones: the page sheet.
  return (
    <AnimatePresence>
      {automation && current && (
        <SideSheet
          key="automation-report"
          title={current.name}
          subtitle={fa ? 'آمار و گزارش ۳۰ روز گذشته' : 'Stats and report, last 30 days'}
          closeLabel={fa ? 'بستن' : 'Close'}
          onClose={onClose}
          className="md:w-[min(34rem,calc(100vw-1.5rem))]"
          icon={<span aria-hidden className="pageh-tile !m-0"><TrendingUp /></span>}
        >
          <ReportBody
            fa={fa}
            type={current.type}
            createdAt={current.createdAt}
            report={shown?.report}
            detail={detail === 'error' ? null : detail}
            failed={detail === 'error'}
            onRetry={() => setDetails((all) => {
              const rest = { ...all }
              delete rest[current.id]
              return rest
            })}
          />
        </SideSheet>
      )}
    </AnimatePresence>
  )
}

// ── Formatting ─────────────────────────────────────────────────────────

function fmt(value: number, fa: boolean) {
  return value.toLocaleString(fa ? 'fa-IR' : 'en-US')
}

function percent(part: number, whole: number) {
  return whole > 0 ? Math.round((part / whole) * 100) : 0
}

function pctLabel(value: number, fa: boolean) {
  return fa ? `${fmt(value, fa)}٪` : `${value}%`
}

function dayLabel(date: string, fa: boolean) {
  const at = new Date(`${date}T12:00:00Z`)
  return new Intl.DateTimeFormat(fa ? 'fa-IR' : 'en-US', { day: 'numeric', month: 'short', timeZone: 'Asia/Tehran' }).format(at)
}

function relative(iso: string, fa: boolean) {
  const diff = (new Date(iso).getTime() - Date.now()) / 1000
  const rtf = new Intl.RelativeTimeFormat(fa ? 'fa' : 'en', { numeric: 'auto' })
  const abs = Math.abs(diff)
  if (abs < 60) return fa ? 'همین الان' : 'just now'
  if (abs < 3600) return rtf.format(Math.round(diff / 60), 'minute')
  if (abs < 86_400) return rtf.format(Math.round(diff / 3600), 'hour')
  return rtf.format(Math.round(diff / 86_400), 'day')
}

function hourRange(hour: number, fa: boolean) {
  const next = (hour + 1) % 24
  return fa ? `${fmt(hour, fa)} تا ${fmt(next, fa)}` : `${hour}:00–${next}:00`
}

function triggeredLabel(type: AutomationType, fa: boolean) {
  if (type === 'COMMENT') return fa ? 'نفر کامنت گذاشتند' : 'people commented'
  if (type === 'STORY') return fa ? 'نفر به استوری واکنش دادند' : 'people reacted to a story'
  return fa ? 'نفر پیام دادند' : 'people messaged'
}

// ── Body ───────────────────────────────────────────────────────────────

function ReportBody({
  fa,
  type,
  createdAt,
  report,
  detail,
  failed,
  onRetry,
}: {
  fa: boolean
  type: AutomationType
  createdAt: string
  report?: AutomationReport
  detail?: AutomationReportDetail | null
  failed: boolean
  onRetry: () => void
}) {
  const r = report
  const people = r?.people ?? 0
  // Read once when the sheet opens, not on every render.
  const [openedAt] = useState(() => Date.now())

  if (!r || r.runs === 0) {
    return (
      <div className="space-y-4 pb-2">
        <div className="rounded-card border border-dashed border-[var(--border-default)] px-5 py-8 text-center">
          <span className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-[var(--bg-muted)] text-[var(--text-muted)]">
            <TrendingUp className="h-6 w-6" aria-hidden="true" />
          </span>
          <p className="mt-3 text-[15px] font-bold text-[var(--text-primary)]">{fa ? 'هنوز کسی این سناریو را اجرا نکرده' : 'Nobody has set this scenario off yet'}</p>
          <p className="mx-auto mt-1.5 max-w-sm text-[13px] leading-6 text-[var(--text-muted)]">
            {fa
              ? 'وقتی اولین نفر کلمهٔ کلیدی را بفرستد، آمار و گفتگوها همین‌جا نشان داده می‌شود.'
              : 'Once the first person sends a keyword, the figures and conversations show up here.'}
          </p>
        </div>
        <Tips tips={emptyTips(type, fa)} fa={fa} />
      </div>
    )
  }

  const reached = r.reached || people
  const results = r.orders + r.bookings + r.enrollments
  // A trend needs a full 30 days before this window; a younger scenario
  // would show a huge rise from a half-empty month.
  const oldEnough = openedAt - new Date(createdAt).getTime() >= 60 * 86_400_000
  const trend = oldEnough && detail && detail.previousPeople > 0 ? Math.round(((people - detail.previousPeople) / detail.previousPeople) * 100) : null
  const hoursSample = detail ? detail.hours.reduce((sum, value) => sum + value, 0) : 0

  const funnel: { key: string; label: string; value: number; Icon: LucideIcon; tone: string }[] = [
    { key: 'people', label: triggeredLabel(type, fa), value: people, Icon: Users, tone: 'bg-[var(--text-primary)]' },
    { key: 'reached', label: fa ? 'جواب سناریو را گرفتند' : 'got the answer', value: reached, Icon: Send, tone: 'bg-[rgba(var(--ink-rgb),0.7)]' },
    { key: 'engaged', label: fa ? 'گفتگو را ادامه دادند' : 'kept talking', value: r.engaged, Icon: MessagesSquare, tone: 'bg-zinc-500' },
    ...(r.orders ? [{ key: 'orders', label: fa ? 'سفارش دادند' : 'ordered', value: r.orders, Icon: ShoppingBag, tone: 'bg-emerald-500' }] : []),
    ...(r.bookings ? [{ key: 'bookings', label: fa ? 'نوبت گرفتند' : 'booked', value: r.bookings, Icon: CalendarCheck2, tone: 'bg-emerald-500' }] : []),
    ...(r.enrollments ? [{ key: 'enrollments', label: fa ? 'ثبت‌نام کردند' : 'enrolled', value: r.enrollments, Icon: GraduationCap, tone: 'bg-emerald-500' }] : []),
  ]

  return (
    <div className="space-y-5 pb-2">
      {/* Headline: people, the trend, and three small figures. */}
      <section className="rounded-card bg-[linear-gradient(150deg,var(--bg-muted),transparent_70%)] p-4 ring-1 ring-[var(--border-subtle)]">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-[13px] text-[var(--text-muted)]">{fa ? '۳۰ روز گذشته' : 'Last 30 days'}</p>
            <p className="mt-0.5 flex items-baseline gap-2">
              <span className="text-[36px] font-black leading-none tracking-tight tabular-nums text-[var(--text-primary)]">{fmt(people, fa)}</span>
              <span className="text-[13px] font-medium text-[var(--text-secondary)]">{triggeredLabel(type, fa)}</span>
            </p>
          </div>
          {trend !== null && (
            <span
              className={cn(
                'inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[12px] font-bold tabular-nums',
                trend >= 0 ? 'bg-emerald-500/10 text-emerald-700' : 'bg-rose-500/10 text-rose-700',
              )}
              title={fa ? 'نسبت به ۳۰ روز قبل' : 'Against the 30 days before'}
            >
              <TrendingUp className={cn('h-3.5 w-3.5', trend < 0 && '-scale-y-100')} aria-hidden="true" />
              {trend >= 0 ? '+' : '−'}{pctLabel(Math.abs(trend), fa)}
              <span className="font-medium opacity-80">{fa ? 'نسبت به ماه قبل' : 'vs. prior 30 days'}</span>
            </span>
          )}
        </div>
        <dl className="mt-4 grid grid-cols-3 gap-2">
          <MiniStat label={fa ? 'ادامهٔ گفتگو' : 'Kept talking'} value={pctLabel(percent(r.engaged, people), fa)} />
          <MiniStat label={fa ? 'نتیجه (خرید/نوبت)' : 'Results'} value={fmt(results, fa)} />
          <MiniStat
            label={fa ? 'آخرین اجرا' : 'Last run'}
            value={r.lastRunAt ? relative(r.lastRunAt, fa) : '—'}
          />
        </dl>
      </section>

      {/* People per day. */}
      <Section title={fa ? 'روند روزانه' : 'Day by day'} hint={fa ? 'تعداد افراد در هر روز' : 'People per day'}>
        {detail ? <DailyBars days={detail.days} fa={fa} /> : <Skeleton className="h-36" failed={failed} onRetry={onRetry} fa={fa} />}
      </Section>

      {/* The funnel. */}
      <Section title={fa ? 'از اولین پیام تا نتیجه' : 'From first message to result'}>
        <ol className="space-y-2.5">
          {funnel.map(({ key, label, value, Icon, tone }) => {
            const share = percent(value, people)
            return (
              <li key={key}>
                <div className="flex items-center justify-between gap-3 text-[13px]">
                  <span className="flex min-w-0 items-center gap-2 text-[var(--text-secondary)]">
                    <Icon className="h-4 w-4 shrink-0 text-[var(--text-muted)]" aria-hidden="true" />
                    <span className="truncate">{label}</span>
                  </span>
                  <span className="shrink-0 tabular-nums">
                    <b className="font-bold text-[var(--text-primary)]">{fmt(value, fa)}</b>
                    {key !== 'people' && <span className="ms-1.5 text-[12px] text-[var(--text-muted)]">{pctLabel(share, fa)}</span>}
                  </span>
                </div>
                <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-[var(--bg-muted)]" aria-hidden="true">
                  <div className={cn('h-full rounded-full transition-[width] duration-sheet', tone)} style={{ width: `${Math.max(value > 0 ? 3 : 0, share)}%` }} />
                </div>
              </li>
            )
          })}
        </ol>
      </Section>

      {/* The follow gate. */}
      {r.gated > 0 && (
        <Section title={fa ? 'شرط فالو' : 'Follow gate'}>
          <div className="flex items-center gap-4">
            <Ring value={percent(r.followConfirmed, r.gated)} label={pctLabel(percent(r.followConfirmed, r.gated), fa)} />
            <p className="text-[13px] leading-6 text-[var(--text-secondary)]">
              {fa
                ? <>از <b className="text-[var(--text-primary)]">{fmt(r.gated, fa)}</b> نفری که شرط فالو برایشان فرستاده شد، <b className="text-[var(--text-primary)]">{fmt(r.followConfirmed, fa)}</b> نفر فالو را تأیید کردند و هدیه را گرفتند.</>
                : <>Of <b className="text-[var(--text-primary)]">{r.gated}</b> people asked to follow first, <b className="text-[var(--text-primary)]">{r.followConfirmed}</b> confirmed and got the reward.</>}
            </p>
          </div>
        </Section>
      )}

      {/* What to do about it. */}
      <Tips tips={buildTips({ type, report: r, detail, hoursSample, oldEnough, fa })} fa={fa} />

      {/* Busiest hours. */}
      {detail && hoursSample >= 10 && (
        <Section title={fa ? 'ساعت‌های شلوغ' : 'Busiest hours'} hint={fa ? 'به وقت تهران' : 'Tehran time'}>
          <HourStrip hours={detail.hours} fa={fa} />
        </Section>
      )}

      {/* What people wrote. */}
      {detail && detail.phrases.length > 0 && (
        <Section title={fa ? 'بعد از جواب چه نوشتند؟' : 'What people wrote next'} hint={fa ? 'اولین پیام هر نفر بعد از جواب سناریو' : 'Each person’s first message after the answer'}>
          <ul className="flex flex-wrap gap-2">
            {detail.phrases.map((phrase) => (
              <li key={phrase.text} className="inline-flex max-w-full items-center gap-2 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-elevated)] py-1 pe-1 ps-3 text-[13px] text-[var(--text-primary)]">
                <span className="truncate">«{phrase.text}»</span>
                <span className="rounded-full bg-[var(--bg-muted)] px-2 py-0.5 text-[12px] font-bold tabular-nums text-[var(--text-secondary)]">×{fmt(phrase.count, fa)}</span>
              </li>
            ))}
          </ul>
        </Section>
      )}

      {/* The latest people. */}
      <Section title={fa ? 'آخرین گفتگوها' : 'Latest conversations'}>
        {detail ? (
          detail.recent.length ? (
            <ul className="-mx-1 divide-y divide-[var(--border-subtle)]">
              {detail.recent.map((person) => <PersonRow key={person.id} person={person} fa={fa} />)}
            </ul>
          ) : (
            <p className="text-[13px] text-[var(--text-muted)]">{fa ? 'گفتگویی ثبت نشده است.' : 'No conversations recorded.'}</p>
          )
        ) : (
          <Skeleton className="h-40" failed={failed} onRetry={onRetry} fa={fa} />
        )}
      </Section>
    </div>
  )
}

// ── Pieces ─────────────────────────────────────────────────────────────

function Section({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <section>
      <div className="mb-2.5 flex items-baseline justify-between gap-2">
        <h3 className="text-[15px] font-bold text-[var(--text-primary)]">{title}</h3>
        {hint && <span className="text-[12px] text-[var(--text-muted)]">{hint}</span>}
      </div>
      {children}
    </section>
  )
}

function MiniStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0 rounded-xl bg-[var(--bg-elevated)] px-3 py-2 ring-1 ring-[var(--border-subtle)]">
      <dt className="truncate text-[12px] text-[var(--text-muted)]">{label}</dt>
      <dd className="mt-0.5 truncate text-[15px] font-bold tabular-nums text-[var(--text-primary)]">{value}</dd>
    </div>
  )
}

function Skeleton({ className, failed, onRetry, fa }: { className: string; failed: boolean; onRetry: () => void; fa: boolean }) {
  if (failed) {
    return (
      <div className={cn('grid place-items-center rounded-xl bg-[var(--bg-muted)] text-center', className)}>
        <div>
          <p className="text-[13px] text-[var(--text-secondary)]">{fa ? 'گزارش بارگذاری نشد.' : 'The report did not load.'}</p>
          <button type="button" onClick={onRetry} className="mt-1 text-[13px] font-bold text-[var(--text-primary)] underline underline-offset-4">
            {fa ? 'دوباره' : 'Try again'}
          </button>
        </div>
      </div>
    )
  }
  return (
    <div role="status" aria-busy="true" aria-label={fa ? 'در حال بارگذاری' : 'Loading'} className={className}>
      <Shimmer className="h-full w-full rounded-xl" />
    </div>
  )
}

function DailyBars({ days, fa }: { days: AutomationReportDetail['days']; fa: boolean }) {
  const max = Math.max(1, ...days.map((day) => day.people))
  const peak = days.reduce((best, day) => (day.people > best.people ? day : best), days[0])
  // Tapped (phones) or hovered (desktop) day; the readout says its figure.
  const [picked, setPicked] = useState<string | null>(null)
  const focus = days.find((day) => day.date === picked) ?? null
  const summary = fa
    ? `در ۳۰ روز گذشته؛ پرکارترین روز ${dayLabel(peak.date, fa)} با ${fmt(peak.people, fa)} نفر.`
    : `Last 30 days; busiest day ${dayLabel(peak.date, fa)} with ${peak.people} people.`
  return (
    <figure>
      {/* Time runs left to right in both languages, like every chart. */}
      <div dir="ltr" role="img" aria-label={summary} className="flex h-32 items-end gap-[3px]">
        {days.map((day, index) => {
          const height = day.people ? Math.max(6, (day.people / max) * 100) : 2
          const last = index === days.length - 1
          return (
            <button
              key={day.date}
              type="button"
              tabIndex={-1}
              aria-hidden="true"
              onClick={() => setPicked((value) => (value === day.date ? null : day.date))}
              onPointerEnter={(event) => { if (event.pointerType === 'mouse') setPicked(day.date) }}
              onPointerLeave={(event) => { if (event.pointerType === 'mouse') setPicked(null) }}
              className="flex h-full min-w-0 flex-1 items-end"
            >
              <span
                className={cn(
                  'block w-full rounded-t-[4px] transition-colors',
                  day.people === 0
                    ? 'bg-[var(--bg-muted)]'
                    : picked === day.date || (!picked && (last || day === peak))
                      ? 'bg-[var(--text-primary)]'
                      : 'bg-[rgba(var(--ink-rgb),0.3)]',
                )}
                style={{ height: `${height}%` }}
              />
            </button>
          )
        })}
      </div>
      <figcaption dir="ltr" className="mt-1.5 flex items-center justify-between gap-2 text-[12px] text-[var(--text-muted)]">
        <span>{dayLabel(days[0].date, fa)}</span>
        <span dir={fa ? 'rtl' : 'ltr'} aria-live="polite" className="font-medium tabular-nums text-[var(--text-secondary)]">
          {focus
            ? `${dayLabel(focus.date, fa)}: ${fmt(focus.people, fa)} ${fa ? 'نفر' : 'people'}`
            : peak.people > 0
              ? (fa ? `پرکارترین روز: ${dayLabel(peak.date, fa)}` : `Busiest: ${dayLabel(peak.date, fa)}`)
              : null}
        </span>
        <span>{fa ? 'امروز' : 'Today'}</span>
      </figcaption>
    </figure>
  )
}

function HourStrip({ hours, fa }: { hours: number[]; fa: boolean }) {
  const max = Math.max(1, ...hours)
  const peak = hours.indexOf(Math.max(...hours))
  return (
    <div>
      <div dir="ltr" className="grid grid-cols-[repeat(24,minmax(0,1fr))] gap-[3px]" role="img" aria-label={fa ? `بیشترین فعالیت ساعت ${hourRange(peak, fa)}` : `Busiest ${hourRange(peak, fa)}`}>
        {hours.map((value, hour) => (
          <span
            key={hour}
            title={`${hourRange(hour, fa)} · ${fmt(value, fa)}`}
            className={cn('h-7 rounded-[5px]', hour === peak ? 'ring-2 ring-[var(--text-primary)] ring-offset-1 ring-offset-[var(--bg-elevated)]' : '')}
            style={{ background: value ? `color-mix(in srgb, var(--text-primary) ${Math.round(12 + (value / max) * 78)}%, transparent)` : 'var(--bg-muted)' }}
          />
        ))}
      </div>
      <div dir="ltr" className="mt-1.5 flex justify-between text-[12px] tabular-nums text-[var(--text-muted)]">
        {[0, 6, 12, 18, 23].map((hour) => <span key={hour}>{fmt(hour, fa)}</span>)}
      </div>
      <p className="mt-2 text-[13px] text-[var(--text-secondary)]">
        {fa ? <>شلوغ‌ترین ساعت: <b className="text-[var(--text-primary)]">{hourRange(peak, fa)}</b> با {fmt(hours[peak], fa)} نفر</> : <>Busiest: <b className="text-[var(--text-primary)]">{hourRange(peak, fa)}</b>, {hours[peak]} people</>}
      </p>
    </div>
  )
}

function Ring({ value, label }: { value: number; label: string }) {
  const r = 26
  const c = 2 * Math.PI * r
  return (
    <span className="relative grid h-16 w-16 shrink-0 place-items-center">
      <svg viewBox="0 0 64 64" className="absolute inset-0 -rotate-90" aria-hidden="true">
        <circle cx="32" cy="32" r={r} fill="none" stroke="var(--bg-muted)" strokeWidth="7" />
        <circle cx="32" cy="32" r={r} fill="none" stroke="currentColor" strokeWidth="7" strokeLinecap="round" strokeDasharray={`${(value / 100) * c} ${c}`} className="text-emerald-500" />
      </svg>
      <span className="text-[13px] font-black tabular-nums text-[var(--text-primary)]">{label}</span>
    </span>
  )
}

const OUTCOME: Record<AutomationReportPerson['outcome'], { fa: string; en: string; tone: string }> = {
  SENT: { fa: 'جواب گرفت', en: 'Answered', tone: 'bg-[var(--bg-muted)] text-[var(--text-secondary)]' },
  GATED: { fa: 'منتظر فالو', en: 'Asked to follow', tone: 'bg-amber-500/10 text-amber-700' },
  FOLLOW_CONFIRMED: { fa: 'فالو کرد', en: 'Followed', tone: 'bg-emerald-500/10 text-emerald-700' },
  FAILED: { fa: 'ارسال نشد', en: 'Failed', tone: 'bg-rose-500/10 text-rose-700' },
}

function PersonRow({ person, fa }: { person: AutomationReportPerson; fa: boolean }) {
  const outcome = OUTCOME[person.outcome]
  const name = person.username ? `@${person.username.replace(/^@/, '')}` : (fa ? 'کاربر اینستاگرام' : 'Instagram user')
  const Chevron = fa ? ChevronLeft : ChevronRight
  const body = (
    <>
      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-[linear-gradient(45deg,#f58529,#dd2a7b,#8134af)] text-[13px] font-bold uppercase text-white" aria-hidden="true">
        {(person.username ?? '?').replace(/^@/, '').slice(0, 1) || '?'}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2">
          <bdi dir="ltr" className="truncate text-[13px] font-bold text-[var(--text-primary)]">{name}</bdi>
          <span className="shrink-0 text-[12px] text-[var(--text-muted)]">{relative(person.at, fa)}</span>
        </span>
        {person.said && (
          <span className="mt-0.5 block truncate text-[12px] text-[var(--text-muted)]">
            {fa ? 'نوشت: ' : 'Wrote: '}«{person.said}»
          </span>
        )}
        {person.reply && (
          <span className="mt-1 block truncate rounded-lg bg-[var(--bg-muted)] px-2 py-1 text-[13px] text-[var(--text-primary)]">
            {fa ? 'بعد از جواب: ' : 'Then: '}«{person.reply}»
          </span>
        )}
        <span className="mt-1 flex flex-wrap gap-1.5">
          <span className={cn('rounded-full px-2 py-0.5 text-[12px] font-bold', outcome.tone)}>{fa ? outcome.fa : outcome.en}</span>
          {person.reply && (
            <span className="rounded-full bg-black/[0.05] px-2 py-0.5 text-[12px] font-bold text-[var(--text-primary)]">{fa ? 'ادامه داد' : 'Kept talking'}</span>
          )}
        </span>
      </span>
      {person.conversationId && <Chevron className="h-4 w-4 shrink-0 text-[var(--text-hint)]" aria-hidden="true" />}
    </>
  )
  return (
    <li>
      {person.conversationId ? (
        <Link href={`/conversations/${person.conversationId}`} className="flex items-center gap-3 rounded-xl px-1 py-2.5 transition-colors hover:bg-black/[0.03] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]">
          {body}
        </Link>
      ) : (
        <div className="flex items-center gap-3 px-1 py-2.5">{body}</div>
      )}
    </li>
  )
}

// ── Tips ───────────────────────────────────────────────────────────────

type Tip = { key: string; tone: 'good' | 'warn' | 'info'; text: string }

function Tips({ tips, fa }: { tips: Tip[]; fa: boolean }) {
  if (!tips.length) return null
  const icon = { good: TrendingUp, warn: AlertTriangle, info: Lightbulb }
  const tone = {
    good: 'bg-emerald-500/10 text-emerald-700',
    warn: 'bg-amber-500/15 text-amber-700',
    info: 'bg-black/[0.05] text-[var(--text-primary)]',
  }
  return (
    <Section title={fa ? 'نکته‌های کاربردی' : 'What to do next'}>
      <ul className="space-y-2">
        {tips.map((tip) => {
          const Icon = icon[tip.tone]
          return (
            <li key={tip.key} className="flex items-start gap-3 rounded-xl bg-[var(--bg-elevated)] p-3 ring-1 ring-[var(--border-subtle)]">
              <span className={cn('grid h-8 w-8 shrink-0 place-items-center rounded-xl', tone[tip.tone])}>
                <Icon className="h-4 w-4" aria-hidden="true" />
              </span>
              <p className="min-w-0 text-[13px] leading-6 text-[var(--text-primary)]">{tip.text}</p>
            </li>
          )
        })}
      </ul>
    </Section>
  )
}

function emptyTips(type: AutomationType, fa: boolean): Tip[] {
  return [
    {
      key: 'keywords',
      tone: 'info',
      text: fa
        ? 'کلمه‌های کلیدی را کوتاه و رایج بگذارید (مثل «قیمت» یا «لینک») و در کپشن یا استوری بگویید چه چیزی بفرستند.'
        : 'Keep keywords short and common (like “price” or “link”) and say in the caption or story what to send.',
    },
    ...(type === 'COMMENT'
      ? [{ key: 'post', tone: 'info' as const, text: fa ? 'اگر سناریو فقط روی پست‌های خاص است، مطمئن شوید پست درست انتخاب شده.' : 'If the scenario only runs on chosen posts, check the right post is picked.' }]
      : []),
  ]
}

function buildTips({ type, report: r, detail, hoursSample, oldEnough, fa }: {
  type: AutomationType
  report: AutomationReport
  detail?: AutomationReportDetail | null
  hoursSample: number
  oldEnough: boolean
  fa: boolean
}): Tip[] {
  const tips: Tip[] = []
  // Everyone who set it off: gated people can keep talking too, so the
  // share of people who got the answer could read above 100%.
  const base = r.people
  const engagedRate = percent(r.engaged, base)
  const results = r.orders + r.bookings + r.enrollments

  if (r.failed > 0) {
    tips.push({
      key: 'failed',
      tone: 'warn',
      text: fa
        ? `${fmt(r.failed, fa)} پیام ارسال نشد. اتصال پیج را بررسی کنید؛ اینستاگرام گاهی پیام‌های پشت‌سرهم یا لینک‌دار را رد می‌کند.`
        : `${r.failed} messages failed. Check the page connection; Instagram sometimes refuses rapid or link-heavy messages.`,
    })
  }
  if (r.gated >= 5 && percent(r.followConfirmed, r.gated) < 50) {
    tips.push({
      key: 'gate',
      tone: 'warn',
      text: fa
        ? `فقط ${pctLabel(percent(r.followConfirmed, r.gated), fa)} فالو را تأیید کردند. هدیه را در پیام شرط واضح‌تر بگویید و متن را کوتاه کنید.`
        : `Only ${percent(r.followConfirmed, r.gated)}% confirmed the follow. Name the reward clearly in the gate message and keep it short.`,
    })
  }
  if (base >= 10 && engagedRate < 20) {
    tips.push({
      key: 'engage-low',
      tone: 'warn',
      text: fa
        ? `فقط ${pctLabel(engagedRate, fa)} بعد از جواب ادامه دادند. آخر پیام یک سؤال یا دکمه بگذارید تا گفتگو ادامه پیدا کند.`
        : `Only ${engagedRate}% kept talking. End the reply with a question or a button to keep the chat going.`,
    })
  } else if (base >= 10 && engagedRate >= 45) {
    tips.push({
      key: 'engage-high',
      tone: 'good',
      text: fa
        ? `${pctLabel(engagedRate, fa)} گفتگو را ادامه دادند؛ این سناریو خوب جواب می‌دهد. همین الگو را برای پست‌ها یا استوری‌های دیگر هم بسازید.`
        : `${engagedRate}% kept talking — this one works. Reuse the pattern on other posts or stories.`,
    })
  }
  if (r.engaged >= 5 && results === 0) {
    tips.push({
      key: 'no-results',
      tone: 'info',
      text: fa
        ? 'گفتگوها هنوز به خرید یا نوبت نرسیده‌اند. کارت محصول یا لینک مستقیم خرید را به جواب اضافه کنید.'
        : 'Chats have not turned into orders or bookings yet. Add a product card or a direct buy link to the reply.',
    })
  } else if (results > 0) {
    tips.push({
      key: 'results',
      tone: 'good',
      text: fa
        ? `این سناریو ${fmt(results, fa)} نتیجه (خرید، نوبت یا ثبت‌نام) آورده؛ ${pctLabel(percent(results, base), fa)} از همهٔ کسانی که آن را اجرا کردند.`
        : `This scenario brought ${results} results (orders, bookings or sign-ups): ${percent(results, base)}% of everyone who set it off.`,
    })
  }
  if (detail && hoursSample >= 10) {
    const peak = detail.hours.indexOf(Math.max(...detail.hours))
    tips.push({
      key: 'hour',
      tone: 'info',
      text: type === 'DIRECT_MESSAGE'
        ? (fa ? `بیشترین پیام‌ها ساعت ${hourRange(peak, fa)} می‌رسد؛ اگر اپراتور دارید، آن ساعت در دسترس باشد.` : `Most messages arrive ${hourRange(peak, fa)}; have an operator around then.`)
        : (fa ? `بیشترین واکنش‌ها ساعت ${hourRange(peak, fa)} است؛ پست یا استوری بعدی را نزدیک همین ساعت منتشر کنید.` : `Most activity is ${hourRange(peak, fa)}; publish the next post or story close to then.`),
    })
  }
  if (oldEnough && detail && detail.previousPeople >= 5) {
    const change = Math.round(((r.people - detail.previousPeople) / detail.previousPeople) * 100)
    if (change <= -30) {
      tips.push({
        key: 'trend',
        tone: 'warn',
        text: fa
          ? `نسبت به ماه قبل ${pctLabel(Math.abs(change), fa)} کمتر اجرا شده. کلمهٔ کلیدی را دوباره در کپشن یا استوری یادآوری کنید.`
          : `Down ${Math.abs(change)}% on the month before. Remind people of the keyword in a caption or story.`,
      })
    }
  }
  return tips.slice(0, 4)
}

