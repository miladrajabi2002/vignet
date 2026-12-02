'use client'

import { useEffect, useState } from 'react'
import { BellRing } from 'lucide-react'
import { OPEN_INSTALL_GUIDE_EVENT, PUSH_STATE_EVENT, readPushState, type PushState } from '@/lib/push/client'

/** States one tap can still fix; «denied» needs the browser's own settings. */
const FIXABLE: PushState[] = ['default', 'needs-install', 'granted']

/**
 * «اعلان این دستگاه خاموش است»: only while this device gets no push
 * alerts and the install + notifications guide can turn them on.
 * A small inset callout with a real (outlined) button, not a bare strip of
 * text. Outlined so the card keeps one dark button: the most urgent row.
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
    <div className="mx-3.5 mb-3.5 mt-1 flex flex-wrap items-center gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[#fafaf8] p-3 lg:mx-0 lg:mb-0 lg:mt-3">
      <span aria-hidden className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-white text-[var(--text-primary)] shadow-[0_0_0_1px_rgba(17,17,17,.06)]">
        <BellRing className="h-4 w-4" />
      </span>
      <span className="min-w-[10rem] flex-1">
        <b className="block text-[13px] leading-5 text-[var(--text-primary)]">
          {fa ? 'اعلان این دستگاه خاموش است' : 'Alerts are off on this device'}
        </b>
        <span className="block text-[12px] leading-5 text-[var(--text-muted)]">
          {fa ? 'گفتگوی سپرده‌شده را همان لحظه روی گوشی ببینید' : 'See handed-off chats the moment they arrive'}
        </span>
      </span>
      <button
        type="button"
        onClick={() => window.dispatchEvent(new Event(OPEN_INSTALL_GUIDE_EVENT))}
        className="spatial-press inline-flex min-h-9 shrink-0 items-center rounded-[10px] border border-[var(--border-default)] bg-white px-3 text-[12.5px] font-bold text-[var(--text-primary)] hover:bg-[var(--bg-base)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] focus-visible:ring-offset-2"
      >
        {fa ? 'روشن کردن' : 'Turn on'}
      </button>
    </div>
  )
}
