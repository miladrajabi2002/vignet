'use client'

import { useCallback, useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import {
  BellOff,
  BellRing,
  CalendarCheck,
  CreditCard,
  Loader2,
  MessageSquareText,
  Monitor,
  ShoppingBag,
  Smartphone,
  Trash2,
  UserRoundCheck,
  Wallet,
  WifiOff,
  type LucideIcon,
} from '@/components/ui/icons'
import { AutoSaveStatus } from '@/components/ui/auto-save-status'
import { SwitchTrack } from '@/components/ui/switch'
import { useAutoSave } from '@/lib/hooks/use-auto-save'
import { notificationPreferences, type NotificationPreference, type NotificationPreferences } from '@/lib/notifications/preferences'
import { cn } from '@/lib/utils'
import {
  OPEN_INSTALL_GUIDE_EVENT,
  PUSH_STATE_EVENT,
  readDeviceStatus,
  sendTestPush,
  serviceWorkerRegistration,
  subscribePush,
} from '@/lib/push/client'
import { detectDevice, deviceLabel, type GuideKind } from '@/lib/push/platform'
import type { GuideStatus } from '@/components/pwa/install-guide'

/**
 * Settings → «اعلان‌ها»: whether this device gets push notifications (and the
 * one next step if not), the owner's other devices that do, and what is
 * announced. The step-by-step guide itself is the shared InstallGuideSheet,
 * opened through OPEN_INSTALL_GUIDE_EVENT (components/pwa/pwa-runtime).
 */

export interface PushDeviceRow {
  id: string
  userAgent: string | null
  /** Last characters of the push endpoint, to recognise this browser. */
  endpointTail: string
  createdAt: string
  lastSentAt: string | null
}

const TOPICS = {
  handoffNotifications: { icon: UserRoundCheck, fa: 'انتقال گفتگو به اپراتور', en: 'Chats handed over to you' },
  operatorMessageNotifications: { icon: MessageSquareText, fa: 'پیام جدید پس از انتقال', en: 'New messages after handoff' },
  orderNotifications: { icon: ShoppingBag, fa: 'سفارش و پیش‌سفارش', en: 'Orders and pre-orders' },
  paymentNotifications: { icon: Wallet, fa: 'پرداخت و واریز', en: 'Payments and deposits' },
  bookingNotifications: { icon: CalendarCheck, fa: 'رزرو و ثبت‌نام', en: 'Bookings and sign-ups' },
  billingNotifications: { icon: CreditCard, fa: 'اعتبار و پلن', en: 'Credit and plan' },
  connectionNotifications: { icon: WifiOff, fa: 'قطع شدن اتصال', en: 'Connection issues' },
} satisfies Record<NotificationPreference, { icon: LucideIcon; fa: string; en: string }>

function NotificationTopicSetting({
  preference,
  enabled: initialEnabled,
  fa,
}: {
  preference: NotificationPreference
  enabled: boolean
  fa: boolean
}) {
  const [enabled, setEnabled] = useState(initialEnabled)
  const topic = TOPICS[preference]
  const Icon = topic.icon
  const auto = useAutoSave({
    value: enabled,
    delay: 0,
    save: async (next) => {
      const response = await fetch('/api/workspace/notification-settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ preference, enabled: next }),
        keepalive: true,
      })
      if (!response.ok) throw new Error('SAVE_FAILED')
    },
  })

  return (
    <li>
      <button
        type="button"
        role="switch"
        aria-checked={enabled}
        aria-busy={auto.busy || undefined}
        onClick={() => setEnabled((current) => !current)}
        className="flex min-h-12 w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-start hover:bg-[var(--bg-hover)] focus-visible:z-10 focus-visible:outline focus-visible:-outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
      >
        <Icon className="h-4 w-4 shrink-0 text-[var(--text-muted)]" aria-hidden="true" />
        <span className="min-w-0 flex-1 text-[13px] font-semibold leading-5 text-[var(--text-primary)]">{fa ? topic.fa : topic.en}</span>
        <SwitchTrack checked={enabled} pending={auto.busy} />
      </button>
      <AutoSaveStatus status={auto.status} onRetry={auto.flush} idleLabel={null} className="mb-2 ms-2.5" />
    </li>
  )
}

