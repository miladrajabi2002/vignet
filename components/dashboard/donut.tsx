'use client'

import { useLocale } from 'next-intl'
import { ResponsiveContainer, PieChart, Pie, Cell, Tooltip } from 'recharts'
import { CHART_COLORS } from '@/components/admin/chart-palette'

export interface NamedPoint {
  label: string
  value: number
}

// The shared chart palette (iris, ink, warm grey, then their quieter steps).
const COLORS = CHART_COLORS

/**
 * Theme-aware donut chart for the user dashboard.
 * Renders a donut + a legend list on the side.
 */
export function DashboardDonut({
  data,
  height = 180,
  centerLabel,
  centerValue,
}: {
  data: NamedPoint[]
  height?: number
  centerLabel?: string
  centerValue?: string | number
}) {
  const total = data.reduce((s, d) => s + d.value, 0)
  // Digits follow the panel's language: «۱۲ (۴۰٪)» in Persian, "12 (40%)" in English.
  const en = useLocale() === 'en'
  const nf = new Intl.NumberFormat(en ? 'en-US' : 'fa-IR')
  const share = (value: number) => `${nf.format(total > 0 ? Math.round((value / total) * 100) : 0)}${en ? '%' : '٪'}`

  return (
    <div className="flex items-center gap-4">
      <div
        className="relative shrink-0"
        style={{
          width: `clamp(9rem, 46vw, ${height}px)`,
          height: `clamp(9rem, 46vw, ${height}px)`,
        }}
      >
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={data}
              dataKey="value"
              nameKey="label"
              innerRadius="62%"
              outerRadius="100%"
              paddingAngle={2}
              isAnimationActive={false}
              stroke="none"
            >
              {data.map((_, i) => (
                <Cell key={i} fill={COLORS[i % COLORS.length]} />
              ))}
            </Pie>
            <Tooltip
              contentStyle={{
                background: 'var(--bg-elevated)',
                border: '1px solid var(--border-default)',
                borderRadius: 12,
                fontSize: 12,
                color: 'var(--text-primary)',
                fontFamily: 'IRANSansWeb',
              }}
              labelStyle={{ color: 'var(--text-secondary)', fontWeight: 600 }}
              formatter={(v, n) => [
                `${nf.format(Number(v))} (${share(Number(v))})`,
                n,
              ]}
            />
          </PieChart>
        </ResponsiveContainer>
        {centerValue !== undefined && (
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
            <span className="text-xl font-bold text-[var(--text-primary)]">
              {typeof centerValue === 'number' ? nf.format(centerValue) : centerValue}
            </span>
            {centerLabel && (
              <span className="text-[12px] text-[var(--text-muted)]">{centerLabel}</span>
            )}
          </div>
        )}
      </div>
      <ul className="min-w-0 flex-1 space-y-2">
        {data.map((d, i) => (
          <li key={d.label} className="flex items-center gap-2 text-xs">
            <span
              className="h-2.5 w-2.5 shrink-0 rounded-full"
              style={{ background: COLORS[i % COLORS.length] }}
            />
            <span className="truncate text-[var(--text-secondary)]">{d.label}</span>
            <span className="ms-auto font-semibold text-[var(--text-primary)]">
              {nf.format(d.value)}
            </span>
            <span className="w-10 text-end text-[var(--text-muted)]">
              {share(d.value)}
            </span>
          </li>
        ))}
        {data.length === 0 && (
          <li className="py-4 text-center text-xs text-[var(--text-muted)]">{en ? 'No data' : 'داده‌ای نیست'}</li>
        )}
      </ul>
    </div>
  )
}
