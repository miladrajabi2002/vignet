import { cn } from '@/lib/utils'
import { Skeleton } from '@/components/ui/skeleton'

/**
 * User-dashboard Skeleton Screen building blocks — exact mirrors.
 *
 * Every block copies the wrapper classes of its real counterpart in the
 * (dashboard) segment (`components/dashboard/page-header.tsx`,
 * `panel.tsx`, the overview/conversations/agents/contacts/analytics/
 * appointments/billing/products layouts) and replaces dynamic content
 * with Skeleton blocks sized to the real typography, so the swap from
 * skeleton → content causes no layout shift at all. Same mobile-style
 * shimmer (staggered per card) as «تحلیل و بهبود» and the admin panel.
 */

/* ─────────────────────────── shared page header ─────────────────────────── */

/** Mirrors PageHeader: icon square + title + subtitle + action buttons. */
export function DashboardHeaderSkeleton({
  delay = 0,
  actions = 2,
  compactOnMobile = false,
  phoneActions,
  back = false,
  actionSlot,
  className,
}: {
  delay?: number
  /** A custom end slot instead of the pill actions (a period switch, say). */
  actionSlot?: React.ReactNode
  /** PageHeader's `back`: the round back control, a hairline, and the icon tile from 640px only. */
  back?: boolean
  /** Number of action buttons the real header renders (0-4). */
  actions?: 0 | 1 | 2 | 3 | 4
  /**
   * The real headers pair icon-only squares on phones with labelled pills on
   * `sm+` (the `compactOnMobile` button pattern) — mirror that shrink.
   */
  compactOnMobile?: boolean
  /** Below 768px only the first N actions show (the rest became a floating button). */
  phoneActions?: number
  className?: string
}) {
  return (
    <header className={cn('dashboard-page-header', className)}>
      <div className="grid grid-cols-[minmax(8rem,1fr)_auto] items-center gap-x-3 gap-y-2 sm:flex sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-4">
        <div className="flex min-w-0 items-center gap-3 sm:min-w-[min(100%,17rem)] sm:flex-1 sm:gap-3.5">
          {back && <Skeleton delay={delay} className="h-10 w-10 shrink-0 rounded-full" />}
          {back && <span aria-hidden className="hidden h-8 w-px shrink-0 bg-black/[0.08] sm:block" />}
          <Skeleton delay={delay} className={cn('h-10 w-10 shrink-0 rounded-control sm:h-11 sm:w-11 sm:rounded-control', back && 'max-sm:hidden')} />
          <div className="min-w-0">
            {/* The title line: 20px / 24px type at line-height 1.45. */}
            <div className="flex h-[29px] items-center sm:h-[35px]">
              <Skeleton delay={delay} className="h-6 w-44 max-w-full rounded-lg sm:h-7" />
            </div>
            <div className="mt-0.5 hidden h-[23px] items-center sm:flex">
              <Skeleton delay={delay} className="h-3.5 w-56 max-w-full rounded-md" />
            </div>
          </div>
        </div>
        {actionSlot && <div className="flex min-w-0 items-center justify-end">{actionSlot}</div>}
        {!actionSlot && actions > 0 && (
          <div className="flex min-w-0 flex-nowrap items-center gap-2 overflow-x-auto py-0.5 [scrollbar-width:none] sm:flex-wrap sm:justify-end sm:overflow-visible sm:py-0">
            {Array.from({ length: actions }).map((_, index) => (
              <Skeleton
                key={index}
                delay={delay + index * 60}
                className={cn(
                  'h-11 shrink-0 rounded-btn',
                  compactOnMobile ? 'w-11 sm:w-32' : 'w-32',
                  phoneActions !== undefined && index >= phoneActions && 'max-md:hidden',
                )}
              />
            ))}
          </div>
        )}
        {/* Phones: the subtitle runs under the title and the actions at full width. */}
        <div className="col-span-2 flex h-[23px] items-center sm:hidden">
          <Skeleton delay={delay} className="h-3.5 w-56 max-w-full rounded-md" />
        </div>
      </div>
    </header>
  )
}

