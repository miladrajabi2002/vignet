'use client'

import { useId, type ReactNode } from 'react'
import Link from 'next/link'
import { ArrowDownLeft, ArrowLeft, ArrowUpLeft, CheckCircle2, CircleDot, Headset, MessagesSquare, type LucideIcon } from '@/components/ui/icons'
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { CHART_ACCENT, CHART_GREY, CHART_INK } from '@/components/admin/chart-palette'
import { Sparkline } from '@/components/admin/sparkline'
import { ChannelGlyph } from '@/components/crm/channel-badge'
import { channelName, dayLabel, nf, pct, type PreviewReport, type ReportPoint } from './model'

export function Panel({ title, subtitle, action, children }: {
  title: string
  subtitle?: string
  action?: ReactNode
  children: ReactNode
}) {
  return (
    <section className="vp-panel">
      <div className="vp-panel-head">
        <div><h2>{title}</h2>{subtitle && <p>{subtitle}</p>}</div>
        {action}
      </div>
      {children}
    </section>
  )
}

export interface Metric {
  label: string
  value: string
  note: string
  icon: LucideIcon
  spark?: number[]
  delta?: number | null
  featured?: boolean
}

export function reportMetrics(report: PreviewReport): Metric[] {
  return [
    { label: 'کل گفتگوها', value: nf(report.total), note: 'نسبت به دورهٔ قبل', icon: MessagesSquare, spark: report.points.map((row) => row.total), delta: report.delta, featured: true },
    { label: 'نرخ حل گفتگو', value: report.rate === null ? '—' : pct(report.rate), note: `${nf(report.resolved)} گفتگوی حل‌شده`, icon: CheckCircle2, spark: report.points.map((row) => row.total ? Math.round(row.resolved / row.total * 100) : 0) },
    { label: 'نیازمند رسیدگی', value: nf(report.handoff), note: 'سپرده‌شده به اپراتور', icon: Headset, spark: report.points.map((row) => row.handoff) },
    { label: 'گفتگوی باز', value: nf(report.open), note: 'در حال گفتگو یا پیگیری', icon: CircleDot, spark: report.points.map((row) => row.open) },
  ]
}

export function MetricGrid({ metrics }: { metrics: Metric[] }) {
  return (
    <div className="vp-metrics">
      {metrics.map(({ icon: Icon, label, value, note, spark, delta, featured }) => {
        const DeltaIcon = (delta ?? 0) < 0 ? ArrowDownLeft : ArrowUpLeft
        return (
          <section key={label} className="vp-metric" data-featured={featured || undefined}>
            <div className="vp-metric-head"><h2>{label}</h2><span className="vp-icon-tile"><Icon size={17} /></span></div>
            <div className="vp-metric-value"><bdi>{value}</bdi></div>
            <div className="vp-metric-foot">
              {delta !== undefined && delta !== null && (
                <span className="vp-delta" data-down={delta < 0 || undefined}>
                  {delta !== 0 && <DeltaIcon size={13} />}<bdi>{delta > 0 ? '+' : delta < 0 ? '−' : ''}{pct(Math.abs(delta))}</bdi>
                </span>
              )}
              <small>{delta === null ? 'مقایسه از دورهٔ بعد' : note}</small>
            </div>
            {spark && spark.some((value) => value > 0) && <div className="vp-metric-spark" aria-hidden="true"><Sparkline data={spark} color={featured ? CHART_ACCENT : CHART_GREY} fluid height={28} /></div>}
          </section>
        )
      })}
    </div>
  )
}

export function ArrowAction({ children, href, onClick }: { children: ReactNode; href?: string; onClick?: () => void }) {
  const content = <>{children}<ArrowLeft size={15} aria-hidden="true" /></>
  return href ? <Link className="vp-action" href={href}>{content}</Link> : <button type="button" className="vp-action" onClick={onClick}>{content}</button>
}

