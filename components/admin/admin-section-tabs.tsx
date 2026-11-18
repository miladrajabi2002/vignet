'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { ADMIN_SECTIONS, type AdminSectionKey } from '@/app/(app)/admin/(dash)/nav-items'

/**
 * The tabs of a merged admin section (finance, AI, content), under the page
 * header. Same look as «درگاه پرداخت»: a scrolling row on phones.
 */
export function AdminSectionTabs({ section, badges }: { section: AdminSectionKey; badges?: Partial<Record<string, number>> }) {
  const pathname = usePathname()
  const { label, tabs } = ADMIN_SECTIONS[section]
  return (
    <nav aria-label={label} className="ui-ftabs border-b border-[var(--border-subtle)]">
      {tabs.map((tab) => {
        const Icon = tab.icon
        const current = pathname === tab.href || pathname.startsWith(`${tab.href}/`)
        const badge = badges?.[tab.href]
        return (
          <Link key={tab.href} href={tab.href} aria-current={current ? 'page' : undefined} className="ui-ftab">
            <Icon className="size-4" aria-hidden />
            {tab.label}
            {badge ? <span className="rounded-full bg-red-600 px-1.5 text-[12px] font-bold leading-5 text-white">{badge.toLocaleString('fa-IR')}</span> : null}
          </Link>
        )
      })}
    </nav>
  )
}
