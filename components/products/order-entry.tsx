'use client'

import { AnimatePresence } from 'framer-motion'
import { useState, type ReactNode } from 'react'
import { ChevronLeft } from '@/components/ui/icons'
import { cn } from '@/lib/utils'
import { SideSheet } from '@/components/ui/side-sheet'
import { ORDER_ROW_GRID } from '@/components/products/order-row-grid'

/**
 * One order in the list. `row` is the compact desktop line, `card` the mobile
 * card; both open the same details popup, which is a bottom sheet on phones
 * and a centered dialog on desktop. The details are rendered by the server
 * page and passed in as children.
 *
 * Both read in the same order: who ordered and the order's state first, then
 * the code and where it came from, what was bought, and the amount. An order
 * that waits for the owner (paid, not yet handled) carries the amber chip
 * with a dot; nothing else on the card competes with it.
 */
export function OrderEntry({
  variant,
  orderNumber,
  storeLabel,
  customerName,
  customerKnown = true,
  customerContact,
  itemsLabel,
  itemsCountLabel,
  statusLabel,
  statusClassName,
  attention = false,
  amountLabel,
  amountValue,
  amountUnit,
  dateLabel,
  dateShortLabel,
  amountTitle,
  dateTitle,
  detailsLabel,
  closeLabel,
  children,
}: {
  variant: 'row' | 'card'
  orderNumber: string
  storeLabel: string
  customerName: string
  /** False when the name is the «مشتری بدون نام» stand-in (shown quieter). */
  customerKnown?: boolean
  customerContact: string | null
  itemsLabel: string
  itemsCountLabel: string | null
  statusLabel: string
  statusClassName: string
  /** The order waits for the owner: the chip gets its dot. */
  attention?: boolean
  amountLabel: string
  /** The amount's figure and its unit, drawn apart (bold figure, quiet unit). */
  amountValue?: string
  amountUnit?: string
  dateLabel: string
  /** Day and time, the year only when it isn't this year. */
  dateShortLabel?: string
  amountTitle: string
  dateTitle: string
  detailsLabel: string
  closeLabel: string
  children: ReactNode
}) {
  const [open, setOpen] = useState(false)
  const triggerProps = {
    type: 'button' as const,
    onClick: () => setOpen(true),
    'aria-haspopup': 'dialog' as const,
    'aria-expanded': open,
    'aria-label': `${detailsLabel}: #${orderNumber}`,
  }
  const shortDate = dateShortLabel ?? dateLabel
  const status = (
    <span className={cn('shrink-0 font-semibold', statusClassName)}>
      {attention && <span className="ui-chip-dot" aria-hidden="true" />}
      {statusLabel}
    </span>
  )
  const amount = amountValue ? (
    <>
      <span className="font-bold tabular-nums text-[var(--text-primary)]">{amountValue}</span>
      {amountUnit && <span className="ms-1 text-xs font-medium text-[var(--text-muted)]">{amountUnit}</span>}
    </>
  ) : (
    <span className="font-bold tabular-nums text-[var(--text-primary)]">{amountLabel}</span>
  )

  return (
    <>
      {variant === 'row' ? (
        <button
          {...triggerProps}
          className={cn(
            ORDER_ROW_GRID,
            'w-full px-4 py-3.5 text-start transition-colors hover:bg-[var(--bg-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--focus-ring)] sm:px-5',
          )}
        >
          <span className="min-w-0">
            {/* bdi keeps a Latin code or domain in its own order while the line
                still lines up with the column's Persian text. */}
            <span className="block truncate text-sm font-semibold tabular-nums text-[var(--text-primary)]"><bdi dir="ltr">#{orderNumber}</bdi></span>
            <span className="mt-0.5 block truncate text-xs text-[var(--text-muted)]"><bdi>{storeLabel}</bdi></span>
          </span>
          <span className="min-w-0">
            <span className={cn('block truncate text-sm', customerKnown ? 'font-medium text-[var(--text-primary)]' : 'text-[var(--text-muted)]')} title={customerName}>{customerName}</span>
            {customerContact && (
              <span className="mt-0.5 block truncate text-xs tabular-nums text-[var(--text-muted)]"><bdi dir="ltr">{customerContact}</bdi></span>
            )}
          </span>
          <span className="hidden min-w-0 lg:block">
            <span className="block truncate text-sm text-[var(--text-secondary)]" title={itemsLabel}>{itemsLabel}</span>
            {itemsCountLabel && <span className="mt-0.5 block text-xs text-[var(--text-muted)]">{itemsCountLabel}</span>}
          </span>
          <span className="justify-self-start">{status}</span>
          <span className="whitespace-nowrap text-end text-sm">{amount}</span>
          <span className="whitespace-nowrap text-end text-xs tabular-nums text-[var(--text-muted)]" title={dateLabel}>{shortDate}</span>
          <ChevronLeft className="h-4 w-4 text-[var(--text-hint)] ltr:rotate-180" aria-hidden="true" />
        </button>
      ) : (
        <article className="spatial-surface overflow-hidden rounded-card !bg-white">
          <button
            {...triggerProps}
            className="spatial-press spatial-press--surface block w-full px-4 pb-3.5 pt-4 text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--focus-ring)]"
          >
            <span className="flex items-start justify-between gap-3">
              <span className={cn('min-w-0 truncate text-base font-semibold leading-6', customerKnown ? 'text-[var(--text-primary)]' : 'text-[var(--text-secondary)]')}>
                {customerName}
              </span>
              {status}
            </span>
            <span className="mt-1 flex min-w-0 items-center gap-1.5 text-xs text-[var(--text-muted)]">
              <span dir="ltr" className="shrink-0 font-semibold tabular-nums text-[var(--text-secondary)]">#{orderNumber}</span>
              <span aria-hidden="true" className="text-[var(--text-hint)]">·</span>
              <span dir="auto" className="min-w-0 truncate">{storeLabel}</span>
            </span>

            <span className="mt-3 block truncate text-sm text-[var(--text-secondary)]" title={itemsLabel}>
              {itemsLabel}
            </span>

            <span className="mt-3 flex items-center justify-between gap-3 border-t border-[var(--border-subtle)] pt-3">
              <span className="min-w-0 truncate text-lg leading-7">{amount}</span>
              <span className="flex shrink-0 items-center gap-1 text-xs tabular-nums text-[var(--text-muted)]">
                {shortDate}
                <ChevronLeft className="h-4 w-4 text-[var(--text-hint)] ltr:rotate-180" aria-hidden="true" />
              </span>
            </span>
          </button>
        </article>
      )}

      <AnimatePresence>
      {open && (
      <SideSheet
        fit
        title={`#${orderNumber}`}
        subtitle={`${customerName} · ${statusLabel}`}
        closeLabel={closeLabel}
        onClose={() => setOpen(false)}
      >
        <div className="mb-4 grid grid-cols-2 gap-2 rounded-card border border-[var(--border-default)] bg-white p-4 shadow-[var(--shadow-xs)]">
          <div className="min-w-0">
            <span className="block text-[12px] text-[var(--text-muted)]">{amountTitle}</span>
            <span className="mt-1 block truncate font-bold tabular-nums text-[var(--text-primary)]">{amountLabel}</span>
          </div>
          <div className="min-w-0">
            <span className="block text-[12px] text-[var(--text-muted)]">{dateTitle}</span>
            <span className="mt-1 block text-xs font-semibold leading-5 text-[var(--text-primary)]">{dateLabel}</span>
          </div>
        </div>
        {children}
      </SideSheet>
      )}
      </AnimatePresence>
    </>
  )
}