export function TrendPanel({ report, onDetail, href }: { report: PreviewReport; onDetail?: () => void; href?: string }) {
  const gradient = `vp-trend-${useId().replace(/[^a-z0-9]/gi, '')}`
  const hasData = report.total > 0 || report.previous > 0
  return (
    <Panel title="روند گفتگوها" subtitle="مقایسه با بازهٔ هم‌اندازهٔ قبل" action={<ArrowAction onClick={onDetail} href={href}>{href ? 'تحلیل‌ها' : 'جزئیات'}</ArrowAction>}>
      <div className="vp-legend" aria-hidden="true"><span><i />این دوره</span><span><i />دورهٔ قبل</span></div>
      <div className="vp-trend" dir="ltr">
        {hasData ? (
          <ResponsiveContainer width="100%" height="100%" minWidth={0} initialDimension={{ width: 400, height: 220 }}>
            <AreaChart accessibilityLayer data={report.points} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
              <defs><linearGradient id={gradient} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={CHART_ACCENT} stopOpacity={0.20} /><stop offset="100%" stopColor={CHART_ACCENT} stopOpacity={0.025} /></linearGradient></defs>
              <CartesianGrid vertical={false} stroke="var(--border-default)" strokeDasharray="3 4" />
              <XAxis dataKey="tick" tick={{ fill: 'var(--text-muted)', fontSize: 11 }} height={30} tickMargin={10} minTickGap={28} tickLine={false} axisLine={false} interval="preserveStartEnd" />
              <YAxis width={42} allowDecimals={false} tickCount={5} tickFormatter={nf} tick={{ fill: 'var(--text-muted)', fontSize: 11 }} tickLine={false} axisLine={false} />
              <Tooltip cursor={{ stroke: CHART_GREY, strokeDasharray: '3 4' }} isAnimationActive={false} content={({ active, payload }) => {
                const point = payload?.[0]?.payload as ReportPoint | undefined
                if (!active || !point) return null
                return <div className="vp-chart-tip" dir="rtl"><b>{point.day === point.end ? point.tick : `${point.tick} تا ${dayLabel(point.end)}`}</b><span>این دوره <strong>{nf(point.total)}</strong></span><span>دورهٔ قبل <strong>{nf(point.previous)}</strong></span></div>
              }} />
              <Area type="monotone" dataKey="previous" name="دورهٔ قبل" stroke={CHART_GREY} strokeDasharray="4 5" strokeWidth={1.5} fill="none" dot={false} isAnimationActive={false} />
              <Area type="monotone" dataKey="total" name="این دوره" stroke={CHART_ACCENT} strokeWidth={2} fill={`url(#${gradient})`} dot={false} activeDot={{ r: 4, fill: CHART_ACCENT, stroke: 'white', strokeWidth: 2 }} isAnimationActive={false} />
            </AreaChart>
          </ResponsiveContainer>
        ) : <p className="vp-empty" dir="rtl">در این بازه گفتگویی ثبت نشده است.</p>}
      </div>
    </Panel>
  )
}

export function ChannelsPanel({ report, onFilter }: { report: PreviewReport; onFilter: () => void }) {
  return (
    <Panel title="سهم کانال‌ها" subtitle="از کل گفتگوهای این دوره" action={<ArrowAction onClick={onFilter}>فیلتر</ArrowAction>}>
      {report.channels.length ? <ul className="vp-channel-rows">
        {report.channels.map(([channel, count]) => (
          <li key={channel}>
            <div><span><ChannelGlyph type={channel} />{channelName(channel)}</span><b>{pct(count / report.total * 100)}</b></div>
            <div className="vp-channel-meter"><i style={{ width: `${count / report.total * 100}%` }} /></div>
            <small>{nf(count)} گفتگو</small>
          </li>
        ))}
      </ul> : <p className="vp-empty">در این بازه کانال فعالی دیده نمی‌شود.</p>}
    </Panel>
  )
}

export function OutcomePanel({ report }: { report: PreviewReport }) {
  const other = report.total - report.resolved - report.handoff - report.open
  const statuses = [
    { label: 'حل‌شده', count: report.resolved, color: CHART_INK },
    { label: 'نیازمند رسیدگی', count: report.handoff, color: CHART_ACCENT },
    { label: 'باز', count: report.open, color: CHART_GREY },
    { label: 'بسته با سکوت', count: other, color: 'var(--bg-muted)' },
  ].filter((status) => status.count > 0)

  return (
    <Panel title="نتیجهٔ گفتگوها" subtitle="وضعیت گفتگوهای شروع‌شده در این دوره">
      {statuses.length ? <>
        <div className="vp-outcome-meter" aria-hidden="true">{statuses.map(({ label, color, count }) => <i key={label} style={{ background: color, flexGrow: count }} />)}</div>
        <ul className="vp-outcome-list">{statuses.map(({ label, color, count }) => <li key={label}><span><i style={{ background: color }} />{label}</span><b>{nf(count)}</b></li>)}</ul>
      </> : <p className="vp-empty">هنوز نتیجه‌ای ثبت نشده است.</p>}
    </Panel>
  )
}

export function PeakPanel({ report }: { report: PreviewReport }) {
  const top = [...report.points].filter((point) => point.total > 0).sort((a, b) => b.total - a.total).slice(0, 5)
  return (
    <Panel title="اوج گفتگوها" subtitle="پرترافیک‌ترین نقاط این بازه">
      {top.length ? <ul className="vp-peak-list">{top.map((point, i) => (
        <li key={point.day}>
          <b>{nf(point.total)}</b><div aria-hidden="true"><i data-peak={i === 0 || undefined} style={{ height: `${point.total / top[0].total * 100}%` }} /></div>
          <span>{point.day === point.end ? point.tick : `${point.tick} تا ${dayLabel(point.end)}`}</span>
        </li>
      ))}</ul> : <p className="vp-empty">هنوز داده‌ای برای این نمودار نیست.</p>}
    </Panel>
  )
}
