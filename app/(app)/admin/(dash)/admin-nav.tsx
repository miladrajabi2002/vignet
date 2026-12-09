'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { Fragment, useCallback, useEffect, useRef, useState } from 'react'
import { ExternalLink, LogOut, Sparkles } from '@/components/ui/icons'
import { PanelToggleGlyph } from '@/components/ui/panel-toggle-glyph'
import { RailIndicator, useRailFold } from '@/components/dashboard/rail-motion'
import { ADMIN_RAIL_COOKIE, writePref } from '@/lib/dashboard/ui-prefs'
import { adminLogout } from '@/app/actions/admin-session'
import { ADMIN_NAV_GROUPS, isAdminNavActive, type AdminNavBadges } from './nav-items'
import { VigentMark } from '@/components/ui/vigent-mark'

const nf = new Intl.NumberFormat('fa-IR')

/**
 * Desktop rail of the owner console: the user panel's rail (components/
 * dashboard/sidebar.tsx, `.rail` in app/panel.css) in ink and gold
 * (`.rail-ink`). The console's mark, Vigento AI, the destinations in their
 * groups, and the owner with sign-out at the foot.
 *
 * The button beside the title (or ⌘\ / Ctrl+\) folds it to the slim rail of
 * icons; the choice is remembered in its own cookie. Tablets always get the
 * slim rail. Phones use AdminMobileNav.
 */
export function AdminRail({
  badges = {},
  ownerName,
  initialCollapsed = false,
}: {
  badges?: AdminNavBadges
  ownerName: string
  initialCollapsed?: boolean
}) {
  const pathname = usePathname()
  const [collapsed, setCollapsed] = useState(initialCollapsed)
  const railRef = useRef<HTMLElement>(null)
  const navRef = useRef<HTMLElement>(null)
  const captureFold = useRailFold(railRef, collapsed)

  const toggle = useCallback(() => {
    captureFold()
    setCollapsed((value) => {
      writePref(ADMIN_RAIL_COOKIE, value ? '0' : '1')
      return !value
    })
  }, [captureFold])

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key === '\\') {
        event.preventDefault()
        toggle()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [toggle])

  const toggleLabel = collapsed ? 'باز کردن منو' : 'جمع کردن منو'
  const vigentoActive = pathname.startsWith('/admin/vigento')

  return (
    <aside ref={railRef} className="rail rail-ink hidden md:flex" data-collapsed={collapsed ? 'true' : 'false'} aria-label="منوی پنل مدیریت">
      <div className="rail-ws">
        <Link href="/admin" className="rail-mark" aria-label="داشبورد مدیریت" data-tip="پنل مدیریت ویجنت">
          <VigentMark />
        </Link>
        <div className="rail-ws-text">
          <b>پنل مدیریت ویجنت</b>
          <small>
            <span className="rail-tag">ADMIN</span>
            مالک پلتفرم
          </small>
        </div>
        <button type="button" className="rail-toggle hidden lg:grid" onClick={toggle} aria-label={toggleLabel} data-tip={`${toggleLabel} · ⌘\\`} data-tip-always="" aria-pressed={collapsed}>
          <PanelToggleGlyph open={!collapsed} side="start" className="h-[18px] w-[18px]" />
        </button>
      </div>

      <Link
        href="/admin/vigento"
        className="rail-ask"
        aria-current={vigentoActive ? 'page' : undefined}
        data-tip="Vigento AI · مدیریت هوشمند پلتفرم"
        data-tip-always=""
        aria-label="Vigento AI، مدیریت هوشمند پلتفرم"
      >
        <span className="rail-ask-tile"><Sparkles className="h-4 w-4" aria-hidden="true" /></span>
        <span dir="ltr">Vigento AI</span>
        <small>دستیار</small>
      </Link>

      <nav ref={navRef} className="rail-nav" aria-label="ناوبری مدیریت">
        <RailIndicator navRef={navRef} />
        {ADMIN_NAV_GROUPS.map((group, groupIndex) => (
          <Fragment key={group.key}>
            <div className="rail-group">{group.label}</div>
            {groupIndex > 0 && <span aria-hidden="true" className="rail-sep" />}
            {group.items.map((item) => {
              const { href, label, icon: Icon, openInNewTab } = item
              const active = isAdminNavActive(pathname, item)
              const count = badges[href] ?? 0
              return (
                <Link
                  key={href}
                  href={href}
                  data-tip={label}
                  target={openInNewTab ? '_blank' : undefined}
                  rel={openInNewTab ? 'noreferrer' : undefined}
                  aria-current={active ? 'page' : undefined}
                  data-badge={count > 0 ? 'true' : undefined}
                  className="rail-link"
                >
                  <Icon aria-hidden="true" />
                  <span className="rail-label">{label}</span>
                  {count > 0 ? (
                    <em className="rail-count" aria-label={href === '/admin/mail' ? `${nf.format(count)} ایمیل خوانده‌نشده` : `${nf.format(count)} در انتظار`}>
                      {count > 99 ? `${nf.format(99)}+` : nf.format(count)}
                    </em>
                  ) : openInNewTab ? (
                    <ExternalLink className="rail-ext" aria-hidden="true" />
                  ) : null}
                </Link>
              )
            })}
          </Fragment>
        ))}
      </nav>

      <div className="rail-foot">
        <div className="rail-me" data-tip={`${ownerName} · مالک پلتفرم`} data-tip-always="">
          <span className="rail-avatar" aria-hidden="true">{ownerName.trim().slice(0, 1) || 'م'}</span>
          <span className="rail-me-text">
            <b>{ownerName}</b>
            <small>مالک پلتفرم · آنلاین</small>
          </span>
        </div>
        <form action={adminLogout}>
          <button type="submit" className="rail-out" aria-label="خروج از پنل مدیریت" data-tip="خروج از پنل مدیریت" data-tip-always="">
            <LogOut className="h-[17px] w-[17px] rtl:rotate-180" aria-hidden="true" />
          </button>
        </form>
      </div>
    </aside>
  )
}
