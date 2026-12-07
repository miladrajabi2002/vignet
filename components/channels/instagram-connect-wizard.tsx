'use client'

import type { InstagramConnectChoice } from '@/lib/instagram/accounts'

import { useState, useEffect, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useRouter } from 'next/navigation'
import { useLocale } from 'next-intl'
import {
  Camera,
  ArrowRight,
  ArrowLeft,
  CheckCircle2,
  AlertCircle,
  Loader2,
  BookOpen,
  Smartphone,
  Monitor,
  ShieldAlert,
  ShieldCheck,
  KeyRound,
  MessagesSquare,
  MessageSquare,
  Phone,
  Copy,
  Check,
  Unplug,
  UserRoundPlus,
  X,
  type LucideIcon,
} from '@/components/ui/icons'
import { TelegramIcon } from '@/components/marketing/social-links'
import {
  SUPPORT_PHONE_DISPLAY,
  SUPPORT_PHONE_E164,
  SUPPORT_TELEGRAM_URL,
  SUPPORT_TELEGRAM_USERNAME,
} from '@/lib/marketing/contact'
import { LATIN_DIGIT_RE, latinDigitToPersian } from '@/lib/agent/parsers/digits'
import { IconSwap } from '@/components/ui/icon-swap'

const SUPPORT_PHONE_FA = SUPPORT_PHONE_DISPLAY.replace(LATIN_DIGIT_RE, latinDigitToPersian)
const CONTACT_ACTION =
  'inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-[var(--border-default)] bg-white px-4 text-xs font-bold text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]'

/**
 * Ask the backend for the signed Instagram OAuth dialog URL. The backend
 * verifies the user owns the agent, checks the plan's connection allowance,
 * signs a state token (HMAC) and returns the URL to send the browser to.
 * Shared by the channels/Instagram pages and the setup screen.
 */
export async function requestInstagramOAuth(
  agentId: string,
  returnTo?: string,
  account?: InstagramConnectChoice,
): Promise<{ url: string } | { error: string; code?: string }> {
  try {
    const res = await fetch('/api/instagram/oauth/start', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ agentId, returnTo, account }),
    })
    const data = (await res.json().catch(() => ({}))) as { url?: string; error?: string }
    if (res.ok && data.url) return { url: data.url }
    const code = data.error
    if (code === 'UNAUTHORIZED') return { code, error: 'اول وارد حسابتان شوید.' }
    if (code === 'NOT_FOUND') return { code, error: 'این ایجنت پیدا نشد.' }
    if (code === 'INSTAGRAM_NOT_APPROVED') return { code, error: 'پیج شما هنوز به اپ ویجنت اضافه نشده؛ بعد از تأیید پشتیبانی خبرتان می‌کنیم.' }
    if (code === 'INSTAGRAM_UNIFIED_NOT_CONFIGURED') return { code, error: 'تنظیمات اپ جدید متا روی سرور ویجنت کامل نیست.' }
    if (code === 'INSTAGRAM_ACCOUNT_LIMIT') return { code, error: 'چهار پیج متصل است. برای اتصال پیج دیگری، اول یکی را قطع کنید.' }
    if (code === 'CHANNEL_LIMIT') return { code, error: 'تعداد اتصال‌های پلن شما پر شده. یکی را حذف کنید یا پلن را بالاتر ببرید.' }
    if (code === 'TRIAL_EXPIRED' || code === 'SUBSCRIPTION_EXPIRED') return { code, error: 'اشتراک فعالی ندارید؛ برای اتصال، پلن را تمدید کنید.' }
    if (res.status >= 500) return { code, error: 'سرویس اتصال اینستاگرام موقتاً در دسترس نیست. چند دقیقه دیگر دوباره تلاش کنید.' }
    return { code, error: 'اتصال شروع نشد. دوباره امتحان کنید.' }
  } catch {
    return { error: typeof navigator !== 'undefined' && !navigator.onLine ? 'اینترنت قطع است؛ دوباره امتحان کنید.' : 'اتصال شروع نشد. دوباره امتحان کنید.' }
  }
}

