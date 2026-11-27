import { SettingSwitchRowSkeleton } from '@/components/dashboard/agent-detail-skeletons'
import { Skeleton } from '@/components/ui/skeleton'

export default function AgentSettingsLoading() {
  return (
    <div className="space-y-4 lg:grid lg:grid-cols-[13rem_minmax(0,1fr)] lg:items-start lg:gap-5 lg:space-y-0" aria-hidden="true">
      <div className="-mx-1 overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-white/95 lg:mx-0">
        <div className="flex gap-1.5 p-1.5 lg:flex-col lg:gap-0.5 lg:p-2">
          {['w-10', 'w-20', 'w-24', 'w-20', 'w-28', 'w-24', 'w-20', 'w-24', 'w-20'].map((width, index) => (
            <div key={index} className="flex min-h-10 shrink-0 items-center rounded-xl px-3">
              <Skeleton delay={-index * 65} className={`h-3.5 ${width} rounded-md`} />
            </div>
          ))}
        </div>
      </div>

      <div className="min-w-0 space-y-4">
        <div className="flex min-h-8 items-center gap-1.5 px-1">
          <Skeleton className="size-4 rounded-md" />
          <Skeleton className="h-3 w-36 rounded-md" />
        </div>

        <div className="spatial-surface space-y-4 rounded-card p-4 sm:p-6">
          <Skeleton className="h-5 w-20 rounded-md" />
          <div className="overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-white">
            <SettingSwitchRowSkeleton delay={-80} />
          </div>
          <div className="space-y-1.5">
            <Skeleton delay={-150} className="h-3.5 w-28 rounded-md" />
            <Skeleton delay={-150} className="h-12 w-full rounded-xl" />
          </div>
        </div>

        <div className="spatial-surface space-y-4 rounded-card p-4 sm:p-6">
          <div className="space-y-1.5">
            <Skeleton delay={-220} className="h-5 w-28 rounded-md" />
            <Skeleton delay={-220} className="h-3.5 w-52 max-w-full rounded-md" />
          </div>
          {['h-44', 'h-32'].map((height, index) => (
            <div key={height} className="space-y-1.5">
              <Skeleton delay={-280 - index * 70} className="h-3.5 w-24 rounded-md" />
              <Skeleton delay={-280 - index * 70} className={`${height} w-full rounded-xl`} />
              <Skeleton delay={-280 - index * 70} className="h-3 w-3/5 rounded-md" />
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
