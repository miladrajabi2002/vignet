'use client'

import { useEffect, useState } from 'react'
import { Bell } from 'lucide-react'
import { OPEN_INSTALL_GUIDE_EVENT, PUSH_STATE_EVENT, readPushState, type PushState } from '@/lib/push/client'

/** States one tap can still fix; «denied» needs the browser's own settings. */
const FIXABLE: PushState[] = ['default', 'needs-install', 'granted']

/**
 * «اعلان این دستگاه خاموش است»: only while this device gets no push
 * alerts and the install + notifications guide can turn them on.
 */
export function NotifyRow({ lang }: { lang: 'fa' | 'en' }) {
  const fa = lang === 'fa'
  const [state, setState] = useState<PushState | null>(null)

  useEffect(() => {
    let cancelled = false
    const read = () => { void readPushState().then((next) => { if (!cancelled) setState(next) }).catch(() => null) }
    read()
    window.addEventListener(PUSH_STATE_EVENT, read)
    return () => {
      cancelled = true
      window.removeEventListener(PUSH_STATE_EVENT, read)
    }
  }, [])

  if (!state || !FIXABLE.includes(state)) return null
  return (
    <button
      type="button"
      onClick={() => window.dispatchEvent(new Event(OPEN_INSTALL_GUIDE_EVENT))}
      className="flex min-h-[52px] w-full items-center gap-2.5 border-0 bg-[#f5f5f3] px-3.5 py-2 text-start text-[12.5px] leading-5 text-[var(--text-secondary)] lg:mt-2 lg:min-h-0 lg:rounded-xl lg:px-3 lg:py-2.5"
    >
      <Bell aria-hidden className="h-[17px] w-[17px] shrink-0 text-[var(--text-primary)]" />
      <span className="flex-1">
        <span className="lg:hidden">{fa ? 'این‌ها را با اعلان گوشی بگیرید' : 'Get these as phone alerts'}</span>
        <span className="max-lg:hidden">{fa ? 'اعلان این دستگاه خاموش است' : 'Alerts are off on this device'}</span>
      </span>
      <b className="text-[var(--text-primary)]">{fa ? 'روشن کردن' : 'Turn on'}</b>
    </button>
  )
}
