'use client'

import dynamic from 'next/dynamic'
import { Skeleton } from '@/components/ui/skeleton'

/**
 * Client-side-only chart wrappers. Recharts is one of the heaviest client
 * libraries in the bundle; loading it lazily (no SSR) shrinks the initial JS
 * for /overview and /agents/[id]/analytics and paints a skeleton while the
 * chunk arrives.
 */

function ChartSkeleton({ height = 220 }: { height?: number }) {
  return (
    <Skeleton className="w-full rounded-xl" style={{ height }} />
  )
}

export const ConversationChart = dynamic(
  () => import('./conversation-chart').then((m) => m.ConversationChart),
  { ssr: false, loading: () => <ChartSkeleton /> },
)

export const ChannelDonut = dynamic(
  () => import('./channel-donut').then((m) => m.ChannelDonut),
  { ssr: false, loading: () => <ChartSkeleton /> },
)

export const AgentSparkline = dynamic(
  () => import('./agent-sparkline').then((m) => m.AgentSparkline),
  { ssr: false, loading: () => <ChartSkeleton height={48} /> },
)