/**
 * Instagram connection flow — platform-managed OAuth (the Vardast/ManyChat model).
 *
 * The operator never creates a Meta App, never pastes a token, never configures
 * a webhook. They click "اتصال اینستاگرام" → we redirect them directly to
 * Instagram's OAuth dialog (api.instagram.com) → Meta redirects back to our
 * callback → we exchange the code, fetch the IG profile, and persist the channel.
 *
 * This component renders:
 *   - a prerequisites card (shown FIRST, before any connect button)
 *   - the prominent black "اتصال اینستاگرام" button that starts the OAuth flow
 *   - a loading state during the round-trip to the start endpoint
 *   - a back button that closes the inline panel
 *
 * The OAuth flow itself happens off-site (on api.instagram.com). The channels
 * page (not this component) handles the redirect-back via query params
 * (`?ig_connected=1`, `?ig_error=...`).
 */
export function InstagramConnectFlow({
  agentId,
  onClose,
  returnTo,
  embedded = false,
  inlineActions = false,
}: {
  agentId: string
  onClose?: () => void
  /**
   * Shown inside a surface that already has its own way out (a connection
   * sheet): no outer gap and no «back» link of its own.
   */
  embedded?: boolean
  /** The Instagram tab shows preparation in the surrounding access card. */
  inlineActions?: boolean
  /**
   * Internal path the OAuth callback should send the user back to after
   * connecting (e.g. "/instagram" when the flow starts from the Instagram
   * workspace tab). Defaults to the agent channels page.
   */
  returnTo?: string
}) {
  const router = useRouter()
  const fa = useLocale() !== 'en' || !inlineActions
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [vpnModalOpen, setVpnModalOpen] = useState(false)
  const [trustModalOpen, setTrustModalOpen] = useState(false)
  const dialogRef = useRef<HTMLDivElement>(null)

  // Pre-connect notice: while Meta's public review is pending, the Instagram
  // account must be allow-listed under the app's roles/testers. The same modal
  // also reminds Iranian operators to enable a VPN before OAuth starts.
  useEffect(() => {
    if (!vpnModalOpen && !trustModalOpen) return

    const previousOverflow = document.body.style.overflow
    const previousFocus = document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null
    document.body.style.overflow = 'hidden'

    const focusTimer = window.setTimeout(() => {
      dialogRef.current
        ?.querySelector<HTMLElement>('[data-autofocus]')
        ?.focus()
    }, 0)

    function onKey(e: globalThis.KeyboardEvent) {
      if (e.key === 'Escape') {
        e.preventDefault()
        setVpnModalOpen(false)
        setTrustModalOpen(false)
        return
      }
      if (e.key !== 'Tab' || !dialogRef.current) return

      const focusable = Array.from(
        dialogRef.current.querySelectorAll<HTMLElement>(
          'button:not([disabled]), a[href], input:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      )
      if (focusable.length === 0) return
      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault()
        last.focus()
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault()
        first.focus()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => {
      window.clearTimeout(focusTimer)
      window.removeEventListener('keydown', onKey)
      document.body.style.overflow = previousOverflow
      previousFocus?.focus()
    }
  }, [trustModalOpen, vpnModalOpen])

  function onConnectClick() {
    if (inlineActions) {
      void startOAuth()
      return
    }
    setVpnModalOpen(true)
  }

  // User confirmed that the role step is complete and VPN is on.
  function confirmVpn() {
    setVpnModalOpen(false)
    void startOAuth()
  }

  async function startOAuth() {
    if (busy) return
    setBusy(true)
    setError(null)
    const result = await requestInstagramOAuth(agentId, returnTo)
    if ('url' in result) {
      // Full-page redirect to Instagram's OAuth dialog. After the user
      // authorizes, Meta redirects to /api/instagram/oauth/callback which
      // connects the channel immediately and redirects back to `returnTo`
      // (or the channels page) with ?ig_connected=1 (or ?ig_error=... on
      // failure). The busy state stays on while the browser leaves.
      window.location.href = result.url
      return
    }
    setError(result.error)
    setBusy(false)
  }

  function back() {
    if (onClose) {
      onClose()
      return
    }
    // Fallback: navigate back to the channels list.
    router.push(`/agents/${agentId}/channels`)
    router.refresh()
  }

  const helpActions = (
    <div className={inlineActions ? 'mt-3 grid gap-2 min-[360px]:grid-cols-2' : 'mt-4 grid gap-2 sm:grid-cols-2'}>
      <button
        type="button"
        onClick={() => setTrustModalOpen(true)}
        aria-haspopup="dialog"
        className="spatial-press spatial-press--flat inline-flex min-h-11 items-center justify-center gap-2 rounded-btn border border-[var(--border-default)] bg-white px-3 py-2 text-center text-xs font-semibold text-[var(--text-primary)] transition-[transform,border-color,background-color] duration-press hover:border-[var(--border-strong)] hover:bg-[var(--bg-hover)]"
      >
        <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-600" aria-hidden />
        {fa ? 'چجوری بهتون اعتماد کنیم؟' : 'Is this connection safe?'}
      </button>
      <a
        href="/docs/instagram-connection"
        target="_blank"
        rel="noopener noreferrer"
        className="spatial-press spatial-press--flat inline-flex min-h-11 items-center justify-center gap-2 rounded-btn border border-[var(--border-default)] bg-white px-3 py-2 text-center text-xs font-semibold text-[var(--text-secondary)] transition-[transform,border-color,background-color,color] duration-press hover:border-[var(--border-strong)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
      >
        <BookOpen className="h-4 w-4 shrink-0" aria-hidden />
        {fa ? 'راهنمای کامل اتصال' : 'Connection guide'}
        {!inlineActions && <ArrowLeft className="h-3 w-3 shrink-0 rtl:rotate-180" aria-hidden />}
      </a>
    </div>
  )

  const connectActions = (
    <>
      {error && (
        <div className="mt-4 flex items-start gap-2 rounded-xl border border-danger/30 bg-danger/5 p-3 text-xs text-danger" role="alert">
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span className="leading-relaxed">{error}</span>
        </div>
      )}

      <button
        type="button"
        onClick={onConnectClick}
        disabled={busy}
        className={`spatial-press spatial-press--flat inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-btn bg-[var(--text-primary)] px-5 text-sm font-semibold text-white shadow-[var(--shadow-control)] transition-[transform,opacity] duration-press hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50 ${inlineActions ? '' : 'mt-5'}`}
      >
        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Camera className="h-4 w-4" />}
        {busy
          ? (fa ? 'در حال انتقال به اینستاگرام…' : 'Opening Instagram…')
          : (inlineActions ? (fa ? 'اتصال' : 'Connect') : 'بررسی شرایط و اتصال')}
      </button>
      <p className="mt-2 text-center text-[12px] leading-5 text-[var(--text-muted)]">
        {inlineActions
          ? (fa ? 'رمز عبور را فقط در صفحهٔ رسمی اینستاگرام وارد می‌کنید.' : 'Enter your password only on Instagram’s official page.')
          : 'رمز عبور را فقط در صفحه Instagram وارد می‌کنید؛ ویجنت آن را دریافت یا ذخیره نمی‌کند.'}
      </p>
    </>
  )

  return (
    <div className={inlineActions ? 'mt-4' : embedded ? 'space-y-3' : 'mt-4 space-y-3'}>
      {inlineActions ? (
        <>
          {connectActions}
          {helpActions}
        </>
      ) : (
        <div className="overflow-hidden rounded-card border border-[var(--border-default)] bg-white shadow-[var(--shadow-card)]">
          <div className="border-b border-[var(--border-subtle)] bg-[linear-gradient(135deg,#fff_0%,#fff_58%,rgba(221,42,123,0.06)_100%)] p-5 sm:p-6">
            <div className="flex items-start gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-[#f58529] via-[#dd2a7b] to-[#8134af] text-white shadow-[0_10px_24px_-14px_rgba(221,42,123,0.85)]">
                <Camera className="h-5 w-5" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-sm font-bold text-[var(--text-primary)]">
                    اتصال رسمی به اینستاگرام
                  </h3>
                  <span className="rounded-full border border-emerald-600/15 bg-emerald-50 px-2 py-0.5 text-[12px] font-bold text-emerald-700">
                    بدون ساخت اپ متا
                  </span>
                </div>
                <p className="mt-1 text-xs leading-6 text-[var(--text-secondary)]">
                  وارد صفحه رسمی Instagram می‌شوید، دسترسی‌ها را تأیید می‌کنید و خودکار به ویجنت برمی‌گردید.
                </p>
              </div>
            </div>

            <ol className="mt-5 grid gap-2 sm:grid-cols-3" aria-label="مراحل اتصال اینستاگرام">
              {[
                ['۱', 'ورود در Instagram'],
                ['۲', 'تأیید پیام و کامنت'],
                ['۳', 'بازگشت و شروع کار'],
              ].map(([step, label]) => (
                <li key={step} className="flex items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-white/80 px-3 py-2.5">
                  <span className="num-center grid h-6 w-6 shrink-0 place-items-center rounded-lg bg-[var(--text-primary)] text-[12px] font-bold text-white">
                    {step}
                  </span>
                  <span className="text-[12px] font-medium text-[var(--text-secondary)]">{label}</span>
                </li>
              ))}
            </ol>
          </div>

          <div className="p-5 sm:p-6">
            <div className="rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-4">
              <p className="text-xs font-semibold text-[var(--text-primary)]">قبل از اتصال</p>
              <ul className="mt-3 space-y-2.5">
                <PrereqItem icon={UserRoundPlus} tone="brand">
                  دعوت ویجنت را یک بار در اینستاگرام پذیرفته باشید: با کامپیوتر، Settings ← Website permissions ← Apps and websites ← تب <b>Tester invites</b>.
                </PrereqItem>
                <PrereqItem icon={CheckCircle2} tone="brand">
                  اکانت باید <b>Business یا Creator</b> باشد؛ اکانت شخصی را از بخش Account type and tools حرفه‌ای کنید.
                </PrereqItem>
                <PrereqItem icon={Smartphone}>
                  اتصال را در <b>مرورگر</b> انجام دهید؛ در موبایل لینک را با Chrome باز کنید.
                </PrereqItem>
                <PrereqItem icon={Monitor}>
                  با کامپیوتر راحت‌تر وصل می‌شود، ولی با موبایل هم می‌شود.
                </PrereqItem>
              </ul>
            </div>

            {helpActions}
            {connectActions}

            {!embedded && (
              <button
                type="button"
                onClick={back}
                disabled={busy}
                className="mt-3 inline-flex min-h-11 items-center gap-1.5 rounded-btn px-2 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)] disabled:opacity-50"
              >
                <ArrowRight className="h-4 w-4 rtl:rotate-180" />
                بازگشت به اتصال‌ها
              </button>
            )}
          </div>
        </div>
      )}

      {/* Temporary Meta-review notice + VPN reminder, shown before OAuth. */}
      {!inlineActions && vpnModalOpen && typeof document !== 'undefined'
        ? createPortal(
            <div className="fixed inset-0 z-[1000] flex items-center justify-center p-4" role="presentation">
          <div
            className="absolute inset-0 bg-scrim/50 backdrop-blur-sm"
            onClick={() => setVpnModalOpen(false)}
            aria-hidden
          />
          <div
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="instagram-vpn-title"
            aria-describedby="instagram-vpn-description"
            className="relative z-10 max-h-[calc(100dvh-2rem)] w-full max-w-lg overflow-y-auto rounded-2xl border border-[var(--border-default)] bg-[var(--bg-base)] shadow-2xl"
          >
            {/* Header strip */}
            <div className="flex items-center justify-between border-b border-[var(--border-subtle)] bg-[color:color-mix(in_srgb,var(--amber)_10%,transparent)] px-5 py-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[color:color-mix(in_srgb,var(--amber)_20%,transparent)] text-[var(--amber)]">
                  <ShieldAlert className="h-4 w-4" />
                </div>
                <h3 id="instagram-vpn-title" className="text-sm font-medium text-[var(--text-primary)]">
                  قبل از اتصال، یک مرحله تأیید Meta لازم است
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setVpnModalOpen(false)}
                className="inline-flex h-11 w-11 items-center justify-center rounded-btn text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
                aria-label="بستن"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {/* Body */}
            <div className="px-5 py-5">
              <p id="instagram-vpn-description" className="text-sm leading-7 text-[var(--text-secondary)]">
                تا وقتی Meta بررسی اپ ویجنت را تمام نکرده (و به‌خاطر محدودیت‌های منطقه‌ای)، فقط پیج‌هایی وصل می‌شوند که موقتاً در بخش <b className="text-[var(--text-primary)]">App Roles / Testers</b> ثبت شده باشند.
              </p>

              <div className="mt-4 rounded-xl border border-emerald-600/20 bg-emerald-50 p-3.5">
                <div className="flex items-start gap-2.5">
                  <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
                  <div>
                    <p className="text-xs font-bold text-emerald-900">این پیام نشانه مشکل امنیتی پیج شما نیست</p>
                    <p className="mt-1 text-[12px] leading-6 text-emerald-900/75">
                      Meta با همهٔ اپ‌هایی که در حال بررسی‌اند همین کار را می‌کند. رمز عبورتان دست ویجنت یا پشتیبانی نمی‌رسد و اتصال باز هم در صفحهٔ رسمی Instagram انجام می‌شود.
                    </p>
                  </div>
                </div>
              </div>

              <ol className="mt-4 space-y-2" aria-label="مراحل آماده‌سازی اتصال اینستاگرام">
                {[
                  ['۱', 'پیج شما را پشتیبانی به اپ ویجنت اضافه کرده؛ وقتی ثبت شد برایتان اعلان آمده است.'],
                  ['۲', 'با کامپیوتر وارد اینستاگرام شوید و در Settings ← Website permissions ← Apps and websites، تب Tester invites دعوت ویجنت را Accept کنید.'],
                  ['۳', 'VPN را روشن کنید، برگردید و دکمه «پیج اضافه شده؛ اتصال» را بزنید.'],
                ].map(([step, text]) => (
                  <li key={step} className="flex items-start gap-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3">
                    <span className="num-center grid h-6 w-6 shrink-0 place-items-center rounded-lg bg-black text-[12px] font-bold text-white">{step}</span>
                    <span className="text-[12px] leading-6 text-[var(--text-secondary)]">{text}</span>
                  </li>
                ))}
              </ol>

              {/* Both ways to reach support, each with the value shown and copyable. */}
              <div className="mt-3 space-y-2">
                <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3">
                  <div className="flex items-center gap-2">
                    <TelegramIcon className="h-4 w-4 shrink-0 text-[#0369a1]" />
                    <span className="text-[12px] text-[var(--text-muted)]">تلگرام ویجنت</span>
                    <bdi dir="ltr" className="ms-auto text-sm font-bold text-[var(--text-primary)]">@{SUPPORT_TELEGRAM_USERNAME}</bdi>
                    <CopyValueButton value={`@${SUPPORT_TELEGRAM_USERNAME}`} label="کپی آیدی تلگرام" />
                  </div>
                  <a
                    data-autofocus
                    href={SUPPORT_TELEGRAM_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={`${CONTACT_ACTION} mt-2 w-full`}
                  >
                    <TelegramIcon className="h-4 w-4" />
                    پیام در تلگرام
                  </a>
                  <p className="mt-2 text-[12px] leading-5 text-[var(--text-muted)]">
                    اگر لینک باز نشد، آیدی را کپی و در تلگرام جستجو کنید.
                  </p>
                </div>

                <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3">
                  <div className="flex items-center gap-2">
                    <Phone aria-hidden className="h-4 w-4 shrink-0 text-[var(--text-primary)]" />
                    <span className="text-[12px] text-[var(--text-muted)]">تماس و پیامک</span>
                    <bdi dir="ltr" className="ms-auto text-sm font-bold tabular-nums text-[var(--text-primary)]">{SUPPORT_PHONE_FA}</bdi>
                    <CopyValueButton value={SUPPORT_PHONE_DISPLAY} label="کپی شماره پشتیبانی" />
                  </div>
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    <a href={`tel:${SUPPORT_PHONE_E164}`} className={CONTACT_ACTION}>
                      <Phone aria-hidden className="h-4 w-4" />
                      تماس
                    </a>
                    <a href={`sms:${SUPPORT_PHONE_E164}`} className={CONTACT_ACTION}>
                      <MessageSquare aria-hidden className="h-4 w-4" />
                      پیامک
                    </a>
                  </div>
                </div>
              </div>
            </div>
            {/* Footer */}
            <div className="flex flex-col-reverse gap-2 border-t border-[var(--border-subtle)] px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
              <button
                type="button"
                onClick={() => setVpnModalOpen(false)}
                className="inline-flex min-h-11 items-center rounded-btn border border-[var(--border-default)] px-4 text-sm text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
              >
                انصراف
              </button>
              <button
                type="button"
                onClick={confirmVpn}
                className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-btn bg-black px-4 text-xs font-bold text-white transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] focus-visible:ring-offset-2"
              >
                <CheckCircle2 className="h-4 w-4" />
                پیج اضافه شده؛ اتصال
              </button>
            </div>
          </div>
            </div>,
            document.body,
          )
        : null}

      {trustModalOpen && typeof document !== 'undefined'
        ? createPortal(
            <div className="fixed inset-0 z-[1000] flex items-center justify-center p-4" role="presentation">
              <div
                className="absolute inset-0 bg-scrim/50 backdrop-blur-sm"
                onClick={() => setTrustModalOpen(false)}
                aria-hidden
              />
              <div
                ref={dialogRef}
                role="dialog"
                aria-modal="true"
                aria-labelledby="instagram-trust-title"
                aria-describedby="instagram-trust-description"
                className="relative z-10 max-h-[calc(100dvh-2rem)] w-full max-w-lg overflow-y-auto rounded-card border border-[var(--border-default)] bg-white shadow-2xl"
              >
                <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-5 py-4 sm:px-6">
                  <div className="flex items-center gap-3">
                    <span className="grid h-9 w-9 place-items-center rounded-xl bg-emerald-50 text-emerald-700">
                      <ShieldCheck className="h-[1.1rem] w-[1.1rem]" />
                    </span>
                    <div>
                      <p className="text-[12px] font-bold text-emerald-700">اتصال شفاف و قابل لغو</p>
                      <h3 id="instagram-trust-title" className="mt-0.5 text-sm font-bold text-[var(--text-primary)]">
                        چجوری بهتون اعتماد کنیم؟
                      </h3>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setTrustModalOpen(false)}
                    className="inline-flex h-11 w-11 items-center justify-center rounded-btn text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
                    aria-label="بستن"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <div className="px-5 py-5 sm:px-6">
                  <p id="instagram-trust-description" className="text-sm leading-7 text-[var(--text-secondary)]">
                    اتصال در صفحه رسمی Instagram انجام می‌شود و قبل از تأیید، خود اینستاگرام دسترسی‌های درخواستی را به شما نشان می‌دهد.
                  </p>
                  <div className="mt-5 space-y-2.5">
                    <TrustItem icon={KeyRound} title="رمز عبور دست ما نمی‌رسد">
                      رمز را فقط در دامنه Instagram وارد می‌کنید؛ ویجنت رمز عبور شما را نمی‌بیند و ذخیره نمی‌کند.
                    </TrustItem>
                    <TrustItem icon={MessagesSquare} title="دسترسی‌ها مشخص و محدودند">
                      فقط پروفایل حرفه‌ای، پیام‌ها و کامنت‌ها برای پاسخ‌گویی و اتوماسیون درخواست می‌شوند؛ همان مواردی که در صفحه تأیید می‌بینید.
                    </TrustItem>
                    <TrustItem icon={Unplug} title="هر زمان خواستید قطعش کنید">
                      می‌توانید اتصال را از ویجنت حذف کنید یا دسترسی ویجنت را از تنظیمات Instagram بردارید.
                    </TrustItem>
                  </div>

                  <div className="mt-5 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-3 text-[12px] leading-6 text-[var(--text-secondary)]">
                    خودتان می‌توانید ببینید: دکمهٔ اتصال شما را به <b className="text-[var(--text-primary)]">api.instagram.com</b> می‌برد و بعد از تأیید به ویجنت برمی‌گرداند.
                  </div>
                </div>

                <div className="flex items-center justify-end border-t border-[var(--border-subtle)] px-5 py-4 sm:px-6">
                  <button
                    data-autofocus
                    type="button"
                    onClick={() => setTrustModalOpen(false)}
                    className="spatial-press spatial-press--flat inline-flex min-h-11 items-center rounded-btn bg-black px-5 text-sm font-semibold text-white transition-[transform,opacity] duration-press hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] focus-visible:ring-offset-2"
                  >
                    متوجه شدم
                  </button>
                </div>
              </div>
            </div>,
            document.body,
          )
        : null}
    </div>
  )
}

