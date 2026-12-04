'use client'

import { useLocale } from 'next-intl'
import {
  LayoutGrid,
  SlidersHorizontal,
  Database,
  Share2,
  Package,
  BarChart3,
  GraduationCap,
  type LucideIcon,
} from '@/components/ui/icons'
import { SectionTabs } from '@/components/ui/section-tabs'
import { useLearningCount } from '@/components/agents/learning-count'

const ICONS: Record<string, LucideIcon> = {
  overview: LayoutGrid,
  settings: SlidersHorizontal,
  improve: BarChart3,
  knowledge: Database,
  catalog: Package,
  channels: Share2,
  learning: GraduationCap,
  analytics: BarChart3,
}

export interface AgentTabItem {
  key: string
  href: string
  label: string
  badge?: number
  /** Other paths that belong to this tab. */
  also?: string[]
}

/**
 * AG-x0: all six sections of an agent in one sliding row (SH-E2), no «More»
 * sheet. The count on «عملکرد» follows the suggestions as they are handled
 * (NavigationCountBadge inside SectionTabs); when that tab is out of view a
 * dot stays at the row's edge (AG-x3).
 */
export function AgentTabs({ agentId, tabs }: { agentId: string; tabs: AgentTabItem[] }) {
  const fa = useLocale() !== 'en'
  const learning = useLearningCount()
  const base = `/agents/${agentId}`
  return (
    <SectionTabs
      label={fa ? 'بخش‌های ایجنت' : 'Agent sections'}
      items={tabs.map((tab) => ({
        key: tab.key,
        href: tab.href,
        also: tab.also,
        exact: tab.href === base,
        label: tab.label,
        icon: ICONS[tab.key] ?? LayoutGrid,
        badge: tab.key === 'improve' && learning ? learning.count : tab.badge,
      }))}
    />
  )
}
