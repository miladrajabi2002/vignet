import Link from 'next/link'
import { cn } from '@/lib/utils'
import { RollingNumber } from '@/components/ui/rolling-number'

export interface Kpi {
  href: string
  label: string
  value: string
  /** A small unit next to the value on phones («میلیون»). */
  unit?: string
  /** Change chip (today vs yesterday so far). */
  delta?: { value: number; text: string; hint: string }
  /** Quiet detail after the value on wide screens. */
  note?: string
  /** The raw count behind `value`: when set, a live refresh rolls the digits. */
  count?: number
}

/** Three numbers in one 60px strip; each opens its own page. */
export function KpiStrip({ items, label, locale }: { items: Kpi[]; label: string; locale?: string }) {
  return (
    <section aria-label={label} className={`grid min-h-[72px] overflow-hidden rounded-[18px] border border-[var(--border-subtle)] bg-white lg:min-h-[60px] ${items.length > 3 ? 'max-sm:!grid-cols-2 max-sm:[&>a:nth-child(3)]:border-s-0 max-sm:[&>a:nth-child(n+3)]:border-t max-sm:[&>a:nth-child(n+3)]:border-[var(--border-subtle)]' : ''}`} style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }}>
      {items.map((item) => (
        <Link
          key={item.label}
          href={item.href}
          title={item.delta?.hint}
          className="flex min-w-0 flex-col-reverse justify-center border-s border-[var(--border-subtle)] p-2.5 text-[var(--text-primary)] first:border-s-0 hover:bg-[var(--bg-surface)] lg:flex-row lg:items-center lg:gap-2.5 lg:px-[18px] lg:py-0"
        >
          <span className="mt-0.5 block text-[11.5px] leading-4 text-[var(--text-secondary)] lg:mt-0 lg:whitespace-nowrap lg:text-[13px]">{item.label}</span>
          <span className="flex items-center gap-1.5 whitespace-nowrap lg:ms-auto lg:gap-2.5">
            <b className="text-[18px] font-bold leading-[26px] tabular-nums lg:text-[20px] lg:leading-7">{item.count !== undefined && locale ? <RollingNumber value={item.count} locale={locale} /> : item.value}</b>
            {item.unit ? <span className="text-[11.5px] font-medium text-[var(--text-muted)] lg:text-[12px]">{item.unit}</span> : null}
            {item.delta ? (
              <span dir="ltr" className={cn('ui-chip tabular-nums max-lg:min-h-0 max-lg:px-1.5 max-lg:text-[11px]', item.delta.value > 0 ? 'ui-chip-signal' : item.delta.value < 0 ? 'ui-chip-danger' : 'ui-chip-neutral')}>
                {item.delta.value > 0 ? '↑' : item.delta.value < 0 ? '↓' : '–'} {item.delta.text}
              </span>
            ) : null}
            {item.note ? <span className="text-[12px] text-[var(--text-muted)] max-lg:hidden">{item.note}</span> : null}
          </span>
        </Link>
      ))}
    </section>
  )
}
