import { cn } from '@/lib/utils'
import { setupStepsFor } from '@/lib/onboarding/setup-steps'
import { ORDER_ROW_GRID } from '@/components/products/order-row-grid'
import { Skeleton } from '@/components/ui/skeleton'
import { LoadingBlock } from '@/components/ui/spinner'
import { SetupCard, SetupStage } from '@/components/onboarding/setup-frame'
import { DashboardHeaderSkeleton } from '@/components/dashboard/dashboard-skeletons'

/**
 * Route skeletons for the remaining user-dashboard pages: integrations,
 * instagram (manager + forms), services, settings, menu, vigento,
 * onboarding, contact/conversation detail, products detail + orders +
 * categories + new. Exact mirrors of each page's wrappers and cards,
 * sharing the mobile-style shimmer primitive.
 */

/* ── Integrations page ── */

/** Mirrors a channel tile on /integrations: icon + status + name + desc. */
export function ChannelTileSkeleton({ delay = 0 }: { delay?: number }) {
  return (
    <div className="spatial-surface group flex flex-col gap-3 rounded-card p-5">
      <div className="flex items-center justify-between">
        <Skeleton delay={delay} className="h-10 w-10 rounded-xl" />
        <Skeleton delay={delay} className="h-4 w-20 rounded-md" />
      </div>
      <div className="space-y-1.5">
        <Skeleton delay={delay} className="h-4 w-24 max-w-full rounded-md" />
        <Skeleton delay={delay} className="h-3.5 w-40 max-w-full rounded-md" />
      </div>
    </div>
  )
}

/** Mirrors the "کانال‌ها" section heading row with its management link. */
export function SectionHeadingRowSkeleton({ delay = 0 }: { delay?: number }) {
  return (
    <div className="flex items-center justify-between pt-2">
      <Skeleton delay={delay} className="h-4 w-20 rounded-md" />
      <div className="flex items-center gap-1">
        <Skeleton delay={delay} className="h-3.5 w-24 rounded-md" />
        <Skeleton delay={delay} className="h-3.5 w-3.5 rounded-md" />
      </div>
    </div>
  )
}

/** Mirrors the store row on /integrations: the tinted store icon, name over its state line, the status chip and the arrow. */
export function StoreLinkRowSkeleton({ delay = 0 }: { delay?: number }) {
  return (
    <div className="spatial-surface flex flex-wrap items-center gap-4 rounded-card p-4 sm:p-5">
      <Skeleton delay={delay} className="size-11 shrink-0 rounded-xl" />
      <span className="min-w-0 flex-1 space-y-2">
        <Skeleton delay={delay} className="h-4 w-40 max-w-full rounded-md" />
        <Skeleton delay={delay - 60} className="h-3 w-56 max-w-full rounded-full" />
      </span>
      <Skeleton delay={delay - 90} className="h-6 w-20 shrink-0 rounded-full" />
      <Skeleton delay={delay - 120} className="h-4 w-4 shrink-0 rounded" />
    </div>
  )
}

/* ── Instagram automation form (new / edit) ── */

/**
 * Mirrors components/instagram/automation-form.tsx: the page header with its
 * back button, the دایرکت / کامنت / استوری switch (create only), then the
 * fields column (step chips, the section cards, the sticky save dock) beside
 * the iPhone preview, which only exists from 1024px.
 */
