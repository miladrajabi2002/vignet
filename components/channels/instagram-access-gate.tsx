'use client'

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { useLocale } from 'next-intl'
import { Check, Loader2, MonitorSmartphone, PencilLine } from '@/components/ui/icons'
import { InstagramGlyph } from '@/components/marketing/social-links'
import { cn } from '@/lib/utils'
import {
  INSTAGRAM_CORRECTION_COPY,
  INSTAGRAM_TESTER_STEPS,
  INSTAGRAM_USERNAME_RE,
  cleanInstagramHandle,
  type InstagramAccess,
} from '@/lib/instagram/access-shared'

const POLL_MS = 15_000

/**
 * The workspace's Instagram tester access (lib/instagram/access.ts), kept
 * fresh: while the page waits for the platform owner it is read again every
 * few seconds (and when the tab comes back) to show the result of review.
 */
export function useInstagramAccess(initial: InstagramAccess) {
  const [access, setAccess] = useState(initial)
  const submissionVersion = useRef(0)
  useEffect(() => setAccess(initial), [initial.status, initial.username]) // eslint-disable-line react-hooks/exhaustive-deps

  const refresh = useCallback(async () => {
    const version = submissionVersion.current
    const res = await fetch('/api/instagram/access', { cache: 'no-store' }).catch(() => null)
    const data = res?.ok ? ((await res.json().catch(() => null)) as { access?: InstagramAccess } | null) : null
    if (data?.access && version === submissionVersion.current) setAccess(data.access)
    return data?.access ?? null
  }, [])

  useEffect(() => {
    if (access.status !== 'pending') return
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') void refresh()
    }, POLL_MS)
    const onVisible = () => {
      if (document.visibilityState === 'visible') void refresh()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [access.status, refresh])

  /** Sends the username; resolves to an error code, or null when it went through. */
  const submit = useCallback(async (raw: string): Promise<string | null> => {
    const username = cleanInstagramHandle(raw)
    if (!INSTAGRAM_USERNAME_RE.test(username)) return 'INVALID_HANDLE'
    try {
      const res = await fetch('/api/instagram/access', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username }),
      })
      const data = (await res.json().catch(() => null)) as { access?: InstagramAccess; error?: string } | null
      if (!res.ok || !data?.access) return data?.error ?? `HTTP_${res.status}`
      submissionVersion.current += 1
      setAccess(data.access)
      return null
    } catch {
      return typeof navigator !== 'undefined' && !navigator.onLine ? 'OFFLINE' : 'GENERIC'
    }
  }, [])

  return { access, refresh, submit }
}

export function instagramAccessErrorText(code: string, fa: boolean): string {
  const messages: Record<string, [string, string]> = {
    INVALID_HANDLE: ['نام کاربری درست نیست؛ فقط حروف انگلیسی، عدد، نقطه و زیرخط.', 'That username is not valid; English letters, digits, dots and underscores only.'],
    SAME_USERNAME: ['این همان آیدی قبلی است. آیدی درست پیج را وارد کنید.', 'This is the previous username. Enter the correct one.'],
    RATE_LIMIT: ['چند بار پشت هم عوض شد؛ کمی بعد دوباره بفرستید.', 'Changed too many times; try again a little later.'],
    OFFLINE: ['اینترنت قطع است؛ دوباره امتحان کنید.', 'You are offline; try again.'],
  }
  const [faText, enText] = messages[code] ?? ['ارسال نشد؛ دوباره امتحان کنید.', 'It did not go through; try again.']
  return fa ? faText : enText
}