function CopyValueButton({ value, label }: { value: string; label: string }) {
  const [copied, setCopied] = useState(false)

  async function copy() {
    try {
      await navigator.clipboard.writeText(value)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2_000)
    } catch {
      setCopied(false)
    }
  }

  return (
    <button
      type="button"
      onClick={copy}
      aria-label={label}
      className="inline-flex min-h-11 items-center gap-1.5 rounded-btn px-2.5 text-[12px] font-semibold text-[var(--text-secondary)] transition-colors hover:bg-white hover:text-black focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
    >
      <IconSwap active={copied} idle={<Copy aria-hidden className="h-3.5 w-3.5" />} done={<Check aria-hidden className="h-3.5 w-3.5 text-[var(--ok)]" />} />
      {copied ? 'کپی شد' : 'کپی'}
    </button>
  )
}

function TrustItem({
  icon: Icon,
  title,
  children,
}: {
  icon: LucideIcon
  title: string
  children: ReactNode
}) {
  return (
    <div className="flex items-start gap-3 rounded-xl border border-[var(--border-subtle)] p-3.5">
      <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-[var(--bg-surface)] text-[var(--text-primary)]">
        <Icon className="h-4 w-4" />
      </span>
      <div>
        <p className="text-xs font-semibold text-[var(--text-primary)]">{title}</p>
        <p className="mt-1 text-[12px] leading-6 text-[var(--text-secondary)]">{children}</p>
      </div>
    </div>
  )
}

function PrereqItem({
  icon: Icon,
  children,
  tone = 'default',
}: {
  icon: LucideIcon
  children: ReactNode
  tone?: 'default' | 'brand'
}) {
  return (
    <li className="flex items-start gap-2.5">
      <Icon
        className={`mt-0.5 h-4 w-4 shrink-0 ${
          tone === 'brand' ? 'text-[#dd2a7b]' : 'text-[var(--text-tertiary)]'
        }`}
      />
      <span className="flex-1 text-xs leading-relaxed text-[var(--text-secondary)]">
        {children}
      </span>
    </li>
  )
}
