import Link from 'next/link'
import { Camera, Plug } from 'lucide-react'
import { cn } from '@/lib/utils'

/**
 * D-9 «اتصال‌ها»: connecting channels and Instagram's scenarios are one
 * place — two tabs over their own pages.
 */
export function ChannelsTabs({ active, fa, instagram = true }: { active: 'channels' | 'instagram'; fa: boolean; instagram?: boolean }) {
  const items = [
    { key: 'channels' as const, href: '/integrations', label: fa ? 'همهٔ اتصال‌ها' : 'All connections', icon: Plug },
    ...(instagram ? [{ key: 'instagram' as const, href: '/instagram', label: fa ? 'سناریوهای اینستاگرام' : 'Instagram scenarios', icon: Camera }] : []),
  ]
  if (items.length < 2) return null
  return (
    <nav aria-label={fa ? 'بخش‌های اتصال‌ها' : 'Connection sections'} className={cn('ui-seg grid grid-cols-2 sm:inline-grid sm:min-w-[24rem]')}>
      {items.map((item) => {
        const Icon = item.icon
        const selected = active === item.key
        return (
          <Link key={item.key} href={item.href} aria-current={selected ? 'page' : undefined} className="ui-seg-tab gap-1.5 whitespace-nowrap px-2 text-xs sm:gap-2 sm:px-4 sm:text-sm">
            <span className="ui-seg-icon h-7 w-7"><Icon className="h-3.5 w-3.5 sm:h-4 sm:w-4" aria-hidden="true" /></span>
            <span className="min-w-0 truncate">{item.label}</span>
          </Link>
        )
      })}
    </nav>
  )
}
