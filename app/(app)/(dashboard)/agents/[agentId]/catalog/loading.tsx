import { SettingSwitchRowSkeleton } from '@/components/dashboard/agent-detail-skeletons'
import { Skeleton } from '@/components/ui/skeleton'

export default function AgentCatalogLoading() {
  return (
    <div className="mx-auto w-full max-w-[47.5rem] space-y-4" aria-hidden="true">
      <div className="spatial-surface overflow-hidden rounded-card p-4 sm:p-5">
        <div className="space-y-1.5">
          <Skeleton className="h-5 w-32 rounded-md" />
          <Skeleton className="h-3.5 w-96 max-w-full rounded-md" />
        </div>

        <div className="mt-5 space-y-5">
          <div>
            <div className="mb-2 space-y-1.5">
              <Skeleton delay={-80} className="h-3.5 w-24 rounded-md" />
              <Skeleton delay={-80} className="h-3 w-80 max-w-full rounded-md" />
            </div>
            <SalesSwitchListSkeleton delay={-80} />
          </div>

          <div>
            <div className="mb-2 space-y-1.5">
              <Skeleton delay={-220} className="h-3.5 w-32 rounded-md" />
              <Skeleton delay={-220} className="h-3 w-96 max-w-full rounded-md" />
            </div>
            <div className="grid gap-2">
              {[0, 1].map((index) => (
                <div key={index} className="flex min-h-20 items-start gap-3 rounded-2xl border border-[var(--border-subtle)] bg-white p-3.5">
                  <Skeleton delay={-220 + index * 60} className="mt-0.5 size-9 shrink-0 rounded-xl" />
                  <div className="min-w-0 flex-1 space-y-2">
                    <Skeleton delay={-220 + index * 60} className="h-4 w-40 max-w-full rounded-md" />
                    <Skeleton delay={-220 + index * 60} className="h-3 w-full max-w-sm rounded-md" />
                  </div>
                  <Skeleton delay={-220 + index * 60} className="mt-1 size-[18px] shrink-0 rounded-full" />
                </div>
              ))}
            </div>
          </div>

          <div>
            <Skeleton delay={-360} className="mb-2 h-3.5 w-24 rounded-md" />
            <SalesSwitchListSkeleton delay={-360} />
          </div>
        </div>
      </div>

      <div className="flex items-start gap-3 rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-3.5 sm:p-4">
        <Skeleton delay={-500} className="size-9 shrink-0 rounded-xl" />
        <div className="min-w-0 flex-1 space-y-1.5">
          <Skeleton delay={-500} className="h-4 w-28 max-w-full rounded-md" />
          <Skeleton delay={-500} className="h-3.5 w-80 max-w-full rounded-md" />
        </div>
      </div>
    </div>
  )
}

function SalesSwitchListSkeleton({ delay }: { delay: number }) {
  return (
    <div className="divide-y divide-[var(--border-subtle)] overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-white">
      {[0, 1, 2].map((index) => <SettingSwitchRowSkeleton key={index} delay={delay + index * 60} />)}
    </div>
  )
}