export function AutomationFormSkeleton({ delay = 0, create = false }: { delay?: number; create?: boolean }) {
  return (
    <div className="mx-auto max-w-none space-y-5">
      <DashboardHeaderSkeleton back actions={0} delay={delay} />
      {create && (
        <div className="grid grid-cols-3 gap-1 rounded-control bg-black/[0.055] p-1">
          {[0, 1, 2].map((index) => (
            <div key={index} className={cn('flex min-h-12 items-center justify-center gap-2 rounded-[calc(var(--radius-control)-0.25rem)]', index === 0 && 'bg-white shadow-[var(--shadow-xs)]')}>
              <Skeleton delay={delay - 40 + index * 60} className="h-4 w-4 rounded-md" />
              <Skeleton delay={delay - 40 + index * 60} className="h-3.5 w-14 rounded-md" />
            </div>
          ))}
        </div>
      )}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1.1fr_0.9fr]">
        <div className="space-y-6">
          <div className="-mx-1 flex gap-1.5 rounded-2xl border border-[var(--border-subtle)] bg-white p-1.5 shadow-[var(--elev-1)] lg:mx-0">
            {[0, 1, 2, 3].map((index) => (
              <div key={index} className={cn('flex min-h-10 flex-[1_0_auto] items-center justify-center rounded-xl px-3', index === 0 && 'bg-[var(--text-primary)]/[0.08]')}>
                <Skeleton delay={delay - 80 + index * 40} className="h-3.5 w-12 rounded-md" />
              </div>
            ))}
          </div>
          {[
            { title: 'w-28', rows: [{ label: 'w-20', field: 'h-11' }] },
            { title: 'w-24', rows: [{ label: 'w-24', field: 'h-11' }, { label: 'w-32', field: 'h-24' }] },
            { title: 'w-20', rows: [{ label: 'w-28', field: 'h-24' }] },
          ].map((section, sectionIndex) => (
            <div key={sectionIndex} className="spatial-surface space-y-4 rounded-card p-5 sm:p-6">
              <div className="flex items-center gap-2.5">
                <Skeleton delay={delay - 120 - sectionIndex * 80} className="h-8 w-8 rounded-xl" />
                <Skeleton delay={delay - 120 - sectionIndex * 80} className={cn('h-4 rounded-md', section.title)} />
              </div>
              {section.rows.map((row, rowIndex) => (
                <div key={rowIndex} className="space-y-1.5">
                  <Skeleton delay={delay - 140 - sectionIndex * 80} className={cn('h-3 rounded-md', row.label)} />
                  <Skeleton delay={delay - 140 - sectionIndex * 80} className={cn('w-full rounded-xl', row.field)} />
                </div>
              ))}
            </div>
          ))}
          <div className="rounded-card border border-black/[0.07] bg-white p-1.5 shadow-[var(--elev-2)] sm:p-2">
            <div className="flex items-center gap-1.5 sm:gap-2">
              <Skeleton delay={delay - 400} className="h-11 w-28 shrink-0 rounded-control lg:hidden" />
              <Skeleton delay={delay - 400} className="hidden h-3.5 w-48 rounded-md lg:block" />
              <span className="hidden flex-1 lg:block" />
              <Skeleton delay={delay - 400} className="hidden h-11 w-20 shrink-0 rounded-control sm:block" />
              <Skeleton delay={delay - 400} className="h-11 flex-1 rounded-control lg:w-36 lg:flex-none" />
            </div>
          </div>
        </div>
        <div className="hidden lg:block">
          <div className="mx-auto w-[18rem] space-y-3">
            <Skeleton delay={delay - 160} className="mx-auto h-9 w-56 rounded-full" />
            <Skeleton delay={delay - 200} className="aspect-[9/19] w-full rounded-[2.75rem]" />
          </div>
        </div>
      </div>
    </div>
  )
}

/* ── Vigento workspace ── */

/** Mirrors VigentoWorkspace: chat section + capability sidebar cards
 *  (19rem aside beside the chat at xl, matching the source typo class). */
export function VigentoWorkspaceSkeleton({ delay = 0 }: { delay?: number }) {
  // Mirrors components/vigento/vigento-chat.tsx: one-line header with history
  // and new-chat icons, the greeting with four starter rows, then the composer.
  // On phones it covers the panel chrome just like the page does.
  return (
    <div className="fixed inset-x-0 top-0 z-[60] flex h-dvh flex-col bg-[var(--bg-base)] md:relative md:z-auto md:h-[calc(100dvh-8.75rem)] md:min-h-[32rem] md:overflow-hidden md:rounded-sheet md:border md:border-black/[0.07] md:bg-white md:shadow-[var(--elev-2)] xl:h-[calc(100dvh-9.75rem)]" aria-busy="true">
      <div className="flex shrink-0 items-center gap-1 border-b border-[var(--border-subtle)] px-2 pb-1.5 pt-[max(0.5rem,env(safe-area-inset-top))] md:px-3 md:py-2">
        <Skeleton delay={delay} className="m-1.5 h-8 w-8 shrink-0 rounded-full md:hidden" />
        <Skeleton delay={delay} className="mx-2 h-4 w-28 rounded-md" />
        <span className="flex-1" />
        <Skeleton delay={delay} className="m-1.5 h-8 w-8 shrink-0 rounded-full" />
        <Skeleton delay={delay} className="m-1.5 h-8 w-8 shrink-0 rounded-full" />
      </div>
      <div className="min-h-0 flex-1 overflow-hidden">
        <div className="mx-auto w-full max-w-3xl px-4 pt-7 md:px-6 md:pt-10">
          <Skeleton delay={delay} className="h-7 w-44 rounded-lg" />
          <Skeleton delay={delay - 60} className="mt-2.5 h-4 w-72 max-w-full rounded-md" />
          <div className="mt-5 divide-y divide-[var(--border-subtle)] overflow-hidden rounded-[1.125rem] border border-black/[0.07] bg-white">
            {[0, 1, 2, 3].map((index) => (
              <div key={index} className="flex min-h-14 items-center gap-3 px-3.5 py-3">
                <Skeleton delay={delay - 80 + index * 60} className="h-9 w-9 shrink-0 rounded-xl" />
                <Skeleton delay={delay - 80 + index * 60} className="h-4 rounded-md" style={{ width: `${62 - index * 7}%` }} />
              </div>
            ))}
          </div>
        </div>
      </div>
      <div className="shrink-0 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-2 md:px-6 md:pb-5">
        <div className="mx-auto flex w-full max-w-3xl items-center gap-1 rounded-[1.5rem] border border-black/[0.09] bg-white p-1.5">
          <Skeleton delay={delay - 120} className="h-11 w-11 shrink-0 rounded-full" />
          <Skeleton delay={delay - 120} className="mx-2 h-4 w-40 rounded-md" />
        </div>
      </div>
    </div>
  )
}

