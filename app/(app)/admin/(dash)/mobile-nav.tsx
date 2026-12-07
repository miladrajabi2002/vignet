'use client'

import { useCallback, useEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react'
import { createPortal } from 'react-dom'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { ExternalLink, LogOut, UserRound, X } from '@/components/ui/icons'
import { adminLogout } from '@/app/actions/admin-session'
import { ADMIN_NAV_GROUPS, ADMIN_NAV_ITEMS, ADMIN_PRIMARY_HREFS, isAdminNavActive, type AdminNavBadges } from './nav-items'
import { cn } from '@/lib/utils'
import { NavGlyph } from '@/components/dashboard/nav-glyph'
import { BarIndicator } from '@/components/dashboard/rail-motion'

// Matches the sheet's exit transition in globals.css (.dashboard-more-sheet).
const SHEET_EXIT_MS = 220
// A downward drag past this distance, or a quick flick, dismisses the sheet.
const DISMISS_DISTANCE = 110
const DISMISS_VELOCITY = 0.55

const PRIMARY_ITEMS = ADMIN_PRIMARY_HREFS.flatMap((href) => {
  const item = ADMIN_NAV_ITEMS.find((candidate) => candidate.href === href)
  return item ? [item] : []
})

// The sheet lists only what the bar does not already show, in the rail's order.
const SHEET_ITEMS = ADMIN_NAV_GROUPS.flatMap((group) => group.items.filter((item) => !ADMIN_PRIMARY_HREFS.includes(item.href)))

const BAR_ITEM = 'spatial-press group flex min-h-[3.4rem] min-w-0 flex-col items-center justify-center gap-0.5 rounded-xl px-0.5 text-[12px] transition-colors'
const FOOT_ITEM = 'spatial-press flex min-h-11 items-center justify-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2 text-[12.5px] font-medium text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]'
const nf = new Intl.NumberFormat('fa-IR')

/**
 * Phone navigation for the owner console: the user panel's bar and «بیشتر»
 * sheet (components/dashboard/mobile-nav.tsx), with the bar in ink and the
 * open tab in gold (`.shell-bar-ink`, app/panel.css).
 */
export function AdminMobileNav({ badges = {} }: { badges?: AdminNavBadges }) {
  const pathname = usePathname()
  const [open, setOpen] = useState(false)
  const [closing, setClosing] = useState(false)
  const [dragY, setDragY] = useState(0)
  const [dragging, setDragging] = useState(false)
  const [mounted, setMounted] = useState(false)
  const drawerRef = useRef<HTMLElement>(null)
  const barRef = useRef<HTMLElement>(null)
  const closeRef = useRef<HTMLButtonElement>(null)
  const openTriggerRef = useRef<HTMLElement | null>(null)
  const dragStartRef = useRef<{ y: number; time: number } | null>(null)
  const closeTimerRef = useRef<number | null>(null)

  // "More" reads as the current tab when the open page lives inside the sheet.
  const moreActive = SHEET_ITEMS.some((item) => isAdminNavActive(pathname, item))
  // Something waits inside the sheet (unread mail, a page to approve).
  const sheetWaiting = SHEET_ITEMS.some((item) => (badges[item.href] ?? 0) > 0)

  function showDrawer(trigger: HTMLElement) {
    if (closeTimerRef.current) window.clearTimeout(closeTimerRef.current)
    closeTimerRef.current = null
    openTriggerRef.current = trigger
    setClosing(false)
    setDragY(0)
    setOpen(true)
  }

  const requestClose = useCallback(() => {
    if (closeTimerRef.current) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setOpen(false)
      return
    }
    setClosing(true)
    closeTimerRef.current = window.setTimeout(() => {
      closeTimerRef.current = null
      setOpen(false)
      setClosing(false)
      setDragY(0)
    }, SHEET_EXIT_MS)
  }, [])

  // The bar and the sheet are portaled to <body>; portals need the DOM.
  useEffect(() => {
    setMounted(true)
    return () => {
      if (closeTimerRef.current) window.clearTimeout(closeTimerRef.current)
    }
  }, [])

  useEffect(() => setOpen(false), [pathname])

  // Lock body scroll and trap focus while the sheet is open.
  useEffect(() => {
    if (!open) return
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const focusFrame = window.requestAnimationFrame(() => closeRef.current?.focus({ preventScroll: true }))

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault()
        requestClose()
        return
      }
      if (event.key !== 'Tab') return
      const focusable = Array.from(
        drawerRef.current?.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], input:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ) ?? [],
      )
      if (focusable.length === 0) {
        event.preventDefault()
        drawerRef.current?.focus()
        return
      }
      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      const active = document.activeElement
      if (event.shiftKey && (active === first || !drawerRef.current?.contains(active))) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && (active === last || !drawerRef.current?.contains(active))) {
        event.preventDefault()
        first.focus()
      }
    }

    document.addEventListener('keydown', onKeyDown)
    return () => {
      window.cancelAnimationFrame(focusFrame)
      document.body.style.overflow = previousOverflow
      document.removeEventListener('keydown', onKeyDown)
      openTriggerRef.current?.focus({ preventScroll: true })
    }
  }, [open, requestClose])

  // Drag-to-dismiss from the grab handle / title row. Upward drags rubber-band.
  function onDragStart(event: ReactPointerEvent<HTMLDivElement>) {
    if (event.button !== 0 || closing) return
    if ((event.target as HTMLElement).closest('a, button')) return
    dragStartRef.current = { y: event.clientY, time: performance.now() }
    event.currentTarget.setPointerCapture(event.pointerId)
    setDragging(true)
  }

  function onDragMove(event: ReactPointerEvent<HTMLDivElement>) {
    const start = dragStartRef.current
    if (!start) return
    const delta = event.clientY - start.y
    setDragY(delta > 0 ? delta : Math.max(delta * 0.25, -18))
  }

  function onDragEnd(event: ReactPointerEvent<HTMLDivElement>) {
    const start = dragStartRef.current
    if (!start) return
    dragStartRef.current = null
    setDragging(false)
    const delta = event.clientY - start.y
    const velocity = delta / Math.max(1, performance.now() - start.time)
    if (delta > DISMISS_DISTANCE || (delta > 24 && velocity > DISMISS_VELOCITY)) requestClose()
    else setDragY(0)
  }

  const sheetStyle: CSSProperties = closing
    ? { transform: 'translate3d(0, calc(100% + 2rem), 0)' }
    : dragY !== 0
      ? { transform: `translate3d(0, ${dragY}px, 0)`, transition: dragging ? 'none' : undefined }
      : {}
  const backdropStyle: CSSProperties = closing
    ? { opacity: 0 }
    : dragY > 0
      ? { opacity: Math.max(0.35, 1 - dragY / 420), transition: dragging ? 'none' : undefined }
      : {}

  // Vigento covers the whole screen on phones and has its own back button.
  if (!mounted || /^\/admin\/vigento(?:\/|$)/.test(pathname)) return null

  return (
    <>
      {createPortal(
        <nav
          ref={barRef}
          data-mobile-nav
          aria-label="ناوبری اصلی مدیریت"
          className="shell-bar shell-bar-ink fixed inset-x-3 z-40 mx-auto grid max-w-lg grid-cols-5 gap-0.5 p-1 [bottom:max(0.75rem,env(safe-area-inset-bottom))] md:hidden"
        >
          {PRIMARY_ITEMS.map((item) => {
            const Icon = item.icon
            const active = isAdminNavActive(pathname, item)
            const count = badges[item.href] ?? 0
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? 'page' : undefined}
                className={cn(BAR_ITEM, active ? 'font-bold' : 'font-medium')}
              >
                <span className="shell-bar-icon grid h-8 w-12 place-items-center rounded-full transition-colors duration-200">
                  <Icon className="h-[1.15rem] w-[1.15rem]" aria-hidden="true" />
                  {count > 0 && <span className="shell-bar-pip" aria-hidden="true" />}
                </span>
                <span className="shell-bar-label max-w-full truncate">{item.short}</span>
              </Link>
            )
          })}
          <button
            type="button"
            onClick={(event) => showDrawer(event.currentTarget)}
            aria-haspopup="dialog"
            aria-expanded={open}
            aria-controls="admin-mobile-navigation"
            aria-label="باز کردن منوی مدیریت"
            data-active={moreActive ? 'true' : undefined}
            className={cn(BAR_ITEM, moreActive ? 'font-bold' : 'font-medium')}
          >
            <span className="shell-bar-icon grid h-8 w-12 place-items-center rounded-full transition-colors duration-200">
              <NavGlyph name="more" className="h-[1.15rem] w-[1.15rem]" />
              {sheetWaiting && <span className="shell-bar-pip" aria-hidden="true" />}
            </span>
            <span className="shell-bar-label">بیشتر</span>
          </button>
          {/* Last, so the bar's :nth-child slots stay as they are. */}
          <BarIndicator barRef={barRef} />
        </nav>,
        document.body,
      )}

      {open && createPortal(
        <div dir="rtl" className="fixed inset-0 z-[100] md:hidden">
          <button
            type="button"
            tabIndex={-1}
            aria-label="بستن منوی مدیریت"
            onClick={requestClose}
            style={backdropStyle}
            className="dashboard-more-backdrop absolute inset-0 cursor-default bg-scrim/40 backdrop-blur-[3px]"
          />

          <aside
            ref={drawerRef}
            id="admin-mobile-navigation"
            role="dialog"
            aria-modal="true"
            aria-labelledby="admin-more-title"
            tabIndex={-1}
            style={sheetStyle}
            className="dashboard-more-sheet absolute inset-x-2 mx-auto flex max-h-[min(88dvh,40rem)] max-w-lg flex-col overflow-hidden rounded-sheet border border-white/80 bg-[var(--bg-base)] shadow-[0_-10px_40px_-12px_rgba(17,17,17,0.35)] outline-none [bottom:max(0.5rem,env(safe-area-inset-bottom))]"
          >
            {/* Grab zone: handle + title row. Dragging it down dismisses. */}
            <div
              onPointerDown={onDragStart}
              onPointerMove={onDragMove}
              onPointerUp={onDragEnd}
              onPointerCancel={onDragEnd}
              className="shrink-0 cursor-grab touch-none select-none px-4 pt-2 active:cursor-grabbing"
            >
              <span aria-hidden="true" className="mx-auto block h-[5px] w-9 rounded-full bg-black/[0.14]" />
              <div className="flex items-center justify-between gap-3 pb-1 pt-2">
                <h2 id="admin-more-title" className="ps-1 text-[15px] font-bold text-[var(--text-primary)]">بیشتر</h2>
                <button
                  ref={closeRef}
                  type="button"
                  onClick={requestClose}
                  aria-label="بستن منوی مدیریت"
                  className="grid h-9 w-9 place-items-center rounded-full bg-black/[0.05] text-[var(--text-secondary)] transition-colors hover:bg-black/[0.08] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 pb-3 pt-1 [scrollbar-width:none]">
              {/* Everything the bar does not show, as one launcher grid in the
                  rail's order (the user panel's sheet). Per-group rows left
                  one-tile rows and gaps; the whole set now reads at a glance. */}
              <nav aria-label="بخش‌های مدیریت">
                <ul className="grid grid-cols-3 gap-2">
                  {SHEET_ITEMS.map((item, index) => {
                    const Icon = item.icon
                    const active = isAdminNavActive(pathname, item)
                    const count = badges[item.href] ?? 0
                    return (
                      <li key={item.href} className="dashboard-more-row" style={{ '--row': Math.floor(index / 3) } as CSSProperties}>
                        <Link
                          href={item.mobileHref ?? item.href}
                          onClick={requestClose}
                          aria-current={active ? 'page' : undefined}
                          className={cn(
                            'spatial-press relative flex min-h-[5.5rem] flex-col items-center justify-center gap-2 rounded-[18px] px-1.5 py-3 text-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]',
                            active
                              ? 'bg-[#121110] text-[#f2c85b] shadow-[var(--shadow-control)]'
                              : 'border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-primary)] shadow-[var(--elev-1)] active:bg-[var(--bg-surface)]',
                          )}
                        >
                          <Icon className="h-[1.35rem] w-[1.35rem]" aria-hidden="true" />
                          <span className={cn('line-clamp-1 max-w-full text-[12.5px] leading-4', active ? 'font-bold text-white' : 'font-medium text-[var(--text-secondary)]')}>
                            {item.short}
                          </span>
                          {count > 0 && (
                            <span className="num-center absolute end-2 top-2 grid h-5 min-w-5 place-items-center rounded-full bg-[var(--signal)] px-1 text-[11.5px] font-bold leading-none tabular-nums text-white">
                              <span className="sr-only">{item.href === '/admin/mail' ? 'خوانده‌نشده: ' : 'در انتظار: '}</span>
                              {count > 99 ? `${nf.format(99)}+` : nf.format(count)}
                            </span>
                          )}
                        </Link>
                      </li>
                    )
                  })}
                </ul>
              </nav>

              {/* Leaving the console: three quiet pills on one row. */}
              <div className="dashboard-more-row mt-3 grid grid-cols-3 gap-2 border-t border-[var(--border-subtle)] pt-3" style={{ '--row': Math.ceil(SHEET_ITEMS.length / 3) } as CSSProperties}>
                <Link href="/overview" onClick={requestClose} className={FOOT_ITEM}>
                  <UserRound className="h-4 w-4 shrink-0" aria-hidden="true" />
                  پنل کاربر
                </Link>
                <Link href="/" target="_blank" rel="noreferrer" onClick={requestClose} className={FOOT_ITEM}>
                  <ExternalLink className="h-4 w-4 shrink-0" aria-hidden="true" />
                  سایت
                </Link>
                <form action={adminLogout} className="contents">
                  <button type="submit" className={cn(FOOT_ITEM, 'hover:text-danger active:text-danger')}>
                    <LogOut className="h-4 w-4 shrink-0 rtl:rotate-180" aria-hidden="true" />
                    خروج
                  </button>
                </form>
              </div>
            </div>
          </aside>
        </div>,
        document.body,
      )}
    </>
  )
}
