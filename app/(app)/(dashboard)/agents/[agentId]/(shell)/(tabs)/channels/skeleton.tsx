import { ChannelBoardSkeleton } from '@/components/dashboard/agent-detail-skeletons'
import { Skeleton } from '@/components/ui/skeleton'

export default function AgentChannelsLoading() {
  return (
    <div className="space-y-4" aria-hidden="true">
      <div className="flex h-5 items-center justify-between gap-2 px-1">
        <Skeleton className="h-3.5 w-28 rounded-md" />
        <Skeleton className="h-3.5 w-20 rounded-md" />
      </div>

      <ChannelBoardSkeleton />

      <div className="flex items-start gap-4 rounded-card border border-dashed border-[var(--border-default)] bg-[var(--bg-surface)] p-5 sm:p-6">
        <Skeleton delay={-300} className="mt-0.5 size-10 shrink-0 rounded-xl" />
        <div className="min-w-0 flex-1 space-y-1.5">
          <Skeleton delay={-300} className="h-4 w-28 max-w-full rounded-md" />
          <Skeleton delay={-300} className="h-3.5 w-56 max-w-full rounded-md" />
        </div>
        <Skeleton delay={-300} className="mt-0.5 h-4 w-16 shrink-0 rounded-md" />
      </div>
    </div>
  )
}