/** The four steps on Instagram's desktop site that accept the tester invite. */
export function InstagramTesterSteps({ fa, className, compact = false }: { fa: boolean; className?: string; compact?: boolean }) {
  return (
    <ol className={cn('space-y-1.5', className)} aria-label={fa ? 'مراحل پذیرفتن دعوت' : 'Accepting the invite'}>
      {INSTAGRAM_TESTER_STEPS.map((step, index) => (
        <li
          key={step.en}
          className={cn(
            'flex items-start gap-3 rounded-control bg-[var(--bg-surface)] text-[13px] leading-6 text-[var(--text-secondary)]',
            compact ? 'px-3 py-2' : 'px-3.5 py-2.5',
          )}
        >
          <span className="num-center mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-[var(--text-primary)] text-[12px] font-bold text-[var(--on-ink)]">
            {(index + 1).toLocaleString(fa ? 'fa-IR' : 'en-US')}
          </span>
          {/* The menu names stay in English: that is how Instagram shows them. */}
          <span className="min-w-0 flex-1"><bdi>{fa ? step.fa : step.en}</bdi></span>
        </li>
      ))}
    </ol>
  )
}

const CARD = 'overflow-hidden rounded-card border border-[var(--border-default)] bg-white p-5 shadow-[var(--shadow-card)] sm:p-6'
const PRIMARY = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[var(--text-primary)] px-5 text-sm font-bold text-white transition-opacity hover:opacity-90 disabled:opacity-50'
const GHOST = 'inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-[var(--border-default)] bg-white px-4 text-xs font-bold text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-hover)] disabled:opacity-50'

function InstagramConnectionSteps({ fa, testerInvite }: { fa: boolean; testerInvite: boolean }) {
  const steps: { title: string; description: ReactNode }[] = [
    {
      title: fa ? 'حساب اینستاگرامتان را حرفه‌ای کنید' : 'Use a professional Instagram account',
      description: fa
        ? <>حساب باید <bdi dir="ltr">Business</bdi> یا <bdi dir="ltr">Creator</bdi> باشد. اگر حساب شخصی است، از بخش <bdi dir="ltr">Account type and tools</bdi> نوع حساب را تغییر دهید.</>
        : 'You need a Business or Creator account. If you have a personal account, switch it under Account type and tools.',
    },
    ...(testerInvite ? [{
      title: fa ? 'دعوت ویجنت را بپذیرید' : 'Accept Vigent’s invitation',
      description: fa
        ? <>با مرورگر کامپیوتر وارد اینستاگرام شوید. از <bdi dir="ltr">Settings</bdi> به <bdi dir="ltr">Website permissions</bdi> و بعد <bdi dir="ltr">Apps and websites</bdi> بروید. در تب <bdi dir="ltr">Tester invites</bdi>، کنار دعوت ویجنت روی <bdi dir="ltr">Accept</bdi> بزنید.</>
        : 'Sign in to Instagram in a desktop browser. Go to Settings, then Website permissions, then Apps and websites. Open Tester invites and select Accept next to Vigent’s invitation.',
    }] : []),
    {
      title: fa ? 'برای اتصال از مرورگر استفاده کنید' : 'Connect in a browser',
      description: fa
        ? <>اتصال با کامپیوتر راحت‌تر است. اگر با موبایل ادامه می‌دهید، این صفحه را در <bdi dir="ltr">Chrome</bdi> باز کنید.</>
        : 'Connecting is easier on a computer. If you’re using a phone, open this page in Chrome.',
    },
    {
      title: fa ? 'VPN را روشن کنید و اتصال را شروع کنید' : 'Turn on your VPN and connect',
      description: fa
        ? 'به ویجنت برگردید و «اتصال» را بزنید. در صفحهٔ رسمی اینستاگرام دسترسی‌ها را تأیید کنید تا به ویجنت برگردید.'
        : 'Come back to Vigent and select Connect. Approve the permissions on Instagram to return to Vigent.',
    },
  ]

  return (
    <ol className="mt-4 space-y-2" aria-label={fa ? 'مراحل اتصال اینستاگرام' : 'Instagram connection steps'}>
      {steps.map(({ title, description }, index) => (
        <li key={title} className="flex items-start gap-2.5 rounded-2xl bg-[var(--bg-surface)] px-3 py-2.5">
          <span aria-hidden className="num-center mt-0.5 grid size-6 shrink-0 place-items-center rounded-md bg-[var(--text-primary)] text-xs font-bold text-white">
            {(index + 1).toLocaleString(fa ? 'fa-IR' : 'en-US')}
          </span>
          <div className="min-w-0 text-[13px] leading-6">
            <p className="font-bold text-[var(--text-primary)]">{title}</p>
            <p className="mt-0.5 text-[var(--text-secondary)]">{description}</p>
          </div>
        </li>
      ))}
    </ol>
  )
}

