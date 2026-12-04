'use client'

import { useEffect, useRef, useState } from 'react'
import { useLocale } from 'next-intl'
import { CheckCircle2, Loader2, RefreshCw, TriangleAlert } from '@/components/ui/icons'
import { cn } from '@/lib/utils'

export interface CheckoutSwitchView {
  on: boolean
  at: string
}

const STALE_MS = 30 * 60 * 1000

/**
 * The plugin's «پذیرش لینک پرداخت از گفتگو» switch, as the store last
 * answered. Checks the store again by itself when the answer is old, and on
 * «بررسی دوباره».
 */
export function CheckoutSwitchNote({ host, initial, className }: { host: string; initial: CheckoutSwitchView | null; className?: string }) {
  const fa = useLocale() !== 'en'
  const [state, setState] = useState(initial)
  const [checking, setChecking] = useState(false)
  const [unreachable, setUnreachable] = useState(false)
  const started = useRef(false)

  async function check(force: boolean) {
    setChecking(true)
    try {
      const res = await fetch('/api/store/checkout-switch', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ force }) })
      const data = (await res.json().catch(() => null)) as { state: CheckoutSwitchView | null; reachable: boolean } | null
      if (data?.state) setState(data.state)
      setUnreachable(!data?.reachable)
    } catch {
      setUnreachable(true)
    } finally {
      setChecking(false)
    }
  }

  useEffect(() => {
    if (started.current) return
    started.current = true
    const at = initial ? Date.parse(initial.at) : NaN
    if (!initial || !Number.isFinite(at) || Date.now() - at > STALE_MS) void check(false)
  }, [initial])

  const adminUrl = `https://${host}/wp-admin/admin.php?page=vigent-woo`
  const retry = (
    <button type="button" onClick={() => check(true)} disabled={checking} className="inline-flex min-h-9 items-center gap-1 font-bold underline-offset-4 hover:underline disabled:opacity-60">
      {checking ? <Loader2 className="size-3.5 animate-spin motion-reduce:animate-none" aria-hidden /> : <RefreshCw className="size-3.5" aria-hidden />}
      {fa ? 'بررسی دوباره' : 'Check again'}
    </button>
  )

  let tone: 'ok' | 'warn' | 'muted'
  let text: string
  if (state?.on && !unreachable) {
    tone = 'ok'
    text = fa ? 'در افزونهٔ ویجنت، «پذیرش لینک پرداخت از گفتگو» روشن است.' : '«Accept payment links from chat» is on in the Vigent plugin.'
  } else if (state && !state.on) {
    tone = 'warn'
    text = fa
      ? 'سایت پرداخت از گفتگو را نمی‌پذیرد: «پذیرش لینک پرداخت از گفتگو» در افزونهٔ ویجنت خاموش است، یا ووکامرس سایت از نسخهٔ ۷ قدیمی‌تر است. تا درست نشود، لینک پرداخت فرستاده نمی‌شود و سفارش‌ها پیش‌سفارش ثبت می‌شوند.'
      : 'The site does not accept payment from chat: «Accept payment links from chat» is off in the Vigent plugin, or its WooCommerce is older than 7. Until fixed, no payment link is sent and orders are filed as pre-orders.'
  } else if (checking) {
    tone = 'muted'
    text = fa ? 'در حال پرسیدن از افزونه…' : 'Asking the plugin…'
  } else {
    tone = 'muted'
    text = fa
      ? 'سایت به درخواست ویجنت جواب نداد، پس وضعیت این گزینه معلوم نیست. در افزونهٔ ویجنت مطمئن شوید «پذیرش لینک پرداخت از گفتگو» روشن است.'
      : 'The site did not answer Vigent, so this setting is unknown. Make sure «Accept payment links from chat» is on in the Vigent plugin.'
  }

  return (
    <div
      role="status"
      className={cn(
        'flex flex-wrap items-center gap-x-3 gap-y-1 text-[12.5px] leading-6',
        tone === 'ok' && 'text-emerald-800',
        tone === 'warn' && 'text-amber-900',
        tone === 'muted' && 'text-[var(--text-secondary)]',
        className,
      )}
    >
      {tone === 'ok' ? <CheckCircle2 className="size-4 shrink-0" aria-hidden /> : tone === 'warn' ? <TriangleAlert className="size-4 shrink-0" aria-hidden /> : null}
      <span className="min-w-0 flex-1">{text}</span>
      {tone !== 'ok' && (
        <a href={adminUrl} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-9 items-center font-bold underline-offset-4 hover:underline">
          {fa ? 'باز کردن افزونه در وردپرس' : 'Open the plugin in WordPress'}
        </a>
      )}
      {retry}
    </div>
  )
}
