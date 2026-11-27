import { Skeleton } from '@/components/ui/skeleton'

export default function AgentKnowledgeLoading() {
  return (
    <div className="space-y-6" aria-hidden="true">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 max-w-full space-y-1.5">
          <Skeleton className="h-5 w-28 rounded-md" />
          <Skeleton className="h-3.5 w-64 max-w-full rounded-md" />
        </div>
        <Skeleton className="h-11 w-28 rounded-xl" />
      </div>

      <div className="spatial-surface divide-y divide-[var(--border-subtle)] overflow-hidden rounded-card">
        {[0, 1, 2].map((index) => (
          <div key={index} className="flex items-center gap-3 p-4">
            <Skeleton delay={-index * 90} className="size-10 shrink-0 rounded-xl" />
            <div className="min-w-0 flex-1 space-y-1.5">
              <Skeleton delay={-index * 90} className="h-4 w-36 max-w-full rounded-md" />
              <Skeleton delay={-index * 90} className="h-3.5 w-28 max-w-full rounded-md" />
            </div>
            {[0, 1].map((action) => (
              <div key={action} className="grid size-11 shrink-0 place-items-center">
                <Skeleton delay={-index * 90} className="size-4 rounded-md" />
              </div>
            ))}
          </div>
        ))}
      </div>

      <div className="grid gap-2 sm:grid-cols-3">
        {[0, 1, 2].map((index) => (
          <div key={index} className="space-y-1.5 rounded-2xl border border-dashed border-black/20 px-3.5 py-3">
            <div className="flex items-center gap-1.5">
              <Skeleton delay={-220 - index * 70} className="size-4 shrink-0 rounded-md" />
              <Skeleton delay={-220 - index * 70} className="h-3.5 w-20 max-w-full rounded-md" />
            </div>
            <Skeleton delay={-220 - index * 70} className="h-3 w-36 max-w-full rounded-md" />
          </div>
        ))}
      </div>
    </div>
  )
}
