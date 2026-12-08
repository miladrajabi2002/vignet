import Link from 'next/link'
import { getLocale, getTranslations } from 'next-intl/server'
import { ChevronRight, ChevronLeft } from '@/components/ui/icons'
import { LinkPending } from '@/components/ui/link-pending'

/**
 * Server-rendered pagination with numeric page links.
 *
 * Built for list pages that read a `page` search param. `makeHref(page)` is
 * called during render to build each link, so the caller stays in control of
 * which other search params to preserve.
 *
 * RTL-aware: in Persian the chevrons read right-to-left, so "previous" uses
 * the right chevron and "next" the left. The numeric pager renders a sliding
 * window of pages around the current page so very long catalogs stay usable.
 * On phones prev/next shrink to their chevrons so the row never wraps.
 */
export async function Pagination({
  page,
  hasNext,
  totalPages,
  makeHref,
  summary,
}: {
  page: number
  hasNext: boolean
  totalPages?: number
  makeHref: (page: number) => string
  /** Range line («نمایش ۱–۲۰ از ۱٬۲۷۲ مشتری»). When given, the pager becomes the
   *  list footer: range at the start, round page buttons centred, icon-only
   *  prev/next (artifact «لیست مشتریان دسکتاپ — طرح الف»). */
  summary?: React.ReactNode
}) {
  const t = await getTranslations('common')
  const numberLocale = (await getLocale()) === 'en' ? 'en-US' : 'fa-IR'
  // If the caller didn't supply totalPages we can still render the simple
  // prev/next pager (used by other pages that haven't been migrated yet).
  const hasTotal = typeof totalPages === 'number' && totalPages > 0
  if (hasTotal) {
    if (totalPages! <= 1) return null
  } else if (page <= 1 && !hasNext) {
    return null
  }

  // Build a sliding window of page numbers (max 7 slots, current centered).
  const pages: (number | '…')[] = []
  if (hasTotal) {
    const tp = totalPages as number
    if (tp <= 7) {
      for (let i = 1; i <= tp; i++) pages.push(i)
    } else {
      const start = Math.max(1, page - 2)
      const end = Math.min(tp, page + 2)
      if (start > 1) {
        pages.push(1)
        if (start > 2) pages.push('…')
      }
      for (let i = start; i <= end; i++) pages.push(i)
      if (end < tp) {
        if (end < tp - 1) pages.push('…')
        pages.push(tp)
      }
    }
  }

  if (summary) {
    return (
      <div className="grid grid-cols-1 items-center gap-2 pt-3 text-[13px] text-[var(--text-secondary)] md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
        <span className="text-center md:text-start">{summary}</span>
        <nav className="flex items-center justify-center gap-1.5" aria-label="pagination">
          <RoundPageLink href={page > 1 ? makeHref(page - 1) : null} label={t('previous')} icon={<ChevronRight className="h-4 w-4" />} />
          {pages.map((p, idx) =>
            p === '…' ? (
              <span key={`gap-${idx}`} aria-hidden="true" className="inline-flex h-10 w-7 items-center justify-center text-xs text-[var(--text-muted)]">…</span>
            ) : (
              <Link
                key={p}
                href={makeHref(p)}
                aria-current={p === page ? 'page' : undefined}
                className={
                  p === page
                    ? 'num-center inline-flex h-10 min-w-10 items-center justify-center rounded-full bg-[var(--text-primary)] px-3 text-[13px] font-semibold tabular-nums text-[var(--bg-base)]'
                    : 'num-center inline-flex h-10 min-w-10 items-center justify-center rounded-full border border-black/[0.08] bg-[var(--bg-elevated)] px-3 text-[13px] tabular-nums text-[var(--text-primary)] shadow-[var(--elev-1)] transition-colors hover:border-black/[0.16]'
                }
              >
                {p.toLocaleString(numberLocale)}
                <LinkPending />
              </Link>
            ),
          )}
          <RoundPageLink
            href={hasNext || (hasTotal && page < (totalPages as number)) ? makeHref(page + 1) : null}
            label={t('next')}
            icon={<ChevronLeft className="h-4 w-4" />}
          />
        </nav>
        <span aria-hidden="true" className="hidden md:block" />
      </div>
    )
  }

  return (
    <nav
      className="flex items-center justify-center gap-1.5 pt-2 sm:gap-2"
      aria-label="pagination"
    >
      <PageLink
        href={page > 1 ? makeHref(page - 1) : null}
        label={t('previous')}
        icon={<ChevronRight className="h-4 w-4" />}
      />

      {hasTotal && pages.map((p, idx) =>
        p === '…' ? (
          <span
            key={`gap-${idx}`}
            className="inline-flex h-9 min-w-9 items-center justify-center px-2 text-xs text-[var(--text-muted)]"
          >
            …
          </span>
        ) : (
          <NumericLink
            key={p}
            href={makeHref(p)}
            page={p}
            current={p === page}
            numberLocale={numberLocale}
          />
        ),
      )}

      {!hasTotal && (
        <span className="text-xs text-[var(--text-muted)]">
          {t('page', { page: page.toLocaleString(numberLocale) })}
        </span>
      )}

      <PageLink
        href={hasNext ? makeHref(page + 1) : (hasTotal && page < (totalPages as number) ? makeHref(page + 1) : null)}
        label={t('next')}
        icon={<ChevronLeft className="h-4 w-4" />}
        iconAfter
      />
    </nav>
  )
}