/** Mirrors DashboardPanel: title + subtitle + optional action link + body. */
export function DashboardPanelSkeleton({
  delay = 0,
  action = true,
  rows,
  chartHeight,
  className,
  bodyClassName,
  children,
}: {
  delay?: number
  action?: boolean
  /** Row list body (icon + two lines + trailing value per row). */
  rows?: number
  /** Chart body — one block of the given pixel height. */
  chartHeight?: number
  className?: string
  bodyClassName?: string
  /** Custom body blocks (advanced compositions). */
  children?: React.ReactNode
}) {
  return (
    <section className={cn('spatial-surface min-w-0 overflow-hidden rounded-card p-5 sm:p-6', className)}>
      <div className="mb-4 flex items-start justify-between gap-3">
        <div className="space-y-2">
          <Skeleton delay={delay} className="h-4 w-44 max-w-full rounded-md" />
          <Skeleton delay={delay} className="h-3 w-56 max-w-full rounded-md" />
        </div>
        {action && <Skeleton delay={delay} className="h-4 w-20 shrink-0 rounded-md" />}
      </div>
      <div className={bodyClassName}>
        {chartHeight !== undefined ? (
          <Skeleton delay={delay - 60} className="w-full rounded-xl" style={{ height: chartHeight }} />
        ) : rows ? (
          <div className="space-y-3.5">
            {Array.from({ length: rows }).map((_, index) => (
              <div key={index} className="flex items-center gap-3">
                <Skeleton delay={delay + index * 60} className="h-10 w-10 shrink-0 rounded-xl" />
                <div className="min-w-0 flex-1 space-y-2">
                  <Skeleton delay={delay + index * 60} className="h-3.5 w-2/5 rounded-md" />
                  <Skeleton delay={delay + index * 60} className="h-3 w-3/5 rounded-md" />
                </div>
                <Skeleton delay={delay + index * 60} className="h-5 w-14 shrink-0 rounded-full" />
              </div>
            ))}
          </div>
        ) : null}
        {children}
      </div>
    </section>
  )
}

/* ─────────────────────────── conversations blocks ─────────────────────────── */

/**
 * Mirrors the CRM filter bar: the same sticky wrapper + `ui-fbar`
 * container-query bar the real page uses, so the compact row (search +
 * filters button) and the full row (search + selects) swap at the exact same
 * column width — not at a viewport guess.
 */
export function CrmFiltersSkeleton({ delay = 0, selects = 4, filterButton = true }: { delay?: number; selects?: number; /** The compact row's filters button; 'phone' = below 768px only (the inbox). */ filterButton?: boolean | 'phone' }) {
  return (
    <div className="sticky-under-header z-20 rounded-t-card border-b border-[var(--border-subtle)] bg-white p-2.5 md:rounded-none md:p-3">
      <div className="ui-fbar">
        <div className="ui-fbar-compact flex items-center gap-2">
          <Skeleton delay={delay} className="h-11 min-w-0 flex-1 rounded-control" />
          {filterButton && <Skeleton delay={delay - 90} className={cn('h-11 w-11 shrink-0 rounded-control', filterButton === 'phone' && 'md:hidden')} />}
        </div>
        <div className="ui-fbar-full flex-wrap items-center gap-2">
          <Skeleton delay={delay} className="h-11 min-w-[12rem] flex-1 rounded-control" />
          {Array.from({ length: selects }).map((_, index) => (
            <Skeleton key={index} delay={delay + (index + 1) * 60} className="h-11 min-w-40 rounded-control" />
          ))}
        </div>
      </div>
    </div>
  )
}

/* ─────────────────────────── agents blocks ─────────────────────────── */