function statusChip(kind: GuideKind, fa: boolean): { label: string; tone: string } {
  if (kind === 'done') return { label: fa ? 'روشن' : 'On', tone: 'ui-chip-ok' }
  if (kind === 'blocked') return { label: fa ? 'مسدود' : 'Blocked', tone: 'ui-chip-danger' }
  if (kind === 'unsupported') return { label: fa ? 'پشتیبانی نمی‌شود' : 'Not supported', tone: 'ui-chip-neutral' }
  if (kind === 'enable') return { label: fa ? 'خاموش' : 'Off', tone: 'ui-chip-warn' }
  return { label: fa ? 'نیاز به نصب' : 'Needs install', tone: 'ui-chip-warn' }
}

function statusLine(kind: GuideKind, fa: boolean): string {
  switch (kind) {
    case 'done': return fa ? 'این دستگاه اعلان‌ها را حتی با پنل بسته می‌گیرد.' : 'This device gets alerts even with the panel closed.'
    case 'blocked': return fa ? 'اعلان برای ویجنت در این مرورگر رد شده است؛ راهنما نشان می‌دهد کجا دوباره روشنش کنید.' : 'Notifications were declined in this browser; the guide shows where to turn them back on.'
    case 'enable': return fa ? 'با یک لمس اعلان‌ها روی این دستگاه روشن می‌شود.' : 'One tap turns notifications on for this device.'
    case 'ios-install': return fa ? 'در آیفون، اول ویجنت را به صفحهٔ اصلی اضافه کنید؛ اعلان فقط برای برنامهٔ نصب‌شده می‌آید.' : 'On iPhone, add Vigent to the Home Screen first; only the installed app gets notifications.'
    case 'open-in-safari': return fa ? 'برای نصب در آیفون، پنل را در Safari باز کنید.' : 'To install on iPhone, open the panel in Safari.'
    case 'ios-update': return fa ? 'اعلان در آیفون از iOS 16.4 به بعد کار می‌کند.' : 'iPhone notifications need iOS 16.4 or later.'
    case 'open-in-browser': return fa ? 'این مرورگر داخل برنامه است؛ پنل را در Chrome باز کنید.' : 'This is an in-app browser; open the panel in Chrome.'
    case 'android-install':
    case 'desktop-install': return fa ? 'پنل را نصب کنید و اعلان‌ها را روشن کنید تا کارهای تازه همان لحظه خبر داده شوند.' : 'Install the panel and turn on notifications to hear about new work right away.'
    default: return fa ? 'این مرورگر اعلان وب را پشتیبانی نمی‌کند.' : 'This browser doesn’t support web notifications.'
  }
}

function formatDate(value: string, fa: boolean): string {
  return new Intl.DateTimeFormat(fa ? 'fa-IR' : 'en-US', { dateStyle: 'medium' }).format(new Date(value))
}

