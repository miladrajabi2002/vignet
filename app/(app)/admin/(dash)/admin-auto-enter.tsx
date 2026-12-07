'use client'

import { useEffect, useRef } from 'react'
import AdminDashLoading from './loading'
import { enterAdminFromDashboard } from '@/app/actions/impersonation'

const ATTEMPT_KEY = 'vigent:admin-auto-enter'

/**
 * Shown instead of the admin shell when the platform owner, signed in to the
 * dashboard, opens an /admin link without an admin cookie. Mints the cookie
 * and reloads the same page. One attempt per tab: if the cookie did not stick,
 * the second visit falls back to the user panel instead of looping.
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
      // storage blocked: the server check still turns non-owners away
    }
    if (retried) {
      window.location.replace('/overview')
      return
    }

    enterAdminFromDashboard(target)
      .then((path) => window.location.replace(path))
      .catch(() => window.location.replace('/overview'))
  }, [])

  // A-2: the console's own outline (dark rail + dashboard skeleton) while the
  // cookie is minted, instead of a blank page with one line of text.
  return (
    <div dir="rtl" className="flex min-h-dvh bg-[var(--bg-base)] font-fa">
      <span className="sr-only" role="status">در حال ورود به پنل مدیریت…</span>
      <div aria-hidden className="hidden w-[248px] shrink-0 flex-col gap-2 bg-[#121110] p-4 lg:flex">
        <div className="mb-4 h-10 rounded-control bg-white/[0.06]" />
        <div className="mb-3 h-11 rounded-control bg-[#d4a017]/25" />
        {Array.from({ length: 9 }, (_, i) => (
          <div key={i} className="h-8 rounded-chip bg-white/[0.05]" />
        ))}
      </div>
      <div className="min-w-0 flex-1 px-4 pt-6 md:px-8">
        <AdminDashLoading />
      </div>
    </div>
  )
}