/** Mirrors the agent card: icon + active badge, title, description, stats, sparkline, footer. */
export function AgentCardSkeleton({ delay = 0 }: { delay?: number }) {
  return (
    <div className="spatial-surface flex flex-col rounded-card p-5">
      <div className="flex items-start justify-between">
        <Skeleton delay={delay} className="h-11 w-11 rounded-2xl" />
        <Skeleton delay={delay} className="h-6 w-16 rounded-full" />
      </div>
      <Skeleton delay={delay} className="mt-4 h-5 w-32 max-w-full rounded-md" />
      <Skeleton delay={delay} className="mt-1 h-3.5 w-full rounded-md" />
      <Skeleton delay={delay - 90} className="mt-1 h-3.5 w-2/3 rounded-md" />
      <div className="mt-4 flex items-center gap-3">
        <Skeleton delay={delay} className="h-3.5 w-10 rounded-full" />
        <Skeleton delay={delay - 90} className="h-3.5 w-10 rounded-full" />
        <Skeleton delay={delay - 180} className="h-3.5 w-10 rounded-full" />
      </div>
      <div className="mt-3 flex items-center gap-2">
        <Skeleton delay={delay} className="h-6 w-28 rounded-md" />
        <Skeleton delay={delay - 90} className="h-3 w-16 rounded-full" />
      </div>
      <div className="mt-4 flex items-center gap-1 border-t border-[var(--border-subtle)] pt-3">
        <Skeleton delay={delay} className="h-6 w-20 rounded-md" />
        <Skeleton delay={delay - 90} className="ms-auto h-3.5 w-14 rounded-full" />
      </div>
    </div>
  )
}

/** Mirrors the agents tip card: icon + bold title + body line. */
export function TipCardSkeleton({ delay = 0 }: { delay?: number }) {
  return (
    <div className="flex items-start gap-3 rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-4">
      <Skeleton delay={delay} className="mt-0.5 h-4 w-4 shrink-0 rounded" />
      <div>
        <Skeleton delay={delay} className="h-4 w-40 max-w-full rounded-md" />
        <Skeleton delay={delay - 90} className="mt-1.5 h-3 w-72 max-w-full rounded-md" />
      </div>
    </div>
  )
}

/* ─────────────────────────── contacts blocks ─────────────────────────── */

/** Mirrors the desktop contacts list (ListView, md+): the column header, then the rows. */
export function ContactsListSkeleton({
  delay = 0,
  rows = 6,
  className,
}: {
  delay?: number
  rows?: number
  className?: string
}) {
  return (
    <div className={className}>
      <div className="flex min-h-10 items-center gap-3 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 sm:px-5">
        <span className="h-[18px] w-[18px] shrink-0" />
        <span className="min-w-0 flex-1"><Skeleton delay={delay} className="h-3 w-12 rounded-full" /></span>
        <span className="w-[9.5rem] shrink-0"><Skeleton delay={delay - 30} className="h-3 w-12 rounded-full" /></span>
        <span className="hidden w-44 shrink-0 xl:flex"><Skeleton delay={delay - 60} className="h-3 w-20 rounded-full" /></span>
        <span className="hidden w-28 shrink-0 lg:flex"><Skeleton delay={delay - 90} className="h-3 w-14 rounded-full" /></span>
        <span className="hidden w-16 shrink-0 xl:block"><Skeleton delay={delay - 120} className="h-3 w-12 rounded-full" /></span>
        <span className="w-28 shrink-0"><Skeleton delay={delay - 150} className="h-3 w-16 rounded-full" /></span>
      </div>
      <div className="divide-y divide-[var(--border-subtle)]">
        {Array.from({ length: rows }).map((_, index) => (
          <ContactRowSkeleton key={index} delay={delay + index * 60} />
        ))}
      </div>
    </div>
  )
}

