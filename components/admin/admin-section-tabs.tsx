'use client'

import { SectionTabs } from '@/components/ui/section-tabs'
import { ADMIN_SECTIONS, type AdminSectionKey } from '@/app/(app)/admin/(dash)/nav-items'

/**
 * The tabs of a merged admin section (finance, AI, content), under the page
 * header: the user panel's own tab row (components/ui/section-tabs.tsx).
 */
export function AdminSectionTabs({ section, badges }: { section: AdminSectionKey; badges?: Partial<Record<string, number>> }) {
  const { label, tabs } = ADMIN_SECTIONS[section]
  return (
    <SectionTabs
      label={label}
      items={tabs.map((tab) => ({ key: tab.href, href: tab.href, label: tab.label, icon: tab.icon, badge: badges?.[tab.href] }))}
    />
  )
}
