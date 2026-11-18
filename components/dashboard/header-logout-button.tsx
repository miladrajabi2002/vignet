'use client'

import { LogOut } from 'lucide-react'
import { logout } from '@/app/actions/auth'

/**
 * The header's sign-out button. `logout` hands back where to go instead of
 * redirecting on the server, so the browser does a full page load there and
 * nothing of the signed-out account stays mounted.
 */
export function HeaderLogoutButton({ label }: { label: string }) {
  return (
    <form action={async () => window.location.assign(await logout())} data-vigent-logout="">
      <button
        type="submit"
        aria-label={label}
        className="spatial-press hidden h-12 w-12 items-center justify-center rounded-card border border-black/[0.07] bg-white/80 text-[var(--text-muted)] shadow-[var(--elev-1)] hover:border-black/[0.12] hover:bg-white hover:text-[var(--text-primary)] sm:inline-flex xl:h-14 xl:w-14 xl:rounded-card"
      >
        <LogOut className="h-[1.05rem] w-[1.05rem] rtl:rotate-180 xl:h-[1.15rem] xl:w-[1.15rem]" />
      </button>
    </form>
  )
}