/** Mirrors a desktop contacts row: (hover) checkbox, picture, name over the handle, stage select, buying chance, channels, conversations, last seen. */
export function ContactRowSkeleton({ delay = 0 }: { delay?: number }) {
  return (
    <div className="flex min-h-16 items-center gap-3 px-4 py-2.5 sm:px-5">
      <span className="h-[18px] w-[18px] shrink-0" />
      <span className="flex min-w-0 flex-1 items-center gap-3">
        <Skeleton delay={delay} className="h-9 w-9 shrink-0 rounded-full" />
        <span className="min-w-0 flex-1">
          <Skeleton delay={delay} className="h-3.5 w-32 max-w-full rounded-md" />
          <Skeleton delay={delay - 60} className="mt-2 h-3 w-24 max-w-full rounded-full" />
        </span>
      </span>
      <span className="w-[9.5rem] shrink-0"><Skeleton delay={delay - 90} className="h-9 w-28 rounded-full" /></span>
      <span className="hidden w-44 shrink-0 items-center gap-2 xl:flex">
        <Skeleton delay={delay - 120} className="h-[5px] w-12 rounded-full" />
        <Skeleton delay={delay - 120} className="h-3 w-16 rounded-full" />
      </span>
      <span className="hidden w-28 shrink-0 items-center lg:flex">
        <Skeleton delay={delay - 150} className="h-[22px] w-[22px] rounded-full" />
        <Skeleton delay={delay - 170} className="-ms-1.5 h-[22px] w-[22px] rounded-full" />
      </span>
      <span className="hidden w-16 shrink-0 xl:block"><Skeleton delay={delay - 190} className="h-3.5 w-6 rounded-md" /></span>
      <span className="w-28 shrink-0"><Skeleton delay={delay - 210} className="h-3 w-16 rounded-full" /></span>
    </div>
  )
}

/* ─────────────────────────── appointments blocks ─────────────────────────── */

/** Mirrors the day-picker strip: 7 day tiles. */
export function DayPickerSkeleton({ delay = 0 }: { delay?: number }) {
  return (
    <div className="mt-3 grid grid-cols-7 gap-1.5 sm:gap-2">
      {Array.from({ length: 7 }).map((_, index) => (
        <div key={index} className="rounded-xl border border-[var(--border-subtle)] p-2 text-center">
          <Skeleton delay={delay + index * 60} className="mx-auto h-2.5 w-6 rounded-md" />
          <Skeleton delay={delay + index * 60} className="mx-auto mt-1.5 h-5 w-8 rounded-lg" />
        </div>
      ))}
    </div>
  )
}

/** Mirrors a booked-slot row: icon + name/time + action button. */
export function SlotRowSkeleton({ delay = 0 }: { delay?: number }) {
  return (
    <div className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-3 rounded-2xl border bg-[var(--bg-base)] p-3.5 sm:grid-cols-[auto_minmax(0,1fr)_auto] sm:gap-4 sm:p-4">
      <Skeleton delay={delay} className="h-9 w-9 rounded-xl" />
      <div className="min-w-0 space-y-2">
        <Skeleton delay={delay} className="h-4 w-36 max-w-full rounded-md" />
        <Skeleton delay={delay - 90} className="h-3 w-24 max-w-full rounded-full" />
      </div>
      <Skeleton delay={delay - 180} className="hidden h-8 w-24 rounded-xl sm:block" />
    </div>
  )
}

/** Mirrors a paid plan card: name + price + feature lines + button. */
export function PlanTileSkeleton({ delay = 0, featured = false }: { delay?: number; featured?: boolean }) {
  return (
    <div className={cn('spatial-surface flex flex-col rounded-card p-5', featured && 'ring-1 ring-[var(--border-strong)]')}>
      <Skeleton delay={delay} className="h-5 w-28 rounded-md" />
      <Skeleton delay={delay - 90} className="mt-3 h-8 w-32 rounded-lg" />
      <div className="mt-4 space-y-2.5">
        {Array.from({ length: 4 }).map((_, index) => (
          <div key={index} className="flex items-center gap-2">
            <Skeleton delay={delay + index * 60} className="h-3.5 w-3.5 shrink-0 rounded-full" />
            <Skeleton delay={delay + index * 60} className="h-3.5 w-40 max-w-full rounded-full" />
          </div>
        ))}
      </div>
      <Skeleton delay={delay - 180} className="mt-5 h-11 w-full rounded-xl" />
    </div>
  )
}

/* ─────────────────────────── products blocks ─────────────────────────── */

/**
 * Mirrors SectionHead + SectionTabs (components/dashboard/section-head.tsx):
 * no card — the ink tile, title and one-line summary sit on the canvas
 * (`.pageh.tabbed`), the section's actions at the end (quiet round buttons
 * on phones), then the tab strip with its own hairline (`.section-tabs`).
 */
