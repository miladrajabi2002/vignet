'use client'

import { useEffect, useRef } from 'react'
import { LoaderCircle } from '@/components/ui/icons'
import { enterAdminFromDashboard } from '@/app/actions/impersonation'

const ATTEMPT_KEY = 'vigent:admin-auto-enter'

/**
 * Shown instead of the admin shell when the platform owner, signed in to the
 * dashboard, opens an /admin link without an admin cookie. Mints the cookie
 * and reloads the same page. One attempt per tab: if the cookie did not stick,
 * the second visit falls back to the login form instead of looping.
 */
export function AdminAutoEnter() {
  const started = useRef(false)

  useEffect(() => {
    if (started.current) return
    started.current = true

    const target = `${window.location.pathname}${window.location.search}`
    let retried = false
    try {
      const last = Number(window.sessionStorage.getItem(ATTEMPT_KEY) ?? 0)
      retried = Date.now() - last < 15_000
      if (retried) window.sessionStorage.removeItem(ATTEMPT_KEY)
      else window.sessionStorage.setItem(ATTEMPT_KEY, String(Date.now()))
    } catch {
      // storage blocked: the server check still sends non-owners to login
    }
    if (retried) {
      window.location.replace('/admin/login')
      return
    }

    enterAdminFromDashboard(target)
      .then((path) => window.location.replace(path))
      .catch(() => window.location.replace('/admin/login'))
  }, [])

  return (
    <div dir="rtl" className="flex min-h-dvh items-center justify-center gap-2 bg-[var(--bg-base)] font-fa text-[14px] text-[var(--text-muted)]">
      <LoaderCircle aria-hidden="true" className="h-4 w-4 animate-spin motion-reduce:animate-none" />
      در حال ورود به پنل مدیریت…
    </div>
  )
}
