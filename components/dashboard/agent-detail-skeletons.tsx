import { cn } from '@/lib/utils'
import { HistoryCardSkeleton, Skeleton, SuggestionCardSkeleton } from '@/components/ui/skeleton'

/** Mirrors BackButton: chevron disc + destination label. */
export function BackRowSkeleton({ delay = 0, className }: { delay?: number; className?: string }) {
  return (
    <div className={cn('flex min-h-10 items-center gap-2', className)}>
      <Skeleton delay={delay} className="h-8 w-8 rounded-full" />
      <Skeleton delay={delay} className="h-3.5 w-20 rounded-md" />
    </div>
  )
}

export function SettingSwitchRowSkeleton({ delay = 0 }: { delay?: number }) {
  return (
    <div className="flex min-h-[4.5rem] items-start gap-3 px-3.5 py-3">
      <Skeleton delay={delay} className="mt-0.5 size-9 shrink-0 rounded-xl" />
      <div className="min-w-0 flex-1 space-y-2 py-1">
        <Skeleton delay={delay} className="h-3.5 w-28 max-w-full rounded-md" />
        <Skeleton delay={delay} className="h-3 w-full max-w-xs rounded-md" />
      </div>
      <Skeleton delay={delay} className="mt-0.5 h-6 w-10 shrink-0 rounded-full" />
    </div>
  )
}

/** Used both while loading the tab and while quick settings resolve their viewport. */
export function QuickSettingsSkeleton() {
  return (
    <div aria-hidden="true">
      <div className="spatial-surface flex min-h-16 items-center gap-3 rounded-card px-4 py-2.5 xl:hidden">
        <Skeleton className="size-10 shrink-0 rounded-xl" />
        <div className="min-w-0 flex-1 space-y-1">
          <Skeleton className="h-4 w-28 max-w-full rounded-md" />
          <Skeleton className="h-3 w-20 max-w-full rounded-md" />
        </div>
        <Skeleton className="size-4 shrink-0 rounded-md" />
      </div>

      <div className="spatial-surface hidden space-y-4 rounded-card p-4 xl:block">
        <div className="flex min-h-8 flex-wrap items-center justify-between gap-2">
          <Skeleton className="h-4 w-24 rounded-md" />
          <Skeleton className="h-3 w-28 rounded-md" />
        </div>
        <div className="space-y-5">
          <div className="overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-white">
            <SettingSwitchRowSkeleton delay={-80} />
          </div>
          <div>
            <Skeleton delay={-140} className="mb-2 h-4 w-24 rounded-md" />
            <div className="space-y-3 rounded-2xl border border-[var(--border-subtle)] bg-white p-3.5">
              {[0, 1, 2].map((index) => (
                <div key={index} className="space-y-1.5">
                  <Skeleton delay={-140 - index * 70} className="h-4 w-24 rounded-md" />
                  <div className="ui-seg grid-cols-3">
                    <Skeleton delay={-140 - index * 70} className="h-10 rounded-chip" />
                    <Skeleton delay={-140 - index * 70} className="h-10 rounded-chip" />
                    <Skeleton delay={-140 - index * 70} className="h-10 rounded-chip" />
                  </div>
                  <Skeleton delay={-140 - index * 70} className={cn('rounded-lg', index === 0 ? 'h-10 w-full' : 'h-3 w-3/4')} />
                </div>
              ))}
            </div>
          </div>
          <div>
            <Skeleton delay={-350} className="mb-2 h-4 w-32 rounded-md" />
            <div className="divide-y divide-[var(--border-subtle)] overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-white">
              <SettingSwitchRowSkeleton delay={-350} />
              <SettingSwitchRowSkeleton delay={-420} />
            </div>
          </div>
          <Skeleton delay={-490} className="h-11 w-full rounded-xl" />
        </div>
      </div>
    </div>
  )
}

