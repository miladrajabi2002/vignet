'use client'

import { useState } from 'react'
import Link from 'next/link'
import { ChevronDown, Database, Eye } from '@/components/ui/icons'
import { MobileBottomSheet } from '@/components/ui/mobile-bottom-sheet'
import { cn } from '@/lib/utils'

export function DatabaseModelPicker({
  models,
  selectedKey,
}: {
  models: Array<{ key: string; label: string }>
  selectedKey: string
}) {
  const [open, setOpen] = useState(false)
  const selected = models.find((model) => model.key === selectedKey) ?? models[0]
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-expanded={open} className="admin-toolbar min-h-12 w-full gap-3 px-4 text-start lg:hidden">
        <Database className="h-4 w-4" aria-hidden="true" />
        <span className="min-w-0 flex-1 truncate text-sm font-bold text-black">{selected?.label}</span>
        <code dir="ltr" className="text-[12px] text-[var(--text-muted)]">{selected?.key}</code>
        <ChevronDown className="h-4 w-4 text-[var(--text-muted)]" aria-hidden="true" />
      </button>
      <MobileBottomSheet open={open} title="مدل‌های Prisma" description="جدول موردنظر را برای مرور انتخاب کنید" closeLabel="بستن فهرست مدل‌ها" size="large" largeTitle onClose={() => setOpen(false)}>
        <nav className="grid grid-cols-2 gap-2" aria-label="مدل‌های Prisma">
          {models.map((model) => (
            <Link key={model.key} href={`/admin/database?model=${model.key}`} onClick={() => setOpen(false)} aria-current={selectedKey === model.key ? 'page' : undefined} className={cn('flex min-h-12 min-w-0 flex-col justify-center rounded-xl border px-3', selectedKey === model.key ? 'border-[var(--signal-border)] bg-[var(--signal-soft)] text-[var(--signal-strong)]' : 'border-[var(--border-default)] bg-white text-[var(--text-primary)]')}>
              <span className="truncate text-xs font-bold">{model.label}</span>
              <code dir="ltr" className={cn('mt-1 truncate text-[12px]', selectedKey === model.key ? 'text-[var(--signal)]' : 'text-[var(--text-muted)]')}>{model.key}</code>
            </Link>
          ))}
        </nav>
      </MobileBottomSheet>
    </>
  )
}

export function DatabaseMobileRows({
  modelLabel,
  columns,
  rows,
}: {
  modelLabel: string
  columns: string[]
  rows: Array<Record<string, string>>
}) {
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null)
  const selected = selectedIndex === null ? null : rows[selectedIndex]
  return (
    <>
      <div className="grid gap-2 p-3 md:hidden">
        {rows.map((row, index) => (
          <button key={index} type="button" onClick={() => setSelectedIndex(index)} className="flex min-h-20 w-full items-center gap-3 rounded-control bg-[var(--bg-surface)] p-3 text-start">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-chip bg-white text-[var(--text-secondary)]"><Database className="h-4 w-4" /></span>
            <span className="min-w-0 flex-1">
              {columns.slice(0, 3).map((column) => <span key={column} className="block truncate font-mono text-[12px] leading-5 text-[var(--text-secondary)]"><b className="text-[var(--text-muted)]">{column}:</b> {row[column]}</span>)}
            </span>
            <Eye className="h-4 w-4 shrink-0 text-[var(--text-muted)]" aria-hidden="true" />
          </button>
        ))}
      </div>
      <MobileBottomSheet open={selected !== null} title={`${modelLabel} · رکورد ${(selectedIndex ?? 0) + 1}`} description="نمای کامل فیلدهای رکورد فقط‌خواندنی" closeLabel="بستن جزئیات رکورد" size="large" largeTitle onClose={() => setSelectedIndex(null)}>
        {selected && (
          <dl dir="ltr" className="space-y-2 text-left">
            {columns.map((column) => (
              <div key={column} className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-3">
                <dt className="font-mono text-[12px] font-bold text-[var(--text-muted)]">{column}</dt>
                <dd className="mt-1 whitespace-pre-wrap break-all font-mono text-xs leading-6 text-[var(--text-secondary)]">{selected[column]}</dd>
              </div>
            ))}
          </dl>
        )}
      </MobileBottomSheet>
    </>
  )
}
