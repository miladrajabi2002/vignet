import {
  BarChart3,
  Bot,
  BrainCircuit,
  Camera,
  Cpu,
  CreditCard,
  Database,
  FileText,
  LayoutDashboard,
  LayoutTemplate,
  Mail,
  MessagesSquare,
  Radar,
  ServerCog,
  Settings2,
  TrendingUp,
  Users,
  type LucideIcon,
  WalletCards,
} from 'lucide-react'

export type AdminNavItem = {
  href: string
  label: string
  /** Label under a launcher tile / in the phone bar, where space is tight. */
  short: string
  icon: LucideIcon
  /** Only the exact path is "current" (the dashboard home). */
  exact?: boolean
  /** Pathname prefix that marks the item current when it differs from `href`. */
  match?: string
  /** A merged section: every tab's prefix marks the one rail item current. */
  matches?: readonly string[]
  openInNewTab?: boolean
  /** Phones get this in-panel page instead (Prisma Studio needs a desktop). */
  mobileHref?: string
}

export type AdminNavGroup = { key: string; label: string; items: AdminNavItem[] }

/**
 * Every admin destination, grouped by the job it serves. The desktop rail,
 * the phone bar and its "more" sheet all read this one list, so a page can
 * never be reachable on one and missing on another.
 */
export type AdminSectionTab = { href: string; label: string; icon: LucideIcon }

/**
 * Pages that answer one question share one rail item and switch with tabs
 * under their header (AdminSectionTabs), like «درگاه پرداخت» does.
 */
export const ADMIN_SECTIONS = {
  finance: {
    label: 'بخش‌های مالی',
    tabs: [
      { href: '/admin/revenue', label: 'درآمد و سود', icon: TrendingUp },
      { href: '/admin/payments', label: 'پرداخت‌ها و فاکتورها', icon: CreditCard },
      { href: '/admin/usage', label: 'مصرف و هزینهٔ AI', icon: BarChart3 },
    ],
  },
  ai: {
    label: 'بخش‌های هوش مصنوعی',
    tabs: [
      { href: '/admin/ai', label: 'مدل‌ها و سیاست', icon: BrainCircuit },
      { href: '/admin/agent-core', label: 'هستهٔ ایجنت', icon: Cpu },
      { href: '/admin/skills', label: 'اسکیل‌های بهبود', icon: Radar },
    ],
  },
  content: {
    label: 'بخش‌های محتوا',
    tabs: [
      { href: '/admin/blog', label: 'بلاگ', icon: FileText },
      { href: '/admin/showcase', label: 'صفحهٔ اصلی', icon: LayoutTemplate },
    ],
  },
} satisfies Record<string, { label: string; tabs: AdminSectionTab[] }>

export type AdminSectionKey = keyof typeof ADMIN_SECTIONS

const sectionMatches = (key: AdminSectionKey) => ADMIN_SECTIONS[key].tabs.map((tab) => tab.href)

/**
 * Every admin destination, grouped by the job it serves. The desktop rail,
 * the phone bar and its "more" sheet all read this one list, so a page can
 * never be reachable on one and missing on another.
 */
export const ADMIN_NAV_GROUPS: AdminNavGroup[] = [
  {
    key: 'monitor',
    label: 'پایش',
    items: [
      { href: '/admin', label: 'داشبورد', short: 'داشبورد', icon: LayoutDashboard, exact: true },
      { href: '/admin/system', label: 'سلامت و خطاها', short: 'سلامت', icon: ServerCog },
    ],
  },
  {
    key: 'customers',
    label: 'مشتریان',
    items: [
      { href: '/admin/users', label: 'کاربران', short: 'کاربران', icon: Users },
      { href: '/admin/conversations', label: 'گفتگوها', short: 'گفتگوها', icon: MessagesSquare },
      { href: '/admin/instagram', label: 'ثبت پیج اینستاگرام', short: 'اینستاگرام', icon: Camera },
      { href: '/admin/agents', label: 'ایجنت‌ها', short: 'ایجنت‌ها', icon: Bot },
      { href: '/admin/mail', label: 'صندوق ایمیل', short: 'ایمیل', icon: Mail },
    ],
  },
  {
    key: 'finance',
    label: 'مالی',
    items: [
      { href: '/admin/revenue', label: 'درآمد، پرداخت و مصرف', short: 'مالی', icon: TrendingUp, matches: sectionMatches('finance') },
      { href: '/admin/payment-gateway', label: 'درگاه پرداخت', short: 'درگاه', icon: WalletCards },
    ],
  },
  {
    key: 'platform',
    label: 'پلتفرم',
    items: [
      { href: '/admin/ai', label: 'هوش مصنوعی', short: 'هوش مصنوعی', icon: BrainCircuit, matches: sectionMatches('ai') },
      { href: '/admin/settings', label: 'تنظیمات پلتفرم', short: 'تنظیمات', icon: Settings2 },
      { href: '/admin/blog', label: 'بلاگ و صفحهٔ اصلی', short: 'محتوا', icon: FileText, matches: sectionMatches('content') },
      { href: '/admin/database/studio', label: 'دیتابیس', short: 'دیتابیس', icon: Database, match: '/admin/database', openInNewTab: true, mobileHref: '/admin/database' },
    ],
  },
]

/** Counts drawn on nav items, by href (unread mail, pages waiting to be added). */
export type AdminNavBadges = Partial<Record<string, number>>

export const ADMIN_NAV_ITEMS: AdminNavItem[] = ADMIN_NAV_GROUPS.flatMap((group) => group.items)

/** The four destinations pinned to the phone bar; the rest live in "more". */
export const ADMIN_PRIMARY_HREFS = ['/admin', '/admin/users', '/admin/conversations', '/admin/revenue']

export function isAdminNavActive(pathname: string, item: Pick<AdminNavItem, 'href' | 'exact' | 'match' | 'matches'>): boolean {
  if (item.exact) return pathname === item.href
  const bases = item.matches ?? [item.match ?? item.href]
  return bases.some((base) => pathname === base || pathname.startsWith(`${base}/`))
}
