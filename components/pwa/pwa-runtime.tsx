'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { BellOff, BellRing, CheckCircle2, Compass, Download, Smartphone, WifiOff, X, type LucideIcon } from 'lucide-react'
import { InstallGuideSheet } from '@/components/pwa/install-guide'
import {
  INSTALL_AVAILABLE_EVENT,
  OPEN_INSTALL_GUIDE_EVENT,
  PUSH_ARRIVED_EVENT,
  PUSH_STATE_EVENT,
  readDeviceStatus,
  sendTestPush,
  subscribePush,
  unsubscribePush,
} from '@/lib/push/client'
import type { GuideKind } from '@/lib/push/platform'

/**
 * The panel as an installed app (mounted once in the dashboard layout).
 *
 * While this device does not get push notifications, a dismissible card
 * offers the next step for it (lib/push/platform → chooseGuide):
 *   • iPhone/iPad Safari → add to the Home Screen (the only way iOS allows
 *     notifications), other iOS browsers → open in Safari first;
 *   • Android and desktop Chrome/Edge → install the app, then allow;
 *   • installed, or push works in this tab → allow, straight from the tap;
 *   • blocked → how to re-allow it in this platform's settings.
 * The card opens InstallGuideSheet with the steps. Once allowed, the device
 * subscribes, gets a test notification and the card stops for good.
 *
 * It also tells the service worker who is signed in (a different user wipes
 * the offline copy) and turns this device's alerts off on logout.
 */

const DISMISS_DAYS = 7
const KEY_DISMISSED = 'vigent:push-guide-dismissed'

function dismissedRecently(): boolean {
  try {
    const at = Number(window.localStorage.getItem(KEY_DISMISSED) || 0)
    return at > 0 && Date.now() - at < DISMISS_DAYS * 86_400_000
  } catch {
    return false
  }
}

function rememberDismiss() {
  try {
    window.localStorage.setItem(KEY_DISMISSED, String(Date.now()))
  } catch {
    // Private mode: the card simply comes back next visit.
  }
}

/** Kinds the card is shown for (the rest need nothing, or nothing can be done). */
type CardKind = Exclude<GuideKind, 'done' | 'unsupported'>
type Card = { kind: CardKind; mobile: boolean } | { kind: 'success' } | null

function cardCopy(kind: CardKind, mobile: boolean, fa: boolean): { icon: LucideIcon; title: string; body: string; action: string } {
  const where = mobile ? (fa ? 'گوشی' : 'phone') : (fa ? 'کامپیوتر' : 'computer')
  switch (kind) {
    case 'ios-install':
    case 'android-install':
    case 'desktop-install':
      return {
        icon: mobile ? Smartphone : Download,
        title: fa ? `ویجنت را روی ${where}تان نصب کنید` : `Install Vigent on your ${where}`,
        body: fa
          ? 'با نصب پنل و روشن کردن اعلان‌ها، گفتگوی سپرده‌شده، سفارش و پرداخت تازه را همان لحظه می‌بینید.'
          : 'Install the panel and turn on notifications to see handed-over chats, orders and payments the moment they arrive.',
        action: fa ? 'راهنمای نصب' : 'Show me how',
      }
    case 'open-in-safari':
      return {
        icon: Compass,
        title: fa ? 'برای نصب، پنل را در Safari باز کنید' : 'Open the panel in Safari to install it',
        body: fa
          ? 'در آیفون، ویجنت از Safari روی صفحهٔ اصلی نصب می‌شود و بعد اعلان‌ها را می‌گیرد.'
          : 'On iPhone, Vigent is added to the Home Screen from Safari, then it can get notifications.',
        action: fa ? 'راهنما' : 'How to',
      }
    case 'open-in-browser':
      return {
        icon: Compass,
        title: fa ? 'پنل را در مرورگر باز کنید' : 'Open the panel in your browser',
        body: fa
          ? 'مرورگر داخل این برنامه نمی‌تواند ویجنت را نصب کند یا اعلان بفرستد.'
          : 'This in-app browser can’t install Vigent or show notifications.',
        action: fa ? 'راهنما' : 'How to',
      }
    case 'ios-update':
      return {
        icon: Smartphone,
        title: fa ? 'برای اعلان، iOS را به‌روز کنید' : 'Update iOS to get notifications',
        body: fa ? 'اعلان ویجنت در آیفون از iOS 16.4 به بعد کار می‌کند.' : 'Vigent’s notifications on iPhone need iOS 16.4 or later.',
        action: fa ? 'راهنما' : 'How to',
      }
    case 'blocked':
      return {
        icon: BellOff,
        title: fa ? 'اعلان‌های ویجنت روی این دستگاه مسدود است' : 'Vigent’s notifications are blocked here',
        body: fa
          ? 'تا دوباره اجازه ندهید، گفتگوها و سفارش‌های تازه روی این دستگاه خبر داده نمی‌شوند.'
          : 'Until you allow them again, new chats and orders won’t be announced on this device.',
        action: fa ? 'راهنمای رفع' : 'Fix it',
      }
    case 'enable':
    default:
      return {
        icon: BellRing,
        title: fa ? 'اعلان‌ها را روشن کنید' : 'Turn on notifications',
        body: fa
          ? 'گفتگویی که به شما سپرده می‌شود، سفارش، پرداخت و رزرو تازه را همان لحظه خبر می‌دهیم.'
          : 'Know the moment a chat is handed to you or an order, payment or booking arrives.',
        action: fa ? 'روشن کردن' : 'Turn on',
      }
  }
}