/**
 * The Instagram tab before a page is connected: ask for the page's username,
 * wait while the platform owner adds it to the app, then open the connect flow.
 */
export function InstagramAccessGate({ initialAccess, children, connectionGuide }: {
  initialAccess: InstagramAccess
  children: ReactNode
  connectionGuide?: 'standard' | 'tester'
}) {
  const fa = useLocale() !== 'en'
  const { access, submit } = useInstagramAccess(initialAccess)
  const [editing, setEditing] = useState(false)
  const needsCorrection = access.status === 'needs_correction'

  if (access.status === 'approved' && !editing) {
    const approvedUsername = connectionGuide === 'standard' ? null : access.username
    return (
      <div className="space-y-3">
        {(approvedUsername || connectionGuide) && (
          <section className={CARD}>
            {approvedUsername ? (
              <div className="flex items-start gap-3">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-emerald-50 text-emerald-700">
                  <Check className="h-5 w-5" aria-hidden />
                </span>
                <div className="min-w-0 flex-1">
                  <h2 className="break-words text-sm font-bold text-[var(--text-primary)]">
                    {fa ? <>پیج <bdi dir="ltr">@{approvedUsername}</bdi> به اپ ویجنت اضافه شد</> : <><bdi dir="ltr">@{approvedUsername}</bdi> was added to the Vigent app</>}
                  </h2>
                  <p className="mt-1 text-xs leading-6 text-[var(--text-secondary)]">
                    {connectionGuide
                      ? (fa ? 'برای وصل کردن پیج، این مراحل را به‌ترتیب انجام دهید.' : 'Follow these steps to connect your Instagram account.')
                      : (fa ? 'قبل از اتصال، دعوت ویجنت را یک بار در اینستاگرام بپذیرید:' : 'Before connecting, accept Vigent’s invite on Instagram once:')}
                  </p>
                </div>
              </div>
            ) : (
              <h2 className="text-sm font-bold text-[var(--text-primary)]">{fa ? 'پیش از اتصال' : 'Before you connect'}</h2>
            )}
            {connectionGuide ? (
              <>
                <InstagramConnectionSteps fa={fa} testerInvite={Boolean(approvedUsername)} />
                {children}
              </>
            ) : (
              <>
                <InstagramTesterSteps fa={fa} className="mt-4" />
                <p className="mt-3 flex items-center gap-1.5 text-[12px] text-[var(--text-muted)]">
                  <MonitorSmartphone className="h-3.5 w-3.5 shrink-0" aria-hidden />
                  {fa ? 'بخش Tester invites فقط در نسخهٔ دسکتاپ (مرورگر کامپیوتر) دیده می‌شود.' : 'Tester invites only show on the desktop site (a computer’s browser).'}
                </p>
              </>
            )}
          </section>
        )}
        {!connectionGuide && children}
      </div>
    )
  }

  if (access.status === 'pending' && !editing && access.username) {
    return (
      <section className={CARD} aria-live="polite">
        <div className="flex items-start gap-3">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-[var(--bg-surface)] text-[var(--text-primary)]">
            <Loader2 className="h-5 w-5 animate-spin" aria-hidden />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="text-sm font-bold text-[var(--text-primary)]">
              {fa ? 'در حال بررسی' : 'Under review'} · <bdi dir="ltr">@{access.username}</bdi>
            </h2>
            <p className="mt-1 text-xs leading-6 text-[var(--text-secondary)]">
              {fa
                ? 'تا تأیید متا کامل شود، پشتیبانی هر پیج را یک بار دستی به اپ ویجنت اضافه می‌کند. منتظر بمانید؛ وقتی ثبت شد خبرتان می‌کنیم و دکمهٔ اتصال همین‌جا باز می‌شود.'
                : 'Until Meta’s review is through, support adds each page to the Vigent app by hand once. Hang on; we’ll let you know when it’s in and the connect button opens right here.'}
            </p>
          </div>
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          <button type="button" onClick={() => setEditing(true)} className={GHOST}>
            <PencilLine className="h-3.5 w-3.5" aria-hidden />
            {fa ? 'ویرایش نام کاربری' : 'Edit username'}
          </button>
        </div>
      </section>
    )
  }

  return (
    <UsernameForm
      key={needsCorrection ? 'correction' : 'request'}
      fa={fa}
      initial={needsCorrection ? '' : access.username ?? ''}
      needsCorrection={needsCorrection}
      onCancel={editing && !needsCorrection ? () => setEditing(false) : undefined}
      onSubmit={async (value) => {
        const error = await submit(value)
        if (!error) setEditing(false)
        return error
      }}
    />
  )
}

