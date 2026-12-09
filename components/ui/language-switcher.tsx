'use client'

import { useLocale } from 'next-intl'
import { useState, type ReactNode } from 'react'
import { Languages } from '@/components/ui/icons'
import { cn } from '@/lib/utils'
import { switchPanelLanguage } from '@/components/dashboard/panel-language'

export function LanguageSwitcher({ className, children, bare = false }: { className?: string; children?: ReactNode; bare?: boolean }) {
  const locale = useLocale()
  const [isPending, setIsPending] = useState(false)

  // Used inside the panel (settings), which has no /en URLs: save the choice
  // on the account and reload in place (components/dashboard/panel-language).
  const toggle = async () => {
    setIsPending(true)
    if (!(await switchPanelLanguage(locale === 'fa' ? 'en' : 'fa'))) setIsPending(false)
  }

  return (
    <button
      type="button"
      onClick={toggle}
      disabled={isPending}
      // Custom children carry their own visible (or sr-only) name; a
      // different aria-label would hide it from voice-control users.
      aria-label={children ? undefined : locale === 'fa' ? 'تغییر زبان' : 'Switch language'}
      className={cn(
        bare
          ? 'disabled:opacity-50'
          : 'inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-[var(--border-default)] px-2.5 py-1.5 text-sm text-[var(--text-secondary)] transition-colors hover:border-[var(--border-hover)] hover:text-[var(--text-primary)] disabled:opacity-50',
        className,
      )}
    >
      {children ?? (
        <>
          <Languages className="h-4 w-4" />
          <span className="font-mono uppercase">{locale === 'fa' ? 'EN' : 'فا'}</span>
        </>
      )}
    </button>
  )
}
