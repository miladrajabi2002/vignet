'use client'

import { useLocale } from 'next-intl'
import { useState } from 'react'
import { SegmentIndicator } from '@/components/ui/segment-indicator'
import type { Locale } from '@/lib/locale'
import { cn } from '@/lib/utils'

/*
 * The panel's language switch: the desktop top bar (a round button next to
 * the theme switch) and the phone's «بیشتر» sheet (a segment under «ظاهر
 * پنل»). The choice is saved on the account (/api/locale → User.language),
 * so it follows the user to every device and to both domains.
 */

/**
 * Save the language and reload. The panel has no /en URLs (that prefix is the
 * public site's), so the page stays where it is. A full reload applies
 * lang/dir at the document root and picks up the current client bundle.
 */
export async function switchPanelLanguage(next: Locale): Promise<boolean> {
  try {
    const response = await fetch('/api/locale', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ locale: next }),
    })
    if (!response.ok) throw new Error(`Locale update failed (${response.status})`)
    window.location.reload()
    return true
  } catch (error) {
    console.error('[locale] Failed to switch language', error)
    return false
  }
}

function usePanelLanguage() {
  const locale = useLocale() as Locale
  const [pending, setPending] = useState(false)
  const choose = async (next: Locale) => {
    if (next === locale || pending) return
    setPending(true)
    if (!(await switchPanelLanguage(next))) setPending(false)
  }
  return { locale, pending, choose }
}

/** Desktop top bar: shows the language it switches to. */
export function LanguageToggle({ className }: { className?: string }) {
  const { locale, pending, choose } = usePanelLanguage()
  const fa = locale === 'fa'
  const label = fa ? 'Switch to English' : 'تغییر زبان به فارسی'
  return (
    <button
      type="button"
      onClick={() => choose(fa ? 'en' : 'fa')}
      disabled={pending}
      aria-label={label}
      title={label}
      className={cn('shell-ibtn disabled:opacity-50', className)}
    >
      <span className={cn('text-[12px] font-semibold leading-none', fa ? 'font-mono tracking-wide' : '')} lang={fa ? 'en' : 'fa'}>
        {fa ? 'EN' : 'فا'}
      </span>
    </button>
  )
}

/** «زبان» in the phone's «بیشتر» sheet: فارسی / English. */
export function LanguageSegment() {
  const { locale, pending, choose } = usePanelLanguage()
  const options: { value: Locale; label: string }[] = [
    { value: 'fa', label: 'فارسی' },
    { value: 'en', label: 'English' },
  ]
  return (
    <div role="radiogroup" aria-label={locale === 'fa' ? 'زبان پنل' : 'Panel language'} aria-busy={pending} className="ui-seg grid w-[10.5rem] shrink-0 grid-cols-2">
      {options.map(({ value, label }) => (
        <button
          key={value}
          type="button"
          role="radio"
          lang={value}
          aria-checked={locale === value}
          data-active={locale === value}
          disabled={pending}
          onClick={() => choose(value)}
          className="ui-seg-tab min-h-9 px-2.5 text-[13px]"
        >
          {label}
        </button>
      ))}
      <SegmentIndicator />
    </div>
  )
}
