import type { ReactNode } from 'react'
import { PerformanceNavSkeleton } from '@/components/agents/performance-nav'
import { DashboardPanelSkeleton } from '@/components/dashboard/dashboard-skeletons'
import { AgentStatCardSkeleton } from '@/components/dashboard/agent-detail-skeletons'
import { Skeleton } from '@/components/ui/skeleton'

export default function AgentAnalyticsLoading() {
  return (
    <div className="space-y-6" aria-hidden="true">
      <PerformanceNavSkeleton active="stats" />
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {[0, 1, 2, 3].map((index) => <AgentStatCardSkeleton key={index} delay={-index * 90} />)}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <DashboardPanelSkeleton delay={-120} action={false}>
          <div className="flex items-center gap-4">
            <Skeleton delay={-120} className="size-[clamp(9rem,46vw,180px)] shrink-0 rounded-full [mask-image:radial-gradient(transparent_43%,black_44%)]" />
            <ChartLegendSkeleton delay={-200} />
          </div>
        </DashboardPanelSkeleton>
        <AnalyticsPanelSkeleton delay={-180}>
          <Skeleton delay={-180} className="h-[12.5rem] w-full rounded-xl sm:h-60" />
        </AnalyticsPanelSkeleton>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <AnalyticsPanelSkeleton delay={-220}>
          <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-4">
            <Skeleton delay={-220} className="size-[180px] shrink-0 rounded-full [mask-image:radial-gradient(transparent_43%,black_44%)]" />
            <ChartLegendSkeleton delay={-270} className="min-w-[9rem]" />
          </div>
        </AnalyticsPanelSkeleton>
        <AnalyticsPanelSkeleton delay={-260}>
          <ul className="space-y-3">
            {[0, 1, 2, 3].map((index) => (
              <li key={index} className="space-y-1.5">
                <div className="flex items-center justify-between gap-3">
                  <Skeleton delay={-260 - index * 70} className="h-3.5 w-32 max-w-full rounded-md" />
                  <Skeleton delay={-260 - index * 70} className="h-3.5 w-6 shrink-0 rounded-md" />
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-[var(--bg-muted)]">
                  <Skeleton delay={-260 - index * 70} className="h-full rounded-full" style={{ width: `${88 - index * 14}%` }} />
                </div>
              </li>
            ))}
          </ul>
        </AnalyticsPanelSkeleton>
      </div>

      <AnalyticsPanelSkeleton delay={-300}>
        <ul className="divide-y divide-[var(--border-subtle)]">
          {[0, 1, 2].map((index) => (
            <li key={index} className="flex min-h-11 items-center gap-3 py-3">
              <Skeleton delay={-300 - index * 70} className="size-4 shrink-0 rounded-md" />
              <Skeleton delay={-300 - index * 70} className="h-3.5 w-3/4 max-w-sm rounded-md" />
            </li>
          ))}
        </ul>
      </AnalyticsPanelSkeleton>
    </div>
  )
}

function AnalyticsPanelSkeleton({ delay, children }: { delay: number; children: ReactNode }) {
  return (
    <div className="spatial-surface min-w-0 rounded-card p-5">
      <div className="mb-4 flex h-5 items-center">
        <Skeleton delay={delay} className="h-3.5 w-32 rounded-md" />
      </div>
      {children}
    </div>
  )
}

function ChartLegendSkeleton({ delay, className = 'min-w-0' }: { delay: number; className?: string }) {
  return (
    <ul className={`flex-1 space-y-2 ${className}`}>
      {[0, 1, 2].map((index) => (
        <li key={index} className="flex h-5 items-center gap-2">
          <Skeleton delay={delay - index * 70} className="size-2.5 shrink-0 rounded-full" />
          <Skeleton delay={delay - index * 70} className="h-3 w-16 min-w-0 rounded-md" />
          <Skeleton delay={delay - index * 70} className="ms-auto h-3 w-4 shrink-0 rounded-md" />
        </li>
      ))}
    </ul>
  )
}