/** Mirrors the sticky services search bar (mobile wrapper included). */
export function SearchBarSkeleton({ delay = 0, className }: { delay?: number; className?: string }) {
  return (
    <div className={cn('sticky-under-header z-20 -mx-1 rounded-2xl border border-[var(--border-subtle)] bg-[color:color-mix(in_srgb,var(--bg-base)_95%,transparent)] p-2 shadow-sm backdrop-blur-xl md:mx-0 md:border-0 md:bg-transparent md:shadow-none', className)}>
      <Skeleton delay={delay} className="h-11 w-full rounded-xl" />
    </div>
  )
}

/* ── Settings page ── */

/** Mirrors BusinessSettings: "active now" card + the form cards. */
export function BusinessProfileSkeleton({ delay = 0 }: { delay?: number }) {
  return (
    <div className="space-y-4">
      <section className="spatial-surface space-y-4 rounded-card p-4 sm:p-5">
        <div className="flex items-start gap-3">
          <Skeleton delay={delay} className="h-11 w-11 shrink-0 rounded-2xl" />
          <div className="space-y-2">
            <Skeleton delay={delay} className="h-3 w-16 rounded-md" />
            <Skeleton delay={delay} className="h-5 w-52 max-w-full rounded-md" />
          </div>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {[0, 1].map((index) => <Skeleton key={index} delay={delay + index * 60} className="h-9 w-32 rounded-xl" />)}
        </div>
      </section>
      <section className="spatial-surface space-y-3 rounded-card p-4 sm:p-5">
        <Skeleton delay={delay} className="h-5 w-28 rounded-md" />
        <Skeleton delay={delay} className="h-12 w-full rounded-2xl" />
      </section>
      <section className="spatial-surface space-y-3 rounded-card p-4 sm:p-5">
        <Skeleton delay={delay} className="h-5 w-32 rounded-md" />
        <div className="grid gap-2 sm:grid-cols-2">
          {[0, 1, 2, 3].map((index) => <Skeleton key={index} delay={delay + index * 60} className="h-[4.75rem] w-full rounded-2xl" />)}
        </div>
      </section>
    </div>
  )
}

/* ── Onboarding ── */

/** Route fallback for /onboarding: the setup card frame with a spinner inside. */
export function OnboardingFlowSkeleton({ delay = 0 }: { delay?: number }) {
  // The setup card itself (same box as the real one) with its top bar.
  return (
    <SetupStage>
      <SetupCard>
        <div className="flex items-center gap-3 px-4 pb-2 pt-3.5 lg:px-8 lg:pb-3 lg:pt-6">
          <span className="h-10 w-10" />
          <div className="flex flex-1 gap-1.5">
            {setupStepsFor(null).map((phase) => <Skeleton key={phase} delay={delay} className="h-1 flex-1 rounded-full" />)}
          </div>
          <Skeleton delay={delay} className="h-3 w-16 rounded-md" />
        </div>
        {/* The step is not known here (setup resumes where the owner left
            off), so the body is a spinner rather than a guess at step 1. The
            footer keeps its height so the card does not resize on arrival. */}
        <LoadingBlock className="flex-1" minHeight={320} size={22} />
        <div aria-hidden className="flex justify-end border-t border-[var(--border-subtle)] px-4 py-3 lg:px-8 lg:py-4">
          <span className="h-[52px]" />
        </div>
      </SetupCard>
    </SetupStage>
  )
}

