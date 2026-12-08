'use client'

import { useEffect, useState } from 'react'
import { BellRing, LoaderCircle } from '@/components/ui/icons'
import { OPEN_INSTALL_GUIDE_EVENT, PUSH_STATE_EVENT, readPushState, sendTestPush, subscribePush, type PushState } from '@/lib/push/client'
import { detectDevice } from '@/lib/push/platform'

/** States one tap can still fix; «denied» needs the browser's own settings. */
const FIXABLE: PushState[] = ['default', 'needs-install', 'granted']

/**
 * «اعلان این دستگاه خاموش است»: only while this device gets no push
 * alerts and the install + notifications guide can turn them on.
 * The card's one inset (.ui-callout, the same as the notification panel's),
 * with a real (outlined) button. Outlined so the card keeps one dark button: the most
 * urgent row.
 */
export function NotifyRow({ lang }: { lang: 'fa' | 'en' }) {
  const fa = lang === 'fa'
  const [state, setState] = useState<PushState | null>(null)
  const [asking, setAsking] = useState(false)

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

  // Desktop browsers notify from a normal tab: the tap asks right away (the
  // permission prompt needs this very click in Safari). Installing is offered
  // later, once alerts are on. Phones still go through the guide.
  async function turnOn() {
    const desktop = detectDevice(navigator.userAgent, navigator.maxTouchPoints).os === 'desktop'
    if (!desktop || state !== 'default') {
      window.dispatchEvent(new Event(OPEN_INSTALL_GUIDE_EVENT))
      return
    }
    setAsking(true)
    try {
      if ((await subscribePush()) === 'subscribed') void sendTestPush()
    } finally {
      setAsking(false)
    }
  }

  if (!state || !FIXABLE.includes(state)) return null
  return (
    <div className="ui-callout mx-3.5 mb-3.5 mt-1 flex-wrap lg:mx-0 lg:mb-0 lg:mt-3">
      <span aria-hidden className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-[var(--bg-elevated)] text-[var(--text-primary)] shadow-[0_0_0_1px_var(--border-subtle)]">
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
        onClick={() => void turnOn()}
        disabled={asking}
        className="spatial-press inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-chip border border-[var(--border-default)] bg-[var(--bg-elevated)] px-3 text-[13px] font-bold text-[var(--text-primary)] hover:bg-[var(--bg-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] focus-visible:ring-offset-2"
      >
        {asking && <LoaderCircle aria-hidden="true" className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none" />}
        {fa ? 'روشن کردن' : 'Turn on'}
      </button>
    </div>
  )
}
