'use client'

import Link from 'next/link'
import { ArrowLeft, Camera, Plug } from '@/components/ui/icons'
import { SectionTabs } from '@/components/ui/section-tabs'

/**
 * D-9 / SC-A2 «اتصال‌ها»: when Instagram has no menu row of its own, connecting
 * channels and Instagram's scenarios are one section — the same two tabs on
 * both pages, so going back and forth is one tap. (Not sticky: the scenario
 * page's own tabs stick.)
 */
export function ChannelsTabs({ active, fa, instagram = true }: { active: 'channels' | 'instagram'; fa: boolean; instagram?: boolean }) {
  if (!instagram) return null
  return (
    <SectionTabs
      sticky={false}
      active={active}
      label={fa ? 'بخش‌های اتصال‌ها' : 'Connection sections'}
      items={[
        { key: 'channels', href: '/integrations', label: fa ? 'همهٔ اتصال‌ها' : 'All connections', icon: Plug },
        { key: 'instagram', href: '/instagram', label: fa ? 'سناریوهای اینستاگرام' : 'Instagram scenarios', icon: Camera },
      ]}
    />
  )
}

/** SC-A2: with Instagram in its own menu row, connections link to its scenarios with one card instead of tabs. */
export function InstagramScenariosCard({ fa }: { fa: boolean }) {
  return (
    <Link href="/instagram" className="spatial-surface group flex items-center gap-3 rounded-card p-4 transition-colors hover:bg-[var(--bg-hover)] sm:p-5">
      <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-[#fdf2f8] text-[#be185d]"><Camera className="h-5 w-5" aria-hidden="true" /></span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-bold text-[var(--text-primary)]">{fa ? 'سناریوهای اینستاگرام' : 'Instagram scenarios'}</span>
        <span className="mt-0.5 block text-[13px] text-[var(--text-muted)]">{fa ? 'پاسخ خودکار به دایرکت، کامنت و استوری' : 'Automatic replies to DMs, comments and stories'}</span>
      </span>
      <ArrowLeft className="h-4 w-4 shrink-0 text-[var(--text-muted)] ltr:rotate-180" aria-hidden="true" />
    </Link>
  )
}