/* ── Products ── */

/** Mirrors CategoryTree rows: indent + name + count + actions. */
export function CategoryRowSkeleton({ delay = 0, depth = 0 }: { delay?: number; depth?: number }) {
  return (
    <div
      className="flex min-w-0 items-center gap-2 rounded-card border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-2.5 shadow-[var(--elev-1)] sm:p-3"
      style={{ marginInlineStart: Math.min(depth, 3) * 10 }}
    >
      <Skeleton delay={delay} className="h-10 w-10 shrink-0 rounded-xl" />
      <div className="min-w-0 flex-1 space-y-1.5">
        <Skeleton delay={delay} className="h-4 w-28 max-w-full rounded-md" />
        <Skeleton delay={delay} className="h-3 w-20 rounded-md" />
      </div>
      <span className="grid h-11 w-11 shrink-0 place-items-center">
        <Skeleton delay={delay} className="h-5 w-5 rounded-md" />
      </span>
      <span className="grid h-11 w-11 shrink-0 place-items-center">
        <Skeleton delay={delay - 70} className="h-5 w-5 rounded-md" />
      </span>
    </div>
  )
}

/**
 * Mirrors components/products/product-form.tsx: the section chips (phones
 * and tablets), then on wide screens two columns: photos and details beside
 * price and status (340px); on phones the same cards in one column. The
 * floating save dock closes it. `edit` adds the product summary row on top.
 */
export function ProductFormSkeleton({ delay = 0, edit = false }: { delay?: number; edit?: boolean }) {
  const card = 'spatial-surface rounded-card p-4 sm:p-5'
  return (
    <div className="space-y-4">
      {edit && (
        <div className="flex items-center gap-3.5">
          <Skeleton delay={delay} className="h-[76px] w-[76px] shrink-0 rounded-[18px] md:h-[60px] md:w-[60px] md:rounded-2xl" />
          <div className="min-w-0 space-y-2">
            <Skeleton delay={delay} className="h-5 w-40 max-w-full rounded-md" />
            <div className="flex gap-1.5">
              <Skeleton delay={delay} className="h-[26px] w-14 rounded-full" />
              <Skeleton delay={delay} className="h-[26px] w-16 rounded-full" />
            </div>
          </div>
        </div>
      )}
      <div className="-mx-1 flex gap-1.5 overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-white p-1.5 shadow-[var(--elev-1)] lg:hidden">
        {[0, 1, 2, 3].map((index) => (
          <div key={index} className={cn('flex min-h-10 flex-[1_0_auto] items-center justify-center rounded-xl px-3', index === 0 && 'bg-[var(--text-primary)]/[0.08]')}>
            <Skeleton delay={delay - 40 + index * 40} className="h-3.5 w-16 rounded-md" />
          </div>
        ))}
      </div>
      <div className="flex flex-col gap-3 md:gap-4 lg:grid lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start lg:gap-5">
        <div className="flex flex-col gap-3 md:gap-4 lg:gap-5">
          <div className={card}>
            <Skeleton delay={delay - 80} className="h-4 w-28 rounded-md" />
            <Skeleton delay={delay - 80} className="mt-2.5 h-3 w-64 max-w-full rounded-md" />
            <div className="mt-3 grid place-items-center gap-2.5 rounded-2xl border-2 border-dashed border-[var(--border-default)] px-4 py-7">
              <Skeleton delay={delay - 100} className="h-8 w-8 rounded-lg" />
              <Skeleton delay={delay - 100} className="h-4 w-36 rounded-md" />
              <Skeleton delay={delay - 100} className="h-3 w-52 max-w-full rounded-md" />
              <Skeleton delay={delay - 100} className="mt-1 h-11 w-36 rounded-control" />
            </div>
            <div className="mt-3 flex gap-2">
              <Skeleton delay={delay - 120} className="h-11 flex-1 rounded-control" />
              <Skeleton delay={delay - 120} className="h-11 w-11 shrink-0 rounded-control" />
            </div>
          </div>
          <div className={cn(card, 'space-y-4')}>
            <Skeleton delay={delay - 160} className="h-4 w-24 rounded-md" />
            <div className="space-y-1.5">
              <Skeleton delay={delay - 180} className="h-3 w-20 rounded-md" />
              <Skeleton delay={delay - 180} className="h-11 w-full rounded-control" />
            </div>
            <div className="space-y-1.5">
              <Skeleton delay={delay - 200} className="h-3 w-24 rounded-md" />
              <Skeleton delay={delay - 200} className="h-[170px] w-full rounded-control" />
            </div>
          </div>
        </div>
        <div className="flex flex-col gap-3 md:gap-4 lg:gap-5">
          <div className={card}>
            <Skeleton delay={delay - 240} className="h-4 w-28 rounded-md" />
            <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-1">
              <Skeleton delay={delay - 260} className="h-11 w-full rounded-control" />
              <Skeleton delay={delay - 260} className="h-11 w-full rounded-control" />
            </div>
          </div>
          <div className={card}>
            <div className="flex items-center justify-between gap-3">
              <Skeleton delay={delay - 300} className="h-4 w-14 rounded-md" />
              <Skeleton delay={delay - 300} className="h-6 w-11 rounded-full" />
            </div>
            <Skeleton delay={delay - 300} className="mt-2.5 h-3 w-56 max-w-full rounded-md" />
          </div>
        </div>
      </div>
      {/* The save dock: bare buttons over the page colour on phones, a white bar from 768px. */}
      <div className="flex items-center gap-2 md:rounded-2xl md:border md:border-black/[0.07] md:bg-white md:p-2 md:ps-4 md:shadow-[var(--elev-2)]">
        <span className="hidden min-w-0 flex-1 md:block">
          <Skeleton delay={delay - 340} className="h-3.5 w-40 max-w-full rounded-md" />
        </span>
        <Skeleton delay={delay - 340} className="hidden h-11 w-20 shrink-0 rounded-btn md:block" />
        <Skeleton delay={delay - 340} className="h-11 flex-1 rounded-btn md:w-32 md:flex-none" />
      </div>
    </div>
  )
}

