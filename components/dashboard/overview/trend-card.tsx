'use client'

import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { SegmentIndicator } from '@/components/ui/segment-indicator'
import { ArrowLink, OvCard } from './parts'

export interface TrendMark {
  /** Day index in the 30-day series (0 = oldest). */
  index: number
  label: string
  date: string
  color: string
}

const W = 600
const H = 170
const TOP = 12

/**
 * «روند گفتگوها»: chats per day over 15 or 30 days. Today is still running,
 * so its segment is dashed. Numbered marks are the days a channel was
 * connected, the only dated events the workspace keeps. Pointing at the
 * chart (mouse, finger, or arrow keys once focused) shows that day's count.
 */
export function TrendCard({
  lang,
  series,
  labels,
  marks,
}: {
  lang: 'fa' | 'en'
  /** 30 daily counts, oldest first; the last one is today so far. */
  series: number[]
  /** One date label per day of `series`. */
  labels: string[]
  marks: TrendMark[]
}) {
  const fa = lang === 'fa'
  const nf = new Intl.NumberFormat(fa ? 'fa-IR' : 'en-US')
  const avgFormat = new Intl.NumberFormat(fa ? 'fa-IR' : 'en-US', { maximumFractionDigits: 1 })
  const [range, setRange] = useState<15 | 30>(15)
  const [hover, setHover] = useState<number | null>(null)
  // Switching 15 ↔ 30 days: the old plot fades out over the new one fading in.
  const [leaving, setLeaving] = useState<{ key: number; area: string; line: string; today: string } | null>(null)
  const leaveTimer = useRef(0)
  const leaveKey = useRef(0)
  useEffect(() => () => window.clearTimeout(leaveTimer.current), [])
  const values = series.slice(-range)
  const days = labels.slice(-range)
  const offset = series.length - values.length
  const n = values.length
  const total = values.reduce((sum, value) => sum + value, 0)
  const empty = total === 0
  const max = Math.max(4, Math.ceil(Math.max(...values) * 1.15))
  const X = (i: number) => +((i * W) / Math.max(1, n - 1)).toFixed(1)
  const Y = (value: number) => +(H - (value * (H - TOP)) / max).toFixed(1)
  const done = values.slice(0, n - 1).map((value, i) => `${X(i)} ${Y(value)}`)
  const line = done.length ? `M${done.join(' L')}` : ''
  const area = done.length ? `${line} L${X(n - 2)} ${H} L0 ${H} Z` : ''
  const today = n >= 2 ? `M${X(n - 2)} ${Y(values[n - 2])} L${X(n - 1)} ${Y(values[n - 1])}` : ''
  const shown = marks
    .filter((mark) => mark.index >= offset)
    .map((mark, i) => ({ ...mark, num: nf.format(i + 1), left: +((((mark.index - offset) / Math.max(1, n - 1)) * 100).toFixed(2)) }))
  const tickIdx = [0, Math.round((n - 1) / 4), Math.round((n - 1) / 2), Math.round(((n - 1) * 3) / 4), n - 1]

  // The plot is drawn left to right in both languages, so x maps straight to the day.
  const pick = (event: PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect()
    const ratio = Math.min(1, Math.max(0, (event.clientX - box.left) / Math.max(1, box.width)))
    setHover(Math.round(ratio * (n - 1)))
  }
  const step = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight' && event.key !== 'Home' && event.key !== 'End') return
    event.preventDefault()
    const from = hover ?? n - 1
    const to = event.key === 'Home' ? 0 : event.key === 'End' ? n - 1 : from + (event.key === 'ArrowRight' ? 1 : -1)
    setHover(Math.min(n - 1, Math.max(0, to)))
  }
  const tip = hover === null ? null : (() => {
    const left = (hover / Math.max(1, n - 1)) * 100
    const top = (Y(values[hover] ?? 0) / 180) * 100
    const isToday = hover === n - 1
    const mark = shown.find((item) => item.index - offset === hover)
    return {
      left,
      top,
      // Kept inside the card at both ends; under the point when the point is near the top.
      shift: left < 14 ? '0%' : left > 86 ? '-100%' : '-50%',
      below: top < 34,
      day: isToday ? (fa ? 'امروز تا الان' : 'Today so far') : days[hover],
      count: fa ? `${nf.format(values[hover] ?? 0)} گفتگو` : `${values[hover] ?? 0} chats`,
      mark: mark?.label,
    }
  })()

  const switchRange = (value: 15 | 30) => {
    if (value === range) return
    leaveKey.current += 1
    setLeaving({ key: leaveKey.current, area, line, today })
    window.clearTimeout(leaveTimer.current)
    leaveTimer.current = window.setTimeout(() => setLeaving(null), 200)
    setRange(value)
    setHover(null)
  }

  return (
    <OvCard label={fa ? 'روند گفتگوها' : 'Chat trend'} className="p-3.5 lg:px-5 lg:py-[18px]">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <h2 className="m-0 text-[15.5px] font-bold leading-6 text-[var(--text-primary)]">{fa ? 'روند گفتگوها' : 'Chat trend'}</h2>
        <div role="group" aria-label={fa ? 'بازهٔ نمودار' : 'Chart range'} className="relative flex gap-0.5 rounded-[10px] bg-[var(--bg-hover)] p-[3px] max-lg:ms-auto">
          {([15, 30] as const).map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={range === value}
              onClick={() => switchRange(value)}
              className="min-h-9 rounded-lg border-0 bg-transparent px-3 text-[12.5px] font-bold text-[var(--text-secondary)] aria-pressed:bg-white aria-pressed:text-[var(--text-primary)] aria-pressed:shadow-[0_1px_2px_rgba(0,0,0,.06)] lg:min-h-0 lg:px-2.5 lg:py-[3px] lg:text-[12px]"
            >
              {fa ? `${nf.format(value)} روز` : `${value} days`}
            </button>
          ))}
          <SegmentIndicator items="button" className="!rounded-lg !bg-white !shadow-[0_1px_2px_rgba(0,0,0,.06)]" />
        </div>
        <ArrowLink href="/analytics" className="ms-auto max-lg:hidden">{fa ? 'گزارش کامل' : 'Full report'}</ArrowLink>
      </div>
      <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1.5 text-[12px] text-[var(--text-muted)] lg:mt-2.5 lg:text-[12.5px]">
        <span>{fa ? 'جمع' : 'Total'} <b className="text-[var(--text-primary)]">{nf.format(total)}</b> {fa ? 'گفتگو' : 'chats'}</span>
        <span className="max-lg:hidden">{fa ? 'میانگین روزانه' : 'Daily average'} <b className="text-[var(--text-primary)]">{avgFormat.format(total / Math.max(1, n))}</b></span>
        <span>{fa ? 'امروز تا الان' : 'Today so far'} <b className="text-[var(--text-primary)]">{nf.format(values[n - 1] ?? 0)}</b></span>
      </div>

      {empty ? (
        <div className="mt-5 grid h-[140px] place-items-center rounded-[14px] border border-dashed border-[var(--border-default)] text-center text-[13px] text-[var(--text-muted)] lg:h-[190px]">
          {fa ? 'با اولین گفتگو، روند همین‌جا رسم می‌شود.' : 'The trend is drawn here from the first chat.'}
        </div>
      ) : (
        <>
          <div
            dir="ltr"
            data-trend-plot
            tabIndex={0}
            aria-label={fa ? 'برای دیدن هر روز، نشانگر را روی نمودار ببرید یا با کلیدهای جهت جابه‌جا شوید' : 'Point at the chart or use the arrow keys to see each day'}
            onPointerMove={pick}
            onPointerDown={pick}
            onPointerLeave={(event) => { if (event.pointerType === 'mouse') setHover(null) }}
            onKeyDown={step}
            onBlur={() => setHover(null)}
            className="relative mt-7 h-[140px] cursor-crosshair touch-pan-y rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] focus-visible:ring-offset-4 lg:mt-[30px] lg:h-[190px]"
          >
            <svg viewBox="0 0 600 180" preserveAspectRatio="none" className="absolute inset-0 h-full w-full" role="img" aria-label={fa ? `نمودار گفتگوی روزانه، جمع ${nf.format(total)}` : `Daily chats, ${total} in total`}>
              <path d="M0 170H600M0 117H600M0 65H600M0 12H600" stroke="rgba(var(--ink-rgb),.06)" strokeWidth="1" fill="none" vectorEffect="non-scaling-stroke" />
              {leaving ? (
                <g key={leaving.key} className="trend-plot-out" aria-hidden>
                  {leaving.area ? <path d={leaving.area} fill="var(--chart-soft)" opacity={0.6} /> : null}
                  {leaving.line ? <path d={leaving.line} fill="none" stroke="var(--chart)" strokeWidth="2.2" strokeLinejoin="round" vectorEffect="non-scaling-stroke" /> : null}
                  {leaving.today ? <path d={leaving.today} fill="none" stroke="var(--chart)" strokeWidth="2" strokeDasharray="4 4" vectorEffect="non-scaling-stroke" /> : null}
                </g>
              ) : null}
              <g key={range} className={leaving ? 'trend-plot-in' : undefined}>
                {area ? <path d={area} fill="var(--chart-soft)" opacity={0.6} /> : null}
                {line ? <path d={line} fill="none" stroke="var(--chart)" strokeWidth="2.2" strokeLinejoin="round" vectorEffect="non-scaling-stroke" /> : null}
                {today ? <path d={today} fill="none" stroke="var(--chart)" strokeWidth="2" strokeDasharray="4 4" vectorEffect="non-scaling-stroke" /> : null}
              </g>
            </svg>
            {shown.map((mark) => (
              <span key={mark.index + mark.label} aria-hidden>
                <span className="absolute bottom-2.5 top-[-22px] w-0 border-l border-dashed" style={{ left: `${mark.left}%`, borderColor: mark.color }} />
                <span className="absolute top-[-30px] grid h-[18px] w-[18px] -translate-x-1/2 place-items-center rounded-full text-[11px] font-bold text-white" style={{ left: `${mark.left}%`, background: mark.color }}>{mark.num}</span>
              </span>
            ))}
            <span aria-hidden className="absolute h-[9px] w-[9px] -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-[var(--signal)] bg-white shadow-[0_0_0_4px_var(--signal-tint)]" style={{ left: '100%', top: `${(Y(values[n - 1] ?? 0) / 180) * 100}%` }} />
            {tip ? (
              <>
                <span aria-hidden className="pointer-events-none absolute bottom-0 top-0 w-0 border-l border-[rgba(17,17,17,.22)]" style={{ left: `${tip.left}%` }} />
                <span aria-hidden className="pointer-events-none absolute h-[11px] w-[11px] -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-black shadow-[0_0_0_1px_rgba(17,17,17,.25)]" style={{ left: `${tip.left}%`, top: `${tip.top}%` }} />
                <span
                  role="status"
                  dir={fa ? 'rtl' : 'ltr'}
                  className="pointer-events-none absolute z-10 flex min-w-[96px] flex-col whitespace-nowrap rounded-[10px] bg-black px-2.5 py-1.5 text-white shadow-[0_6px_18px_rgba(0,0,0,.16)]"
                  style={{ left: `${tip.left}%`, top: `${tip.top}%`, transform: `translate(${tip.shift}, ${tip.below ? '14px' : 'calc(-100% - 14px)'})` }}
                >
                  <span className="text-[11px] leading-4 text-white/65">{tip.day}</span>
                  <b className="text-[13px] leading-5 tabular-nums">{tip.count}</b>
                  {tip.mark ? <span className="text-[11px] leading-4 text-[#86efac]">{tip.mark}</span> : null}
                </span>
              </>
            ) : null}
          </div>
          <div dir="ltr" className="mt-2 flex justify-between text-[11px] text-[var(--text-muted)] lg:text-[11.5px]">
            {tickIdx.map((index, i) => (
              <span key={i} className={i === 1 || i === 3 ? 'max-lg:hidden' : undefined}>{i === 4 ? (fa ? 'امروز' : 'Today') : days[index]}</span>
            ))}
          </div>
        </>
      )}
      {shown.length ? (
        <div className="mt-2.5 flex flex-col gap-1.5 border-t border-[rgba(17,17,17,.055)] pt-2.5 text-[12px] lg:mt-3 lg:flex-row lg:flex-wrap lg:gap-x-[18px] lg:gap-y-2 lg:pt-3 lg:text-[12.5px]">
          {shown.map((mark) => (
            <span key={mark.index + mark.label} className="inline-flex items-center gap-1.5">
              <span aria-hidden className="grid h-[18px] w-[18px] place-items-center rounded-full text-[11px] font-bold text-white" style={{ background: mark.color }}>{mark.num}</span>
              <span className="text-[var(--text-muted)]">{mark.date}</span>
              <b>{mark.label}</b>
            </span>
          ))}
        </div>
      ) : null}
    </OvCard>
  )
}