export function PwaRuntime({ userId, fa }: { userId: string; fa: boolean }) {
  const router = useRouter()
  const reduceMotion = useReducedMotion()
  const [card, setCard] = useState<Card>(null)
  const [guideOpen, setGuideOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const guideTriggerRef = useRef<HTMLElement | null>(null)
  const guideOpenRef = useRef(false)
  useEffect(() => {
    guideOpenRef.current = guideOpen
  }, [guideOpen])

  // Session + messages from the service worker.
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return
    const sw = navigator.serviceWorker
    void sw.ready.then((registration) => registration.active?.postMessage({ type: 'vigent:session', userId })).catch(() => undefined)
    const onMessage = (event: MessageEvent) => {
      const data = event.data as { type?: string; link?: string } | null
      if (data?.type === 'vigent:push') window.dispatchEvent(new Event(PUSH_ARRIVED_EVENT))
      if (data?.type === 'vigent:open' && data.link?.startsWith('/')) router.push(data.link)
    }
    sw.addEventListener('message', onMessage)
    return () => sw.removeEventListener('message', onMessage)
  }, [router, userId])

  // Logout on this device: stop its alerts and drop the offline copy.
  useEffect(() => {
    const onSubmit = (event: Event) => {
      const form = event.target as HTMLElement | null
      if (!form?.hasAttribute?.('data-vigent-logout')) return
      void unsubscribePush()
      navigator.serviceWorker?.controller?.postMessage({ type: 'vigent:logout' })
    }
    document.addEventListener('submit', onSubmit, true)
    return () => document.removeEventListener('submit', onSubmit, true)
  }, [])

  // Which offer (if any) this device gets.
  useEffect(() => {
    let cancelled = false
    const decide = async (silentResubscribe: boolean) => {
      const status = await readDeviceStatus()
      if (cancelled) return
      // Allowed earlier but this browser lost its subscription (cleared
      // data, a new VAPID key): register again without asking.
      if (silentResubscribe && status.permission === 'granted' && status.pushSupported && !status.subscribed) {
        await subscribePush()
        return
      }
      if (status.kind === 'done' || status.kind === 'unsupported') {
        setCard((current) => (current?.kind === 'success' ? current : null))
        return
      }
      if (status.permission === 'granted') return
      if (dismissedRecently() || guideOpenRef.current) return
      setCard({ kind: status.kind, mobile: status.device.os !== 'desktop' })
    }
    const timer = window.setTimeout(() => void decide(true), 2500)
    const onChange = () => void decide(false)
    const openGuide = () => {
      guideTriggerRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
      setGuideOpen(true)
    }
    window.addEventListener(PUSH_STATE_EVENT, onChange)
    window.addEventListener(INSTALL_AVAILABLE_EVENT, onChange)
    window.addEventListener('appinstalled', onChange)
    window.addEventListener(OPEN_INSTALL_GUIDE_EVENT, openGuide)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
      window.removeEventListener(PUSH_STATE_EVENT, onChange)
      window.removeEventListener(INSTALL_AVAILABLE_EVENT, onChange)
      window.removeEventListener('appinstalled', onChange)
      window.removeEventListener(OPEN_INSTALL_GUIDE_EVENT, openGuide)
    }
  }, [])

  // The success note retires itself.
  useEffect(() => {
    if (card?.kind !== 'success') return
    const timer = window.setTimeout(() => setCard(null), 6000)
    return () => window.clearTimeout(timer)
  }, [card])

  const dismiss = useCallback(() => {
    if (card && card.kind !== 'success') rememberDismiss()
    setCard(null)
  }, [card])

  async function act(trigger: HTMLElement) {
    if (!card || card.kind === 'success') return
    // Allowing needs this very tap on iOS: ask right here, no sheet first.
    if (card.kind === 'enable') {
      setBusy(true)
      try {
        const state = await subscribePush()
        if (state === 'subscribed') {
          await sendTestPush()
          setCard({ kind: 'success' })
          return
        }
        if (state === 'granted') {
          setCard(null)
          return
        }
      } finally {
        setBusy(false)
      }
    }
    guideTriggerRef.current = trigger
    setCard(null)
    setGuideOpen(true)
  }

  const content = card
    ? card.kind === 'success'
      ? {
          icon: CheckCircle2,
          title: fa ? 'اعلان‌ها روشن شد' : 'Notifications are on',
          body: fa ? 'یک اعلان آزمایشی فرستادیم؛ تا چند ثانیهٔ دیگر می‌رسد.' : 'We sent a test notification; it arrives in a few seconds.',
          action: null,
        }
      : cardCopy(card.kind, card.mobile, fa)
    : null
  const Icon = content?.icon ?? BellRing

  return (
    <>
      <AnimatePresence>
        {card && content && (
          <motion.aside
            key={card.kind}
            aria-label={content.title}
            data-pwa-prompt={card.kind}
            initial={reduceMotion ? { opacity: 0 } : { y: 24, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={reduceMotion ? { opacity: 0 } : { y: 24, opacity: 0 }}
            transition={{ duration: 0.24, ease: [0.23, 1, 0.32, 1] }}
            className="fixed inset-x-3 bottom-[calc(env(safe-area-inset-bottom)+5.25rem)] z-[60] mx-auto max-w-md overflow-hidden rounded-[22px] border border-black/[0.06] bg-white shadow-[0_18px_50px_-18px_rgba(17,17,17,0.45)] sm:bottom-6 sm:end-6 sm:start-auto sm:mx-0 sm:w-[25rem]"
          >
            <div className="flex items-start gap-3 p-3.5 pe-2">
              <span className={card.kind === 'success'
                ? 'relative grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-[var(--ok-soft)] text-[var(--ok-ink)]'
                : 'relative grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-black text-white shadow-[0_6px_16px_-8px_rgba(17,17,17,0.6)]'}
              >
                <Icon className="h-5 w-5" aria-hidden="true" />
                {card.kind !== 'success' && card.kind !== 'blocked' && (
                  <span aria-hidden="true" className="absolute -end-1 -top-1 grid h-[18px] w-[18px] place-items-center rounded-full border-2 border-white bg-[var(--signal)]">
                    <BellRing className="h-2.5 w-2.5 text-white" />
                  </span>
                )}
              </span>
              <span className="min-w-0 flex-1 pt-0.5">
                <span className="block text-[14px] font-bold leading-6 text-[var(--text-primary)]">{content.title}</span>
                <span className="mt-0.5 block text-[12.5px] leading-[1.35rem] text-[var(--text-muted)]">{content.body}</span>
              </span>
              <button
                type="button"
                onClick={dismiss}
                aria-label={fa ? 'بستن' : 'Close'}
                className="-mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[var(--text-muted)] hover:bg-black/[0.04] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            {content.action && (
              <div className="flex items-center gap-2 border-t border-black/[0.05] bg-[var(--bg-surface)]/60 px-3.5 py-2.5">
                <button
                  type="button"
                  disabled={busy}
                  onClick={(event) => void act(event.currentTarget)}
                  className="spatial-press inline-flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-full bg-black px-4 text-[13px] font-bold text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] focus-visible:ring-offset-2 disabled:opacity-60"
                >
                  {content.action}
                </button>
                <button
                  type="button"
                  onClick={dismiss}
                  className="spatial-press inline-flex min-h-10 items-center rounded-full px-4 text-[13px] font-bold text-[var(--text-secondary)] hover:bg-black/[0.05] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
                >
                  {fa ? 'بعداً' : 'Later'}
                </button>
              </div>
            )}
          </motion.aside>
        )}
      </AnimatePresence>

      <InstallGuideSheet open={guideOpen} fa={fa} triggerRef={guideTriggerRef} onClose={() => setGuideOpen(false)} />
    </>
  )
}