/* ── Orders ── */

/** Mirrors OrdersSearchForm: one sticky card, the search over a row of status chips. */
export function OrdersSearchSkeleton({ delay = 0 }: { delay?: number }) {
  return (
    <div className="sticky-under-header z-20">
      <div className="spatial-surface space-y-2 rounded-card !bg-white p-2.5 shadow-[var(--elev-1)] md:p-3.5 md:shadow-[var(--shadow-card)]">
        <Skeleton delay={delay} className="h-11 w-full rounded-control" />
        <div className="flex gap-1.5 overflow-hidden py-0.5">
          {[10, 16, 14, 18, 14].map((width, index) => (
            <Skeleton key={index} delay={delay - 60 - index * 40} className="h-9 shrink-0 rounded-full" style={{ width: `${width * 4 + 28}px` }} />
          ))}
        </div>
      </div>
    </div>
  )
}

/** Mirrors the desktop orders table (7 columns × N rows). */
export function OrdersTableSkeleton({ delay = 0, rows = 8 }: { delay?: number; rows?: number }) {
  // Mirrors the desktop orders list: a header row, then one compact line per order.
  const widths = ['w-20', 'w-28', 'w-36', 'w-16', 'w-20', 'w-24']
  return (
    <section className="spatial-surface hidden overflow-hidden rounded-card !bg-white md:block">
      <div className={cn(ORDER_ROW_GRID, 'border-b border-[var(--border-subtle)] bg-[var(--bg-muted)] px-4 py-3 sm:px-5')}>
        {widths.map((width, col) => (
          <Skeleton key={col} delay={delay} className={cn('h-3.5 w-14 rounded-md', col === 2 && 'hidden lg:block', col >= 4 && 'justify-self-end')} />
        ))}
        <span aria-hidden="true" />
      </div>
      <div className="divide-y divide-[var(--border-subtle)]">
        {Array.from({ length: rows }).map((_, row) => (
          <div key={row} className={cn(ORDER_ROW_GRID, 'px-4 py-3.5 sm:px-5')}>
            {widths.map((width, col) => (
              <Skeleton
                key={col}
                delay={delay + row * 60 - col * 20}
                className={cn('h-4 max-w-full rounded-md', width, col === 2 && 'hidden lg:block', col === 3 && 'h-6 rounded-full', col >= 4 && 'justify-self-end')}
              />
            ))}
            <span aria-hidden="true" />
          </div>
        ))}
      </div>
    </section>
  )
}

