import { PerformanceNavSkeleton } from '@/components/agents/performance-nav'
import { ImprovementListSkeleton } from '@/components/dashboard/agent-detail-skeletons'
import { Skeleton } from '@/components/ui/skeleton'

export default function AgentImproveLoading() {
  return (
    <div className="space-y-4" aria-hidden="true">
      <PerformanceNavSkeleton active="learning" />
      <div className="min-w-0 space-y-4 pb-4">
        <div className="spatial-surface overflow-hidden rounded-card p-4 sm:p-5">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="min-w-0 flex-1">
              <div className="flex h-7 items-center">
                <Skeleton className="h-5 w-36 rounded-md" />
              </div>
              <div className="mt-1 flex h-6 items-center">
                <Skeleton className="h-3.5 w-80 max-w-full rounded-md" />
              </div>
              <Skeleton delay={-100} className="mt-2 h-3 w-28 rounded-full" />
            </div>
            <div className="grid shrink-0 grid-cols-[1fr_auto] gap-2 sm:flex">
              <Skeleton delay={-140} className="h-11 rounded-xl sm:w-40" />
              <Skeleton delay={-210} className="h-11 w-20 rounded-xl sm:w-28" />
            </div>
          </div>
          <div className="mt-3 flex min-h-11 items-center gap-1.5 border-t border-[var(--border-subtle)] pt-2">
            <Skeleton delay={-210} className="size-3.5 rounded-md" />
            <Skeleton delay={-210} className="h-3 w-28 rounded-md" />
          </div>
        </div>
        <div className="ui-seg grid-cols-2">
          <div className="ui-seg-tab min-h-12 gap-1.5 px-1.5 sm:gap-2" data-active="true">
            <Skeleton className="size-4 shrink-0 rounded-md" />
            <Skeleton className="h-3.5 w-16 rounded-md" />
          </div>
          <div className="ui-seg-tab min-h-12 gap-1.5 px-1.5 sm:gap-2">
            <Skeleton delay={-80} className="size-4 shrink-0 rounded-md" />
            <Skeleton delay={-80} className="h-3.5 w-12 rounded-md" />
          </div>
        </div>
        <ImprovementListSkeleton />
      </div>
    </div>
  )
}