/**
 * Offline → a slim bar above the whole panel: what is on screen is the last
 * saved copy. It sits in the page flow (mounted before the dashboard canvas),
 * so it pushes the header and sidebar down instead of covering them, and
 * scrolls away under the sticky header.
 */
export function OfflineBanner({ fa }: { fa: boolean }) {
  const reduceMotion = useReducedMotion()
  const [offline, setOffline] = useState(false)

  useEffect(() => {
    const update = () => setOffline(!navigator.onLine)
    update()
    window.addEventListener('online', update)
    window.addEventListener('offline', update)
    return () => {
      window.removeEventListener('online', update)
      window.removeEventListener('offline', update)
    }
  }, [])

  return (
    <AnimatePresence initial={false}>
      {offline && (
        <motion.div
          key="offline"
          role="status"
          initial={reduceMotion ? { opacity: 0 } : { height: 0, opacity: 0 }}
          animate={reduceMotion ? { opacity: 1 } : { height: 'auto', opacity: 1 }}
          exit={reduceMotion ? { opacity: 0 } : { height: 0, opacity: 0 }}
          transition={{ duration: 0.2, ease: [0.23, 1, 0.32, 1] }}
          className="relative z-40 overflow-hidden bg-[#111] text-white"
        >
          <div className="flex items-center justify-center gap-2 px-4 pb-2 pt-[max(0.5rem,env(safe-area-inset-top))] text-center text-[12px] font-semibold">
            <WifiOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            {fa ? 'آفلاین هستید — آخرین نسخهٔ ذخیره‌شده نمایش داده می‌شود و تغییرات ارسال نمی‌شوند.' : 'You are offline — showing the last saved copy; changes are not sent.'}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