/** Mirrors the phone order card (OrderEntry · card): number, customer and status, then amount and date on a tinted strip. */
export function MobileOrderCardSkeleton({ delay = 0 }: { delay?: number }) {
  return (
    <div className="spatial-surface overflow-hidden rounded-card !bg-white p-4 md:hidden">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <Skeleton delay={delay} className="mt-1 h-4 w-20 rounded-md" />
              <Skeleton delay={delay - 40} className="mt-2.5 h-3.5 w-32 max-w-full rounded-md" />
            </div>
            <Skeleton delay={delay - 60} className="h-6 w-20 shrink-0 rounded-full" />
          </div>
          <div className="mt-4 grid grid-cols-2 gap-2 rounded-xl bg-black/[0.025] p-3">
            {[0, 1].map((index) => (
              <div key={index} className="min-w-0">
                <Skeleton delay={delay - 90 - index * 40} className="h-3 w-14 rounded-md" />
                <Skeleton delay={delay - 110 - index * 40} className="mt-2 h-3.5 w-20 max-w-full rounded-md" />
              </div>
            ))}
          </div>
        </div>
        <Skeleton delay={delay - 120} className="mt-1 h-4 w-4 shrink-0 rounded" />
      </div>
    </div>
  )
}

/* ── Instagram (connect state vs scenarios manager) ── */

/** Mirrors the Instagram setup title and its combined guide and connect card. */
function InstagramConnectSkeleton({ delay = 0 }: { delay?: number }) {
  return (
    <div className="space-y-5">
      <div className="flex items-center gap-2.5">
        <Skeleton delay={delay} className="h-10 w-10 shrink-0 rounded-2xl" />
        <div className="min-w-0 space-y-1.5">
          <Skeleton delay={delay} className="h-4 w-40 max-w-full rounded-md" />
          <Skeleton delay={delay} className="h-3 w-56 max-w-full rounded-md" />
        </div>
      </div>
      <div className="rounded-card border border-[var(--border-default)] bg-white p-5 shadow-[var(--shadow-card)] sm:p-6">
        <div className="flex items-center gap-3">
          <Skeleton delay={delay - 60} className="size-10 shrink-0 rounded-2xl" />
          <div className="min-w-0 space-y-2">
            <Skeleton delay={delay - 60} className="h-4 w-48 max-w-full rounded-md" />
            <Skeleton delay={delay - 90} className="h-3 w-56 max-w-full rounded-md" />
          </div>
        </div>
        <div className="mt-4 space-y-2">
          {[0, 1, 2, 3].map((index) => (
            <div key={index} className="flex items-start gap-2.5 rounded-2xl bg-[var(--bg-surface)] p-3">
              <Skeleton delay={delay - 120 + index * 60} className="size-6 shrink-0 rounded-md" />
              <div className="min-w-0 flex-1 space-y-2">
                <Skeleton delay={delay - 140 + index * 60} className="h-3.5 w-40 max-w-full rounded-md" />
                <Skeleton delay={delay - 160 + index * 60} className="h-3 w-4/5 rounded-md" />
              </div>
            </div>
          ))}
        </div>
        <Skeleton delay={delay - 300} className="mt-4 h-11 w-full rounded-xl" />
        <Skeleton delay={delay - 340} className="mx-auto mt-2 h-3 w-48 max-w-full rounded-md" />
        <div className="mt-3 grid gap-2 min-[360px]:grid-cols-2">
          <Skeleton delay={delay - 380} className="h-11 rounded-xl" />
          <Skeleton delay={delay - 400} className="h-11 rounded-xl" />
        </div>
      </div>
    </div>
  )
}

/**
 * The Instagram route's body by its last known state (see
 * lib/instagram/state-hint): the connect card, the scenarios manager, or a
 * spinner when this browser has never seen the page.
 */
export function InstagramRouteSkeleton({ state }: { state: 'connected' | 'none' | 'unknown' }) {
  if (state === 'none') return <InstagramConnectSkeleton />
  if (state === 'unknown') return <LoadingBlock minHeight={420} size={22} />
  return <InstagramManagerSkeleton />
}

