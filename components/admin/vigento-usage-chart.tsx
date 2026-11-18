'use client'

import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { CHART_ACCENT, CHART_INK } from './chart-palette'

const AXIS = { fill: '#6f6a64', fontSize: 12, fontFamily: 'IRANSansWeb' }

/** Daily questions to Vigent: homepage chat (iris) stacked under panel Vigento (ink). */
export function VigentoUsageChart({ data }: { data: { label: string; homepage: number; panel: number }[] }) {
  return (
    <div className="h-[200px] w-full" dir="ltr">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 6, right: 4, bottom: 0, left: 0 }} barCategoryGap="22%">
          <CartesianGrid vertical={false} stroke="rgba(17, 17, 17, 0.07)" />
          <XAxis dataKey="label" tick={AXIS} tickLine={false} axisLine={false} interval="preserveStartEnd" minTickGap={18} />
          <YAxis tick={AXIS} tickLine={false} axisLine={false} width={30} allowDecimals={false} tickFormatter={(v: number) => v.toLocaleString('fa-IR')} />
          <Tooltip
            cursor={{ fill: 'rgba(17, 17, 17, 0.04)' }}
            contentStyle={{ borderRadius: 12, border: '1px solid rgba(17,17,17,0.08)', fontFamily: 'IRANSansWeb', fontSize: 12, direction: 'rtl' }}
            formatter={(value, name) => [Number(value ?? 0).toLocaleString('fa-IR'), name === 'homepage' ? 'صفحهٔ اصلی' : 'پنل کاربر']}
          />
          <Bar dataKey="homepage" stackId="q" fill={CHART_ACCENT} radius={[0, 0, 0, 0]} />
          <Bar dataKey="panel" stackId="q" fill={CHART_INK} radius={[4, 4, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}