export function NotificationSettings({
  fa,
  devices: initialDevices,
  pushConfigured,
  preferences,
  topics = notificationPreferences,
}: {
  fa: boolean
  devices: PushDeviceRow[]
  pushConfigured: boolean
  preferences: NotificationPreferences
  /** Topics this business can actually receive; defaults to all of them. */
  topics?: readonly NotificationPreference[]
}) {
  const router = useRouter()
  const [status, setStatus] = useState<GuideStatus | null>(null)
  const [thisTail, setThisTail] = useState<string | null>(null)
  const [devices, setDevices] = useState(initialDevices)
  const [busy, setBusy] = useState<'enable' | 'test' | string | null>(null)
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null)

  useEffect(() => setDevices(initialDevices), [initialDevices])

  const refresh = useCallback(async () => {
    const next = await readDeviceStatus()
    setStatus(next)
    const registration = next.subscribed ? await serviceWorkerRegistration() : null
    const subscription = await registration?.pushManager.getSubscription().catch(() => null)
    setThisTail(subscription ? subscription.endpoint.slice(-32) : null)
  }, [])

  useEffect(() => {
    void refresh()
    const onChange = () => {
      void refresh()
      router.refresh()
    }
    // Back from system settings / another tab: the permission may have changed.
    // Leaving the tab changes nothing, so it doesn't refetch the page.
    const onVisible = () => {
      if (document.visibilityState === 'visible') onChange()
    }
    window.addEventListener(PUSH_STATE_EVENT, onChange)
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      window.removeEventListener(PUSH_STATE_EVENT, onChange)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [refresh, router])

  async function primary() {
    if (!status) return
    setFeedback(null)
    if (status.kind === 'enable') {
      setBusy('enable')
      try {
        const state = await subscribePush()
        if (state === 'subscribed') {
          const sent = await sendTestPush()
          setFeedback({ ok: true, text: sent ? (fa ? 'اعلان‌ها روشن شد و یک اعلان آزمایشی فرستادیم.' : 'Notifications are on; we sent a test.') : (fa ? 'اعلان‌ها روشن شد.' : 'Notifications are on.') })
        } else if (state === 'denied') {
          window.dispatchEvent(new Event(OPEN_INSTALL_GUIDE_EVENT))
        }
      } finally {
        setBusy(null)
      }
      return
    }
    if (status.kind === 'done') {
      setBusy('test')
      try {
        const sent = await sendTestPush()
        setFeedback(sent
          ? { ok: true, text: fa ? 'اعلان آزمایشی فرستاده شد؛ تا چند ثانیهٔ دیگر می‌رسد.' : 'Test sent; it arrives in a few seconds.' }
          : { ok: false, text: fa ? 'اعلان آزمایشی فرستاده نشد. چند دقیقهٔ دیگر دوباره امتحان کنید.' : 'The test couldn’t be sent. Try again in a few minutes.' })
      } finally {
        setBusy(null)
      }
      return
    }
    window.dispatchEvent(new Event(OPEN_INSTALL_GUIDE_EVENT))
  }

  async function remove(id: string) {
    setBusy(id)
    try {
      const response = await fetch('/api/push/subscription', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id }),
      })
      if (!response.ok) throw new Error('REMOVE_FAILED')
      setDevices((rows) => rows.filter((row) => row.id !== id))
      // Removing this browser's own row also stops it locally.
      if (devices.find((row) => row.id === id)?.endpointTail === thisTail) {
        const registration = await serviceWorkerRegistration()
        await (await registration?.pushManager.getSubscription().catch(() => null))?.unsubscribe().catch(() => false)
        window.dispatchEvent(new Event(PUSH_STATE_EVENT))
      }
    } catch {
      setFeedback({ ok: false, text: fa ? 'دستگاه حذف نشد. دوباره امتحان کنید.' : 'The device couldn’t be removed. Try again.' })
    } finally {
      setBusy(null)
    }
  }

  const chip = status ? statusChip(status.kind, fa) : null
  const DeviceIcon = status?.device.os === 'desktop' ? Monitor : Smartphone
  const actionLabel = !status
    ? ''
    : status.kind === 'done'
      ? (fa ? 'ارسال اعلان آزمایشی' : 'Send a test')
      : status.kind === 'enable'
        ? (fa ? 'روشن کردن اعلان‌ها' : 'Turn on notifications')
        : status.kind === 'blocked'
          ? (fa ? 'راهنمای رفع مسدودی' : 'How to unblock')
          : status.kind === 'unsupported'
            ? ''
            : (fa ? 'راهنمای نصب' : 'Install guide')

  return (
    <section id="notifications" className="spatial-surface scroll-mt-28 overflow-hidden rounded-sheet">
      <div className="border-b border-[var(--border-subtle)] px-5 py-5 sm:px-6">
        <div className="flex items-center gap-4">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-black text-white shadow-[var(--shadow-control)]">
            <BellRing className="h-5 w-5" aria-hidden="true" />
          </span>
          <h2 className="font-bold text-[var(--text-primary)]">{fa ? 'تنظیمات اعلان' : 'Notification settings'}</h2>
        </div>
      </div>

      <div className="grid lg:grid-cols-[18rem_minmax(0,1fr)]">
        <section aria-labelledby="notification-types" className="border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]/60 p-5 sm:p-6 lg:border-b-0 lg:border-e">
          <h3 id="notification-types" className="text-sm font-bold text-[var(--text-primary)]">{fa ? 'اعلان‌های دریافتی' : 'Notification preferences'}</h3>
          <p className="mt-1 text-[12px] leading-5 text-[var(--text-muted)]">
            {fa ? 'انتخاب کنید کدام اعلان‌ها در پنل و دستگاه‌های فعال به شما برسند.' : 'Choose which alerts you get in the panel and on your subscribed devices.'}
          </p>
          <ul className="mt-3 divide-y divide-[var(--border-subtle)] rounded-2xl border border-[var(--border-subtle)] bg-white">
            {topics.map((preference) => (
              <NotificationTopicSetting key={preference} preference={preference} enabled={preferences[preference]} fa={fa} />
            ))}
          </ul>
        </section>
        <div className="space-y-5 p-5 sm:p-6">
          {/* This device */}
          <div className="rounded-2xl border border-[var(--border-subtle)] p-4">
            <div className="flex flex-wrap items-center gap-3">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[var(--bg-surface)] text-[var(--text-secondary)]">
                {status?.kind === 'blocked' ? <BellOff className="h-[18px] w-[18px]" aria-hidden="true" /> : <DeviceIcon className="h-[18px] w-[18px]" aria-hidden="true" />}
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-[12px] font-semibold text-[var(--text-muted)]">{fa ? 'همین دستگاه' : 'This device'}</p>
                <p className="truncate text-[14px] font-bold text-[var(--text-primary)]">{status ? <bdi>{deviceLabel(status.device, fa)}</bdi> : '…'}</p>
              </div>
              {chip && <span className={cn('ui-chip', chip.tone)}><span className="ui-chip-dot" />{chip.label}</span>}
            </div>
            {status && <p className="mt-3 text-[13px] leading-6 text-[var(--text-secondary)]">{statusLine(status.kind, fa)}</p>}
            {!pushConfigured && (
              <p className="mt-2 text-[12px] leading-5 text-[var(--text-muted)]">
                {fa ? 'ارسال اعلان از سرور فعلاً خاموش است؛ تا وقتی پنل باز است اعلان مرورگر نشان داده می‌شود.' : 'Server push is off for now; browser alerts still show while the panel is open.'}
              </p>
            )}
            {actionLabel && (
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => void primary()}
                className="spatial-press mt-4 inline-flex min-h-11 items-center gap-2 rounded-full bg-black px-5 text-[13px] font-bold text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] focus-visible:ring-offset-2 disabled:opacity-60"
              >
                {busy === 'enable' || busy === 'test' ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <BellRing className="h-4 w-4" aria-hidden="true" />}
                {actionLabel}
              </button>
            )}
            {feedback && (
              <p role="status" className={cn('mt-3 text-[12.5px] leading-5', feedback.ok ? 'text-[var(--ok-ink)]' : 'text-red-700')}>{feedback.text}</p>
            )}
          </div>

          {/* Devices */}
          <div>
            <h3 className="text-sm font-bold text-[var(--text-primary)]">{fa ? 'دستگاه‌هایی که اعلان می‌گیرند' : 'Devices that get notifications'}</h3>
            {devices.length === 0 ? (
              <p className="mt-2 rounded-2xl border border-dashed border-[var(--border-default)] p-4 text-[13px] leading-6 text-[var(--text-muted)]">
                {fa ? 'هنوز روی هیچ دستگاهی اعلان روشن نشده است.' : 'No device has notifications on yet.'}
              </p>
            ) : (
              <ul className="mt-2 divide-y divide-[var(--border-subtle)] overflow-hidden rounded-2xl border border-[var(--border-subtle)]">
                {devices.map((row) => {
                  const device = detectDevice(row.userAgent ?? '', 0)
                  const mine = thisTail !== null && row.endpointTail === thisTail
                  const RowIcon = device.os === 'desktop' ? Monitor : Smartphone
                  return (
                    <li key={row.id} className="flex items-center gap-3 px-3.5 py-3">
                      <RowIcon className="h-4 w-4 shrink-0 text-[var(--text-muted)]" aria-hidden="true" />
                      <div className="min-w-0 flex-1">
                        <p className="flex flex-wrap items-center gap-2 text-[13px] font-bold text-[var(--text-primary)]">
                          <bdi>{row.userAgent ? deviceLabel(device, fa) : (fa ? 'دستگاه ناشناس' : 'Unknown device')}</bdi>
                          {mine && <span className="ui-chip ui-chip-neutral">{fa ? 'همین دستگاه' : 'This device'}</span>}
                        </p>
                        <p className="text-[12px] text-[var(--text-muted)]">
                          {fa ? 'از ' : 'Since '}{formatDate(row.createdAt, fa)}
                          {row.lastSentAt ? (fa ? ` · آخرین اعلان ${formatDate(row.lastSentAt, fa)}` : ` · last alert ${formatDate(row.lastSentAt, fa)}`) : ''}
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={busy !== null}
                        onClick={() => void remove(row.id)}
                        aria-label={fa ? 'حذف این دستگاه' : 'Remove this device'}
                        className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[var(--text-muted)] hover:bg-black/[0.04] hover:text-red-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] disabled:opacity-50"
                      >
                        {busy === row.id ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Trash2 className="h-4 w-4" aria-hidden="true" />}
                      </button>
                    </li>
                  )
                })}
              </ul>
            )}
          </div>
        </div>

      </div>
    </section>
  )
}