/**
 * Mirrors components/instagram/automation-manager.tsx as it is today: the
 * page header (New scenario + Disconnect; phones keep only the round
 * Disconnect, New is the floating button), the دایرکت / کامنت / استوری pill
 * tabs, the entry's reply policy as one row (phones and tablets), then the
 * flat scenario list beside the settings rail (from 1024px).
 */
function InstagramManagerSkeleton({ delay = 0 }: { delay?: number }) {
  return (
    <div className="mx-auto max-w-none">
      <div className="space-y-4">
        <DashboardHeaderSkeleton actions={2} compactOnMobile phoneActions={1} delay={delay} />
        {/* The scenario-type segmented control: full width, then the scenario column's width beside the settings rail. */}
        <div className="py-1.5">
          <div className="ui-seg grid-cols-3 rounded-full lg:w-[calc(100%-20rem)]" aria-hidden="true">
            {[0, 1, 2].map((index) => (
              <span key={index} className="ui-seg-tab min-h-11 gap-1.5 rounded-full px-2 md:min-h-12 md:gap-2" data-active={index === 0 ? 'true' : undefined}>
                <Skeleton delay={delay - 40 + index * 60} className="h-3.5 w-14 rounded-md" />
                <Skeleton delay={delay - 60 + index * 60} className="h-4 w-5 rounded-full" />
              </span>
            ))}
          </div>
        </div>
        <div className="spatial-surface flex items-center gap-3 rounded-card px-3.5 py-3 lg:hidden">
          <Skeleton delay={delay - 80} className="h-10 w-10 shrink-0 rounded-2xl" />
          <div className="min-w-0 flex-1 space-y-1.5">
            <Skeleton delay={delay - 80} className="h-3 w-20 rounded-md" />
            <Skeleton delay={delay - 80} className="h-4 w-44 max-w-full rounded-md" />
          </div>
          <Skeleton delay={delay - 80} className="h-3.5 w-12 shrink-0 rounded-md" />
        </div>
        <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_19rem]">
          <div className="spatial-surface divide-y divide-[var(--border-subtle)] rounded-card">
            {[0, 1, 2].map((index) => (
              <div key={index} className="flex items-center gap-2 px-4 py-3.5">
                <div className="min-w-0 flex-1 space-y-2">
                  <Skeleton delay={delay - 120 + index * 60} className="h-4 w-32 max-w-full rounded-md" />
                  <Skeleton delay={delay - 120 + index * 60} className="h-3 w-40 max-w-full rounded-md" />
                  <Skeleton delay={delay - 120 + index * 60} className="h-3 w-48 max-w-full rounded-md" />
                </div>
                <Skeleton delay={delay - 120 + index * 60} className="h-6 w-11 shrink-0 rounded-full" />
                <div className="hidden items-center gap-1 md:flex">
                  {[0, 1, 2].map((icon) => (
                    <Skeleton key={icon} delay={delay - 120 + index * 60} className="m-2.5 h-5 w-5 rounded-md" />
                  ))}
                </div>
                <span className="grid h-11 w-9 place-items-center md:hidden">
                  <Skeleton delay={delay - 120 + index * 60} className="h-5 w-1.5 rounded-full" />
                </span>
              </div>
            ))}
          </div>
          <div className="spatial-surface hidden space-y-4 rounded-card p-4 lg:block">
            <Skeleton delay={delay - 160} className="h-4 w-36 rounded-md" />
            <div className="space-y-2">
              {[0, 1, 2].map((index) => (
                <div key={index} className="flex items-center gap-3 rounded-2xl border border-black/[0.07] px-3 py-2.5">
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <Skeleton delay={delay - 160 + index * 60} className="h-3.5 w-28 max-w-full rounded-md" />
                    <Skeleton delay={delay - 160 + index * 60} className="h-3 w-36 max-w-full rounded-md" />
                  </div>
                  <Skeleton delay={delay - 160 + index * 60} className="h-4 w-4 shrink-0 rounded-full" />
                </div>
              ))}
            </div>
            <div className="flex items-center justify-between">
              <Skeleton delay={delay - 340} className="h-3.5 w-32 rounded-md" />
              <Skeleton delay={delay - 340} className="h-6 w-11 rounded-full" />
            </div>
            <div className="space-y-1.5">
              <Skeleton delay={delay - 380} className="h-3.5 w-20 rounded-md" />
              <Skeleton delay={delay - 380} className="h-12 w-full rounded-2xl" />
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
