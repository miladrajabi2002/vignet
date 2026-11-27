import Link from 'next/link'
import { BarChart3, GraduationCap } from 'lucide-react'
import { NavigationCountBadge } from '@/components/ui/navigation-count-badge'
import { Skeleton } from '@/components/ui/skeleton'

const navClassName = 'ui-seg grid grid-cols-2 sm:inline-grid sm:min-w-[22rem]'
const tabClassName = 'ui-seg-tab min-h-11 gap-1.5 text-[13px]'

/** «عملکرد» holds two views: the numbers, and suggestions learned from real chats. */
export function PerformanceNav({ agentId, active, fa, pending = 0 }: { agentId: string; active: 'learning' | 'stats'; fa: boolean; pending?: number }) {
  const items = [
    { key: 'learning' as const, href: `/agents/${agentId}/improve`, label: fa ? 'پیشنهادهای بهبود' : 'Suggestions', icon: GraduationCap },
    { key: 'stats' as const, href: `/agents/${agentId}/analytics`, label: fa ? 'آمار' : 'Numbers', icon: BarChart3 },
  ]
  return (
    <nav aria-label={fa ? 'بخش‌های عملکرد' : 'Performance views'} className={navClassName}>
      {items.map((item) => (
        <Link key={item.key} href={item.href} aria-current={active === item.key ? 'page' : undefined} className={tabClassName}>
          <item.icon className="h-4 w-4 shrink-0" aria-hidden="true" />
          {item.label}
          {item.key === 'learning' && (
            <NavigationCountBadge count={pending} active={active === item.key} locale={fa ? 'fa-IR' : 'en-US'} label={fa ? 'پیشنهادهای در انتظار' : 'Pending suggestions'} />
          )}
        </Link>
      ))}
    </nav>
  )
}

export function PerformanceNavSkeleton({ active }: { active: 'learning' | 'stats' }) {
  return (
    <div className={navClassName} aria-hidden="true">
      <div className={tabClassName} data-active={active === 'learning' || undefined}>
        <Skeleton className="size-4 shrink-0 rounded-md" />
        <Skeleton className="h-3.5 w-24 max-w-full rounded-md" />
      </div>
      <div className={tabClassName} data-active={active === 'stats' || undefined}>
        <Skeleton delay={-80} className="size-4 shrink-0 rounded-md" />
        <Skeleton delay={-80} className="h-3.5 w-10 max-w-full rounded-md" />
      </div>
    </div>
  )
}
