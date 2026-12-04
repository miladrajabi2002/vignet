'use client'

import { useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { PackageMinus, Pencil } from '@/components/ui/icons'
import { AutoSaveStatus } from '@/components/ui/auto-save-status'
import { useAutoSave } from '@/lib/hooks/use-auto-save'
import { cn } from '@/lib/utils'
import { PERSIAN_DIGIT_RE, persianDigitToLatin } from '@/lib/agent/parsers/digits'

function num(value: number, fa: boolean) {
  return value.toLocaleString(fa ? 'fa-IR' : 'en-US')
}

/**
 * Shows the low-stock count and lets the workspace edit its default threshold.
 */
export function LowStockCard({
  fa,
  lowCount,
  threshold: initialThreshold,
}: {
  fa: boolean
  lowCount: number
  threshold: number
}) {
  const router = useRouter()
  const [threshold, setThreshold] = useState(initialThreshold)
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(String(initialThreshold))

  const auto = useAutoSave({
    value: threshold,
    delay: 0,
    save: async (value) => {
      const response = await fetch('/api/workspace/stock-alerts', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ threshold: value }),
      }).catch(() => null)
      if (!response?.ok) throw new Error('SAVE_FAILED')
      router.refresh()
    },
  })

  // Escape closes the field without keeping the edit, whatever the blur that follows carries.
  const discarded = useRef(false)

  /** Leaving the field keeps what was typed; an empty or non-numeric field changes nothing. */
  function commit() {
    if (discarded.current) return
    const digits = draft.replace(PERSIAN_DIGIT_RE, persianDigitToLatin).trim()
    const value = /^\d+$/.test(digits) ? Math.min(1000, Number(digits)) : threshold
    setThreshold(value)
    setDraft(String(value))
    setEditing(false)
  }

  return (
    <section className={cn(
      'flex flex-col gap-3 rounded-card border p-3.5 sm:flex-row sm:items-center sm:p-4',
      lowCount > 0 ? 'border-amber-500/25 bg-amber-500/[0.06]' : 'border-[var(--border-default)] bg-white',
    )}>
      <span className={cn('grid h-10 w-10 shrink-0 place-items-center rounded-2xl', lowCount > 0 ? 'bg-amber-500/15 text-amber-700' : 'bg-[var(--bg-surface)] text-[var(--text-secondary)]')}>
        <PackageMinus className="h-5 w-5" aria-hidden="true" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-[13px] font-bold text-[var(--text-primary)]">
          {lowCount > 0
            ? (fa ? `${num(lowCount, fa)} محصول رو به اتمام است` : `${lowCount} products running low`)
            : (fa ? 'محصولی رو به اتمام نیست' : 'No products running low')}
        </p>
        {editing ? (
          <div className="mt-2 flex flex-wrap items-center gap-2 text-[13px] text-[var(--text-secondary)]">
            <label htmlFor="low-stock-threshold">{fa ? 'حد پیش‌فرض' : 'Default threshold'}</label>
            <input
              id="low-stock-threshold"
              inputMode="numeric"
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              onBlur={commit}
              onFocus={(event) => event.currentTarget.select()}
              onKeyDown={(event) => {
                if (event.key === 'Enter') event.currentTarget.blur()
                if (event.key === 'Escape') { discarded.current = true; setDraft(String(threshold)); setEditing(false) }
              }}
              enterKeyHint="done"
              className="input h-9 min-h-9 w-20 text-center tabular-nums"
              autoFocus
            />
            <span>{fa ? 'عدد (۰ یعنی بدون حد پیش‌فرض)' : 'units (0 means no default)'}</span>
          </div>
        ) : (
          <p className="mt-0.5 text-[13px] leading-5 text-[var(--text-muted)]">
            {threshold > 0
              ? (fa ? `حد پیش‌فرض موجودی کم ${num(threshold, fa)} عدد است.` : `The default low-stock threshold is ${threshold} units.`)
              : (fa ? 'فیلتر فقط از حدی که برای هر محصول ثبت شده استفاده می‌کند.' : 'The filter uses thresholds set on individual products.')}
          </p>
        )}
        <AutoSaveStatus status={auto.status} onRetry={auto.flush} idleLabel={null} className="-ms-2.5 mt-1" />
      </div>
      {!editing && (
        <button type="button" onClick={() => { discarded.current = false; setEditing(true) }} className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-btn border border-[var(--border-default)] bg-white px-3 text-xs font-bold text-[var(--text-secondary)] hover:border-[var(--border-strong)]">
          <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
          {fa ? 'تغییر حد پیش‌فرض' : 'Change default threshold'}
        </button>
      )}
    </section>
  )
}
