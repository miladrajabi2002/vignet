import { PlaygroundCardSkeleton, QuickSettingsSkeleton } from '@/components/dashboard/agent-detail-skeletons'
import { Skeleton } from '@/components/ui/skeleton'

export default function AgentDetailLoading() {
  return (
    <div className="space-y-4" aria-hidden="true">
      <div className="flex h-5 items-center gap-2 px-1">
        <Skeleton className="h-4 w-4 shrink-0 rounded-full" />
        <Skeleton className="h-3.5 w-56 max-w-full rounded-md" />
      </div>

      <div className="grid items-start gap-4 xl:grid-cols-[minmax(20rem,0.75fr)_minmax(0,1.25fr)]">
        <QuickSettingsSkeleton />
        <div className="min-w-0">
          <PlaygroundCardSkeleton />
        </div>
      </div>
    </div>
  )
}