function NumericLink({
  href,
  page,
  current,
  numberLocale,
}: {
  href: string
  page: number
  current: boolean
  numberLocale: string
}) {
  return (
    <Link
      href={href}
      aria-current={current ? 'page' : undefined}
      className={
        current
          ? 'num-center inline-flex h-9 min-w-9 items-center justify-center rounded-xl bg-[var(--text-primary)] px-3 text-sm font-bold text-[var(--bg-base)] shadow-[var(--shadow-control)]'
          : 'num-center inline-flex h-9 min-w-9 items-center justify-center rounded-xl border border-[var(--border-default)] px-3 text-sm text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
      }
    >
      {page.toLocaleString(numberLocale)}
      <LinkPending />
    </Link>
  )
}

function PageLink({
  href,
  label,
  icon,
  iconAfter = false,
}: {
  href: string | null
  label: string
  icon: React.ReactNode
  iconAfter?: boolean
}) {
  const base =
    'inline-flex h-9 min-w-9 items-center justify-center gap-1.5 rounded-xl border px-2 text-sm transition-colors sm:px-3'
  if (!href) {
    return (
      <span
        className={`${base} cursor-not-allowed border-[var(--border-subtle)] text-[var(--text-muted)] opacity-50`}
      >
        {!iconAfter && icon}
        <span className="sr-only sm:not-sr-only">{label}</span>
        {iconAfter && icon}
      </span>
    )
  }
  return (
    <Link
      href={href}
      className={`${base} border-[var(--border-default)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]`}
    >
      {!iconAfter && icon}
      <span className="sr-only sm:not-sr-only">{label}</span>
      {iconAfter && icon}
      <LinkPending />
    </Link>
  )
}

function RoundPageLink({ href, label, icon }: { href: string | null; label: string; icon: React.ReactNode }) {
  const base = 'inline-flex h-10 w-10 items-center justify-center rounded-full border transition-colors'
  if (!href) {
    return (
      <span aria-disabled="true" aria-label={label} className={`${base} cursor-not-allowed border-black/[0.06] text-[var(--text-muted)] opacity-40`}>
        {icon}
      </span>
    )
  }
  return (
    <Link href={href} aria-label={label} className={`${base} border-black/[0.08] bg-[var(--bg-elevated)] text-[var(--text-primary)] shadow-[var(--elev-1)] hover:border-black/[0.16]`}>
      {icon}
      <LinkPending />
    </Link>
  )
}
