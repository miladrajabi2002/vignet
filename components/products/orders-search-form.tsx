'use client'

import { useEffect, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { X } from '@/components/ui/icons'
import { useUrlSearchInput } from '@/lib/hooks/use-url-search-input'
import { cn } from '@/lib/utils'
import { FilterChips } from '@/components/ui/filter-chips'
import { SearchFieldIcon } from '@/components/ui/search-field-icon'

/**
 * Live AJAX search form for the orders page.
 *
 * Replaces the original server-rendered GET form with a client component
 * that updates the URL on a 280ms debounce (same pattern as the contacts and
 * conversations pages). Soft navigation via App Router makes this feel
 * instant without a full page reload.
 *
 * The status dropdown also updates live — no submit button needed.
 *
 * All display strings are passed in as props (already translated by the
 * server parent), so this component stays locale-agnostic.
 */
export function OrdersSearchForm({
  basePath = '/products/orders',
  defaultQuery,
  defaultStatus,
  statusOptions,
  searchLabel,
  searchPlaceholder,
  statusLabel,
  allStatuses,
  clearFilters,
  statusCounts,
  alertStatuses = [],
}: {
  /** Where the list lives: under products, or as a tab of the menu. */
  basePath?: string
  defaultQuery: string
  defaultStatus: string
  /** Ordered list of status value → label pairs (already translated). */
  statusOptions: { value: string; label: string }[]
  searchLabel: string
  searchPlaceholder: string
  statusLabel: string
  allStatuses: string
  clearFilters: string
  /** Kept for callers; the filter sheet is gone (SL-x6). */
  filtersLabel?: string
  closeFilters?: string
  resultsLabel?: string
  /** How many orders each status has (SL-x6: the chips show them). */
  statusCounts?: Record<string, number>
  /** Statuses whose count is something waiting for the owner (gold badge). */
  alertStatuses?: string[]
}) {
  const router = useRouter()
  const [searchInput, setSearchInput, markSearchSent] = useUrlSearchInput(defaultQuery)
  const [statusInput, setStatusInput] = useState(defaultStatus)
  const [isSearching, startSearchTransition] = useTransition()

  // Keep local state in sync when the URL changes externally (back/forward,
  // "clear filters" link, etc.).
  useEffect(() => {
    setStatusInput(defaultStatus)
  }, [defaultStatus])

  // Debounced live update: 280ms after the last change to either input.
  useEffect(() => {
    const trimmed = searchInput.trim()
    if (trimmed === defaultQuery.trim() && statusInput === defaultStatus) return
    const timer = window.setTimeout(() => {
      const sp = new URLSearchParams()
      if (trimmed) sp.set('q', trimmed)
      if (statusInput) sp.set('status', statusInput)
      sp.delete('page')
      if (trimmed !== defaultQuery.trim()) markSearchSent(trimmed)
      startSearchTransition(() => {
        const url = sp.toString()
        router.replace(url ? `${basePath}?${url}` : basePath, {
          scroll: false,
        })
      })
    }, 280)
    return () => window.clearTimeout(timer)
  }, [searchInput, statusInput, defaultQuery, defaultStatus, router, markSearchSent, basePath])

  const hasFilters = !!searchInput.trim() || !!statusInput

  function clearAll() {
    setSearchInput('')
    setStatusInput('')
    startSearchTransition(() => {
      router.replace(basePath, { scroll: false })
    })
  }

  function searchField(id: string, className?: string) {
    return (
      <div className={cn('relative min-w-0 flex-1', className)}>
        <label htmlFor={id} className="sr-only">
          {searchLabel}
        </label>
        <SearchFieldIcon loading={isSearching} />
        <input
          id={id}
          name="q"
          type="search"
          inputMode="search"
          value={searchInput}
          onChange={(event) => setSearchInput(event.target.value)}
          placeholder={searchPlaceholder}
          className="input search-field min-h-11 w-full ps-9 pe-11 text-base sm:text-sm"
        />
        {searchInput && (
          <button
            type="button"
            onClick={() => setSearchInput('')}
            aria-label={clearFilters}
            className="absolute end-0 top-1/2 inline-flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-btn text-[var(--text-muted)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--focus-ring)]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        )}
      </div>
    )
  }

  // SL-x6 / SH-H2: status is one segmented track with each count on its
  // option's corner (never a sideways scroll); statuses with nothing in them
  // stay out of the track unless picked.
  const total = statusCounts ? Object.values(statusCounts).reduce((sum, n) => sum + n, 0) : null
  const chips = [
    { key: '', label: allStatuses, count: total },
    ...statusOptions
      .filter((option) => !statusCounts || (statusCounts[option.value] ?? 0) > 0 || option.value === statusInput)
      .map((option) => ({ key: option.value, label: option.label, count: statusCounts?.[option.value] ?? null, alert: alertStatuses.includes(option.value) })),
  ]

  return (
    <form
      action={basePath}
      method="get"
      onSubmit={(event) => event.preventDefault()}
      className="sticky-under-header z-20"
    >
      {/* Phones: the search, then the status track under it. From md up the
          two share one row, the track at the end. */}
      <div className="spatial-surface rounded-card !bg-white p-2.5 shadow-[var(--elev-1)] md:flex md:items-center md:gap-3 md:p-3 md:shadow-[var(--shadow-card)]">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          {searchField('orders-search')}
          {hasFilters && (
            <button
              type="button"
              onClick={clearAll}
              aria-label={clearFilters}
              title={clearFilters}
              className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-btn border border-[var(--border-default)] bg-white text-[var(--text-muted)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>
        <FilterChips
          variant="segmented"
          label={statusLabel}
          active={statusInput}
          onSelect={(key) => setStatusInput(key)}
          items={chips}
          className="mt-3.5 md:mt-0 md:shrink-0"
        />
      </div>
    </form>
  )
}