export function SectionHeadSkeleton({
  delay = 0,
  tabs = 3,
  actions = [],
  tight = true,
}: {
  delay?: number
  tabs?: number
  /** One entry per action, from sm up: 'icon' (a 44px square), 'label' (a labelled pill) or 'desktop' (a labelled pill from 768px, gone on phones). */
  actions?: Array<'icon' | 'label' | 'desktop'>
  /** SectionTabs' `tight` (the commerce head). */
  tight?: boolean
}) {
  return (
    <div aria-hidden="true">
      <div className="pageh tabbed">
        <Skeleton delay={delay} className="h-10 w-10 shrink-0 rounded-control sm:h-11 sm:w-11 sm:rounded-control" />
        <div className="pageh-main">
          <div className="flex h-[29px] items-center sm:h-[35px]">
            <Skeleton delay={delay} className="h-6 w-28 rounded-lg sm:h-7" />
          </div>
          <div className="mt-0.5 flex h-[22px] items-center sm:h-[23px]">
            <Skeleton delay={delay - 80} className="h-3 w-48 max-w-full rounded-full" />
          </div>
        </div>
        {actions.length > 0 && (
          <div className="pageh-acts">
            {actions.map((kind, index) => (
              <Skeleton
                key={index}
                delay={delay + index * 60}
                className={cn(
                  'shrink-0 rounded-full',
                  kind === 'desktop' ? 'hidden h-11 w-32 md:block' : 'h-10 w-10 sm:h-11',
                  kind === 'icon' && 'sm:w-11',
                  kind === 'label' && 'sm:w-32',
                )}
              />
            ))}
          </div>
        )}
      </div>
      <SectionTabStripSkeleton delay={delay} tabs={tabs} className={tight ? '!mt-1' : undefined} />
    </div>
  )
}

/** Mirrors SectionTabs: the strip of tabs over its hairline (`.section-tabs`, app/globals.css), each an optional icon, a label and an optional count. */
export function SectionTabStripSkeleton({
  delay = 0,
  tabs = 2,
  icons = true,
  counts = false,
  className,
}: {
  delay?: number
  tabs?: number
  icons?: boolean
  counts?: boolean
  className?: string
}) {
  return (
    <div data-static="" aria-hidden="true" className={cn('section-tabs flex min-w-0 items-stretch', className)}>
      <div className="section-tabs-row flex-1">
        {Array.from({ length: tabs }).map((_, index) => (
          <span key={index} className="section-tab">
            {icons && <Skeleton delay={delay + index * 60} className="size-4 shrink-0 rounded-md" />}
            <Skeleton delay={delay + index * 60} className="h-3.5 w-14 rounded-full" />
            {counts && <Skeleton delay={delay - 20 + index * 60} className="h-3 w-5 rounded-full" />}
          </span>
        ))}
      </div>
    </div>
  )
}

/** Mirrors KpiLine (components/ui/kpi-line.tsx): one framed row of numbers over their labels. */
export function KpiLineSkeleton({ delay = 0, count = 3, className }: { delay?: number; count?: number; className?: string }) {
  return (
    <div aria-hidden="true" className={cn('kpi-line', className)}>
      {Array.from({ length: count }).map((_, index) => (
        <div key={index} className="flex min-w-0 flex-col items-center px-1.5 py-2 sm:px-3 sm:py-2.5">
          <span className="flex h-6 items-center sm:h-7">
            <Skeleton delay={delay + index * 60} className="h-5 w-10 max-w-full rounded-md" />
          </span>
          <span className="flex h-[18px] items-center sm:h-5">
            <Skeleton delay={delay - 40 + index * 60} className="h-3 w-14 max-w-full rounded-full" />
          </span>
        </div>
      ))}
    </div>
  )
}

/**
 * Mirrors the sales head (products / orders / requests) with the tab's own
 * buttons: products has New (from 768px; a floating button on phones),
 * categories and the bulk-delete menu.
 */
export function CommerceTabsSkeleton({ delay = 0, actions = [] }: { delay?: number; actions?: Array<'icon' | 'label' | 'desktop'> }) {
  return <SectionHeadSkeleton delay={delay} tabs={3} actions={actions} />
}

