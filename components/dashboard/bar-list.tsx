'use client'

import { useLocale } from 'next-intl'
import { progressStyle } from '@/lib/motion'

export interface NamedPoint {
  label: string
  value: number
}

/**
 * Theme-aware horizontal bar list — compact ranking chart.
 * Each row: label + value, with a proportional bar underneath.
 */
export function DashboardBarList({
  data,
  formatValue,
  color = 'var(--text-primary)',
  emptyText,
}: {
  data: NamedPoint[]
  formatValue?: (v: number) => string
  color?: string
  emptyText?: string
}) {
  const max = Math.max(1, ...data.map((d) => d.value))
  // Digits follow the panel's language unless the caller formats them itself.
  const en = useLocale() === 'en'
  const nf = new Intl.NumberFormat(en ? 'en-US' : 'fa-IR')
  const format = formatValue ?? ((v: number) => nf.format(v))

  return (
    <ul className="space-y-3">
      {data.map((d, i) => (
        <li key={i}>
          <div className="mb-1 flex items-center justify-between gap-2 text-xs">
            <span className="truncate text-[var(--text-secondary)]" title={d.label}>{d.label}</span>
            <span className="shrink-0 tabular-nums font-semibold text-[var(--text-primary)]" title={format(d.value)}>
              {format(d.value)}
            </span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--bg-muted)]">
            <div
              className="progress-fill h-full rounded-full"
              style={progressStyle((d.value / max) * 100, { background: color })}
            />
          </div>
        </li>
      ))}
      {data.length === 0 && (
        <li className="py-4 text-center text-xs text-[var(--text-muted)]">{emptyText ?? (en ? 'No data' : 'داده‌ای نیست')}</li>
      )}
    </ul>
  )
}