function UsernameForm({ fa, initial, needsCorrection, onSubmit, onCancel }: {
  fa: boolean
  initial: string
  needsCorrection: boolean
  onSubmit: (value: string) => Promise<string | null>
  onCancel?: () => void
}) {
  const [value, setValue] = useState(initial)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const clean = cleanInstagramHandle(value)
  const correction = INSTAGRAM_CORRECTION_COPY[fa ? 'fa' : 'en']

  return (
    <form
      noValidate
      className={CARD}
      onSubmit={async (event) => {
        event.preventDefault()
        if (busy) return
        setBusy(true)
        setError('')
        const code = await onSubmit(value)
        setBusy(false)
        if (code) setError(instagramAccessErrorText(code, fa))
      }}
    >
      <div className="flex items-start gap-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-[#f58529] via-[#dd2a7b] to-[#8134af] text-white">
          <InstagramGlyph className="h-5 w-5" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-sm font-bold text-[var(--text-primary)]">
            {needsCorrection ? correction.title : fa ? 'آیدی پیج اینستاگرامتان را بفرستید' : 'Send your Instagram username'}
          </h2>
          <p role={needsCorrection ? 'status' : undefined} className="mt-1 text-xs leading-6 text-[var(--text-secondary)]">
            {needsCorrection ? correction.description : fa
              ? 'تا تأیید متا کامل شود، پشتیبانی پیج شما را یک بار به اپ ویجنت اضافه می‌کند؛ بعد از ثبت، دکمهٔ اتصال همین‌جا باز می‌شود.'
              : 'Until Meta’s review is through, support adds your page to the Vigent app once; after that the connect button opens right here.'}
          </p>
        </div>
      </div>
      <label htmlFor="ig-access-username" className="sr-only">{fa ? 'نام کاربری پیج' : 'Page username'}</label>
      <div
        dir="ltr"
        className={cn(
          'mt-4 flex min-h-12 items-stretch overflow-hidden rounded-2xl border bg-white transition-[border-color,box-shadow] focus-within:border-[var(--focus-field)] focus-within:shadow-[0_0_0_3px_var(--focus-field-halo)] sm:max-w-sm',
          error ? 'border-red-500' : 'border-[var(--border-default)]',
        )}
      >
        <span className="flex items-center ps-4 text-[15px] font-semibold text-[var(--text-muted)]">@</span>
        <input
          id="ig-access-username"
          value={value}
          onChange={(event) => {
            setValue(event.target.value)
            if (error) setError('')
          }}
          autoCapitalize="none"
          autoComplete="off"
          spellCheck={false}
          inputMode="url"
          maxLength={80}
          placeholder="mypage"
          aria-invalid={Boolean(error)}
          className="min-w-0 flex-1 bg-transparent px-1.5 text-[15px] text-[var(--text-primary)] outline-none placeholder:text-[var(--text-hint)]"
        />
      </div>
      {error && <p role="alert" className="mt-2 text-xs font-medium text-red-600">{error}</p>}
      <div className="mt-4 flex flex-wrap gap-2">
        <button type="submit" disabled={busy || !clean} className={PRIMARY}>
          {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
          {fa ? 'ارسال برای بررسی' : 'Send for review'}
        </button>
        {onCancel && (
          <button type="button" onClick={onCancel} disabled={busy} className={GHOST}>{fa ? 'انصراف' : 'Cancel'}</button>
        )}
      </div>
    </form>
  )
}