/** Mirrors a product card: image area + title + price + footer actions. */
export function ProductCardSkeleton({ delay = 0 }: { delay?: number }) {
  return (
    <div className="spatial-surface group relative flex flex-row overflow-hidden rounded-card sm:flex-col">
      {/* Phones: square thumb at the start; sm+: full-bleed video banner. */}
      <Skeleton
        delay={delay}
        className="m-3 me-0 size-20 shrink-0 rounded-2xl sm:m-0 sm:aspect-video sm:size-auto sm:rounded-none"
      />
      <div className="flex min-w-0 flex-1 flex-col p-3 sm:p-4">
        <Skeleton delay={delay - 60} className="h-4 w-3/4 max-w-full rounded-md" />
        <Skeleton delay={delay - 120} className="mt-1.5 h-4 w-1/2 max-w-full rounded-md" />
        <Skeleton delay={delay - 180} className="mt-2 h-3 w-2/5 max-w-full rounded-full" />
        <div className="mt-auto flex items-baseline gap-2 pt-2 sm:pt-4">
          <Skeleton delay={delay - 240} className="h-5 w-16 max-w-full rounded-md" />
        </div>
        <div className="mt-2 flex items-center justify-between gap-2">
          <Skeleton delay={delay - 300} className="h-3 w-14 rounded-full" />
          <div className="flex items-center gap-2">
            <Skeleton delay={delay - 360} className="h-11 w-16 rounded-xl sm:h-9" />
            <Skeleton delay={delay - 420} className="h-11 w-11 rounded-xl sm:h-9 sm:w-9" />
          </div>
        </div>
      </div>
    </div>
  )
}

/**
 * /overview below the KPI strip, as OverviewLower draws it: the bank card
 * (300px, card ratio) beside the agent's permissions, then the trend beside
 * the connections. Under lg the rows dissolve into one column in this
 * order: card, permissions, connections, trend.
 */
export function OverviewLowerSkeleton({ delay = 0, className }: { delay?: number; className?: string }) {
  return (
    <div aria-hidden className={cn('flex flex-col gap-3.5 lg:gap-4', className)}>
      <div className="flex flex-col gap-3.5 lg:flex-row lg:gap-4">
        <div className="mx-auto w-[300px] max-w-full shrink-0 lg:mx-0 lg:flex lg:flex-col lg:justify-center">
          <Skeleton delay={delay} className="aspect-[1.586] w-full rounded-control" />
          <div className="mt-2 flex items-center justify-between gap-3 px-1">
            <Skeleton delay={delay - 60} className="h-3 w-28 rounded-full" />
            <Skeleton delay={delay - 60} className="h-3 w-12 rounded-full" />
          </div>
        </div>
        <DashboardPanelSkeleton delay={delay - 130} action={false} className="lg:flex-1">
          <div className="grid gap-2.5 sm:grid-cols-2">
            {Array.from({ length: 4 }).map((_, index) => (
              <div key={index} className="flex items-center gap-3 rounded-2xl border border-[var(--border-subtle)] px-3 py-2.5">
                <div className="min-w-0 flex-1 space-y-1.5">
                  <Skeleton delay={delay - 130 + index * 50} className="h-3.5 w-28 max-w-full rounded-md" />
                  <Skeleton delay={delay - 150 + index * 50} className="h-3 w-36 max-w-full rounded-full" />
                </div>
                <Skeleton delay={delay - 170 + index * 50} className="h-6 w-11 shrink-0 rounded-full" />
              </div>
            ))}
          </div>
        </DashboardPanelSkeleton>
      </div>
      <div className="flex flex-col gap-3.5 lg:grid lg:grid-cols-12 lg:items-stretch lg:gap-4">
        <DashboardPanelSkeleton delay={delay - 200} chartHeight={190} className="max-lg:order-2 lg:col-span-7" />
        <DashboardPanelSkeleton delay={delay - 260} rows={4} className="max-lg:order-1 lg:col-span-5" />
      </div>
    </div>
  )
}