export function PlaygroundCardSkeleton() {
  return (
    <div className="spatial-surface flex h-[640px] max-h-[calc(100dvh-7rem)] min-h-[480px] flex-col overflow-hidden rounded-card">
      <div className="flex min-h-16 shrink-0 items-center justify-between gap-3 border-b border-[var(--border-subtle)] bg-white px-4 py-3">
        <div className="flex min-w-0 items-center gap-3">
          <Skeleton className="size-10 shrink-0 rounded-control" />
          <div className="min-w-0 space-y-1.5">
            <Skeleton className="h-4 w-24 max-w-full rounded-md" />
            <Skeleton className="h-3 w-40 max-w-full rounded-md" />
          </div>
        </div>
        <Skeleton className="h-10 w-10 shrink-0 rounded-full sm:w-28" />
      </div>
      <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-4 bg-[var(--bg-base)] px-5 py-4">
        <Skeleton delay={-80} className="size-16 shrink-0 rounded-[20px]" />
        <Skeleton delay={-140} className="h-4 w-60 max-w-full rounded-md" />
        <div className="flex max-w-lg flex-wrap justify-center gap-2">
          <Skeleton delay={-220} className="h-11 w-52 max-w-full rounded-full" />
          <Skeleton delay={-280} className="h-11 w-44 max-w-full rounded-full" />
          <Skeleton delay={-340} className="h-11 w-40 max-w-full rounded-full" />
        </div>
      </div>
      <div className="shrink-0 border-t border-[var(--border-subtle)] bg-white p-3">
        <div dir="ltr" className="flex min-h-[54px] items-center gap-2 rounded-full border border-[var(--border-subtle)] px-2 py-1.5">
          <div className="flex min-w-0 flex-1 px-2 rtl:justify-end">
            <Skeleton className="h-3.5 w-32 max-w-full rounded-md" />
          </div>
          <Skeleton className="size-10 shrink-0 rounded-full" />
        </div>
      </div>
    </div>
  )
}

export function AgentStatCardSkeleton({ delay = 0 }: { delay?: number }) {
  return (
    <div className="spatial-surface rounded-card p-4 sm:p-5">
      <div className="flex items-center justify-between gap-2">
        <Skeleton delay={delay} className="h-3.5 w-24 min-w-0 rounded-md" />
        <Skeleton delay={delay} className="size-8 shrink-0 rounded-lg" />
      </div>
      <div className="mt-2 flex min-h-[2.625rem] items-center">
        <Skeleton delay={delay} className="h-6 w-16 max-w-full rounded-md" />
      </div>
    </div>
  )
}

export function ChannelBoardSkeleton() {
  return (
    <div className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2 lg:grid-cols-3">
      {Array.from({ length: 6 }, (_, index) => (
        <div key={index} className="spatial-surface flex flex-col gap-3 rounded-card p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2">
            <Skeleton delay={-index * 80} className="size-10 shrink-0 rounded-xl" />
            <Skeleton delay={-index * 80} className="h-6 w-20 rounded-full" />
          </div>
          <div className="space-y-1.5 py-0.5">
            <Skeleton delay={-index * 80} className="h-4 w-24 max-w-full rounded-md" />
            <Skeleton delay={-index * 80} className="h-3.5 w-36 max-w-full rounded-md" />
          </div>
        </div>
      ))}
    </div>
  )
}

export function ImprovementListSkeleton({ history = false }: { history?: boolean }) {
  const Card = history ? HistoryCardSkeleton : SuggestionCardSkeleton
  return (
    <div className="space-y-3" aria-hidden="true">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-1">
        <Skeleton delay={-100} className="h-3 w-28 rounded-full" />
        <span className="hidden size-1 rounded-full bg-black/15 sm:block" />
        <Skeleton delay={-220} className="h-3 w-24 rounded-full" />
        <span className="hidden size-1 rounded-full bg-black/15 sm:block" />
        <Skeleton delay={-340} className="h-3 w-44 rounded-full" />
      </div>
      {[0, 1, 2].map((index) => <Card key={index} delay={index * -160} />)}
    </div>
  )
}

/* ── Agent wizard (/agents/new) ── */

/** Mirrors AgentWizard: step label + progress + card with fields + nav. */
export function AgentWizardSkeleton({ delay = 0 }: { delay?: number }) {
  return (
    <div className="mx-auto max-w-4xl">
      <Skeleton delay={delay} className="h-4 w-48 max-w-full rounded-md" />
      <div className="mb-8 mt-2 h-1 overflow-hidden rounded-full bg-black/[0.06]">
        <Skeleton delay={delay} className="h-full w-1/3 rounded-full" />
      </div>
      <div className="spatial-surface space-y-5 rounded-sheet p-5 sm:p-7">
        <div className="space-y-1.5">
          <Skeleton delay={delay} className="h-3.5 w-20 rounded-md" />
          <Skeleton delay={delay} className="h-11 w-full rounded-xl" />
        </div>
        <div className="space-y-1.5">
          <Skeleton delay={delay - 90} className="h-3.5 w-24 rounded-md" />
          <Skeleton delay={delay - 90} className="h-11 w-full rounded-xl" />
        </div>
        <div className="space-y-1.5">
          <Skeleton delay={delay - 180} className="h-3.5 w-16 rounded-md" />
          <Skeleton delay={delay - 180} className="h-24 w-full rounded-xl" />
        </div>
        <div className="flex items-center justify-between border-t border-black/[0.05] pt-4">
          <Skeleton delay={delay} className="h-11 w-24 rounded-xl" />
          <Skeleton delay={delay - 80} className="h-11 w-32 rounded-xl" />
        </div>
      </div>
    </div>
  )
}
