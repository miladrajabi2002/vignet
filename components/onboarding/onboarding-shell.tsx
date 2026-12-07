'use client'

import type { ReactNode } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useLocale } from 'next-intl'
import { ChevronLeft } from '@/components/ui/icons'
import { SetupHeader } from '@/components/onboarding/setup-frame'

/**
 * Everything the owner sees before setup is finished. On /onboarding the
 * setup card owns the screen (its own progress bar sits inside the card);
 * on the pages setup sends them to (Instagram, channels, products) the same
 * header offers the way back.
 */
export function OnboardingShell({ headerExtra, children }: { headerExtra?: ReactNode; children: ReactNode }) {
  const pathname = usePathname()
  const fa = useLocale() !== 'en'
  const away = pathname !== '/onboarding'

  return (
    <div className="onboarding-shell min-h-dvh bg-[var(--bg-base)]">
      <SetupHeader
        fa={fa}
        className={away ? 'bg-[var(--bg-base)] shadow-[0_1px_0_var(--border-subtle)]' : undefined}
        action={(
          <>
            {headerExtra}
            {away && (
              <Link href="/onboarding" className="spatial-press me-1 inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-full bg-[var(--text-primary)] px-3.5 text-[13px] font-semibold text-[var(--on-ink)] shadow-[var(--shadow-control)]">
                {fa ? 'ادامه راه‌اندازی' : 'Continue setup'}
                <ChevronLeft className="h-3.5 w-3.5 ltr:rotate-180" />
              </Link>
            )}
          </>
        )}
      />
      {away
        ? <main className="px-4 pb-10 pt-[calc(var(--setup-header-h)+1rem)] sm:px-6">{children}</main>
        : <main>{children}</main>}
    </div>
  )
}
