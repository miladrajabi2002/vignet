import Link from 'next/link'
import { ArrowLeft, BarChart3 } from '@/components/ui/icons'
import { BackButton } from '@/components/dashboard/back-button'
import { Skeleton } from '@/components/ui/skeleton'

/**
 * AG-B2 — «عملکرد» is one page: two headline numbers and a link to all the
 * numbers, then the suggestions (with «در انتظار / اعمال‌شده» chips instead
 * of a «سابقه» tab). The full numbers page has a way back here.
 */
export function PerformanceSummary({
  agentId,
  fa,
  conversations,
  resolveRate,
  days,
}: {
  agentId: string
  fa: boolean
  conversations: number
  /** Percent of conversations closed without the owner. */
  resolveRate: number | null
  days: number
}) {
  const nf = new Intl.NumberFormat(fa ? 'fa-IR' : 'en-US')
  return (
    <section className="spatial-surface flex items-stretch overflow-hidden rounded-card" aria-label={fa ? 'خلاصهٔ عملکرد' : 'Performance summary'}>
      <dl className="grid min-w-0 flex-1 grid-cols-2">
        <div className="min-w-0 px-4 py-3.5 sm:px-5">
          <dt className="truncate text-[12px] font-medium text-[var(--text-muted)]">{fa ? `گفتگو در ${nf.format(days)} روز` : `Chats in ${days} days`}</dt>
          <dd className="mt-1 text-xl font-extrabold tabular-nums text-[var(--text-primary)]">{nf.format(conversations)}</dd>
        </div>
        <div className="min-w-0 border-s border-[var(--border-subtle)] px-4 py-3.5 sm:px-5">
          <dt className="truncate text-[12px] font-medium text-[var(--text-muted)]">{fa ? 'حل‌شده بدون شما' : 'Resolved without you'}</dt>
          <dd className="mt-1 text-xl font-extrabold tabular-nums text-[var(--text-primary)]">{resolveRate === null ? '—' : `${nf.format(resolveRate)}${fa ? '٪' : '%'}`}</dd>
        </div>
      </dl>
      <Link
        href={`/agents/${agentId}/analytics`}
        className="flex shrink-0 items-center gap-1.5 border-s border-[var(--border-subtle)] px-4 text-[13px] font-bold text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--focus-ring)] sm:px-5"
      >
        <BarChart3 className="h-4 w-4 max-sm:hidden" aria-hidden="true" />
        {fa ? 'همهٔ آمار' : 'All numbers'}
        <ArrowLeft className="h-4 w-4 ltr:rotate-180" aria-hidden="true" />
      </Link>
    </section>
  )
}

export function PerformanceSummarySkeleton() {
  return (
    <div className="spatial-surface flex h-[4.75rem] items-center gap-6 rounded-card px-5" aria-hidden="true">
      <Skeleton className="h-9 w-28 rounded-lg" />
      <Skeleton delay={-80} className="h-9 w-28 rounded-lg" />
    </div>
  )
}

/** The full numbers page: back to «عملکرد». */
export function PerformanceBack({ agentId, fa }: { agentId: string; fa: boolean }) {
  return <BackButton href={`/agents/${agentId}/improve`} label={fa ? 'عملکرد' : 'Performance'} />
}
