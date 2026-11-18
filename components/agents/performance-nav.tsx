import Link from 'next/link'
import { BarChart3, GraduationCap } from 'lucide-react'
import { NavigationCountBadge } from '@/components/ui/navigation-count-badge'

/** «عملکرد» holds two views: the numbers, and suggestions learned from real chats. */
export function PerformanceNav({ agentId, active, fa, pending = 0 }: { agentId: string; active: 'learning' | 'stats'; fa: boolean; pending?: number }) {
  const items = [
    { key: 'learning' as const, href: `/agents/${agentId}/improve`, label: fa ? 'پیشنهادهای بهبود' : 'Suggestions', icon: GraduationCap },
    { key: 'stats' as const, href: `/agents/${agentId}/analytics`, label: fa ? 'آمار' : 'Numbers', icon: BarChart3 },
  ]
  return (
    <nav aria-label={fa ? 'بخش‌های عملکرد' : 'Performance views'} className="ui-seg grid grid-cols-2 sm:inline-grid sm:min-w-[22rem]">
      {items.map((item) => (
        <Link key={item.key} href={item.href} aria-current={active === item.key ? 'page' : undefined} className="ui-seg-tab min-h-11 gap-1.5 text-[13px]">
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
