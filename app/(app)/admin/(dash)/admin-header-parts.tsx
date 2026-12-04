'use client'

import { useEffect, useRef } from 'react'
import { usePathname } from 'next/navigation'
import { Search } from '@/components/ui/icons'
import { adminPageLabel } from './nav-items'

/**
 * The top bar's quick find: a user by name, phone or business. It opens the
 * users list filtered by what was typed (`/admin/users?q=`). ⌘K / Ctrl+K
 * focuses it from anywhere in the console.
 */
export function AdminQuickFind() {
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        inputRef.current?.focus()
        inputRef.current?.select()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  return (
    <form action="/admin/users" method="GET" role="search" className="topbar-search" autoComplete="off">
      <Search className="h-4 w-4 shrink-0" aria-hidden="true" />
      <input
        ref={inputRef}
        type="search"
        name="q"
        enterKeyHint="search"
        placeholder="جستجوی کاربر، شماره یا کسب‌وکار…"
        aria-label="جستجوی کاربر، شماره یا کسب‌وکار"
      />
      <kbd className="kbd">⌘K</kbd>
    </form>
  )
}

/** Phones: the start of the header names the open page. */
export function AdminPhoneTitle() {
  const pathname = usePathname()
  return (
    <div className="mhead-title">
      <span className="rail-mark" aria-hidden="true">و</span>
      <span className="min-w-0">
        <b>{adminPageLabel(pathname)}</b>
        <small>پنل مدیریت ویجنت</small>
      </span>
    </div>
  )
}
